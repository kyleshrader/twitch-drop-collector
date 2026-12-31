// The Kick session: Kick's own sign-in page in a window, the token it leaves, and restoring it.
import { KickSessionError, type KickUser } from '@tdc/api'
import { AbortError, createEmitter, type Logger } from '@tdc/kernel'
import {
  signInFailure,
  type AuthState,
  type LoginWindow,
  type SessionStore
} from '../auth/auth-service'

const RESTORE_TIMEOUT_MS = 30_000
const EXPIRED_MESSAGE = 'Your Kick session expired. Sign in again.'

export interface KickAuth {
  state(): AuthState
  onChange(listener: (state: AuthState) => void): () => void
  /** Restores the saved session. Contacts Kick only when there is one. Never throws. */
  start(): Promise<void>
  signIn(): Promise<void>
  cancelSignIn(): void
  signOut(): Promise<void>
  /** Kick stopped accepting the session: forget it. */
  expire(): Promise<void>
  token(): string | undefined
  avatarUrl(): string | undefined
}

export function createKickAuth(deps: {
  /** The account the current token belongs to. */
  user: (signal: AbortSignal) => Promise<KickUser>
  store: SessionStore
  loginWindow: LoginWindow
  logger: Logger
}): KickAuth {
  const { user, store, loginWindow, logger } = deps
  const events = createEmitter<{ change: AuthState }>({
    onListenerError: (error) => logger.error('Kick auth listener failed', { error })
  })
  let state: AuthState = { status: 'signedOut' }
  let token: string | undefined
  let avatarUrl: string | undefined
  let signingIn: AbortController | undefined

  const setState = (next: AuthState): void => {
    state = next
    events.emit('change', next)
  }
  /** With a message Kick refused the session: say whose it was. */
  const forget = async (message?: string, was?: { id: string; login: string }): Promise<void> => {
    // Signing out: a session that can't be cleared stays signed in.
    if (message === undefined) await store.clear()
    token = undefined
    avatarUrl = undefined
    if (message !== undefined) {
      await store
        .clear()
        .catch((error: unknown) => logger.warn('Could not clear the saved Kick session', { error }))
    }
    setState(
      message
        ? { status: 'signedOut', message, reason: 'expired', ...(was ? { user: was } : {}) }
        : { status: 'signedOut' }
    )
  }

  return {
    state: () => state,
    onChange: (listener) => events.on('change', listener),
    token: () => token,
    avatarUrl: () => avatarUrl,

    async start() {
      setState({ status: 'restoring' })
      const stored = await store.read().catch((error: unknown) => {
        logger.warn('Could not read the saved Kick session', { error })
        return undefined
      })
      if (!stored) return setState({ status: 'signedOut' })
      token = stored.accessToken
      try {
        const account = await user(AbortSignal.timeout(RESTORE_TIMEOUT_MS))
        avatarUrl = account.avatarUrl
        setState({
          status: 'signedIn',
          user: { id: account.id, login: account.username },
          verified: true
        })
      } catch (error) {
        if (error instanceof KickSessionError) {
          return forget(EXPIRED_MESSAGE, { id: stored.userId, login: stored.login })
        }
        // Kick unreachable: keep the session; the first signed-in request checks it.
        logger.warn('Could not check the saved Kick session', { error: String(error) })
        setState({
          status: 'signedIn',
          user: { id: stored.userId, login: stored.login },
          verified: false
        })
      }
    },

    async signIn() {
      signingIn?.abort()
      const control = new AbortController()
      signingIn = control
      const before = state
      setState({ status: 'signingIn', method: 'loginWindow' })
      try {
        token = await loginWindow.obtainToken(control.signal)
        const account = await user(control.signal)
        await store.write({
          accessToken: token,
          userId: account.id,
          login: account.username,
          clientId: 'kick',
          deviceId: ''
        })
        avatarUrl = account.avatarUrl
        logger.info('Signed in to Kick', { persistent: store.persistent })
        setState({
          status: 'signedIn',
          user: { id: account.id, login: account.username },
          verified: true
        })
      } catch (error) {
        if (signingIn !== control) return // superseded by a newer sign-in
        token = undefined
        const cancelled = control.signal.aborted || error instanceof AbortError
        if (!cancelled) logger.warn('Kick sign-in failed', { error: String(error) })
        // An expired session stays expired when signing in again is given up.
        if (before.status === 'signedOut' && before.reason === 'expired') setState(before)
        else if (control.signal.aborted) setState({ status: 'signedOut' })
        else if (cancelled) setState({ status: 'signedOut', reason: 'closed' })
        else {
          setState({
            status: 'signedOut',
            reason: signInFailure(error),
            message: error instanceof Error ? error.message : String(error)
          })
        }
      } finally {
        if (signingIn === control) signingIn = undefined
      }
    },

    cancelSignIn: () => signingIn?.abort(),

    async signOut() {
      signingIn?.abort()
      await loginWindow.forget()
      await forget()
      logger.info('Signed out of Kick')
    },

    async expire() {
      if (state.status !== 'signedIn') return
      logger.warn('Kick no longer accepts the session')
      await forget(EXPIRED_MESSAGE, state.user)
    }
  }
}
