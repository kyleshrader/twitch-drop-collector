// Sign-in, session restore, sign-out, and the headers every authenticated request needs.
// Tokens never leave this service except as request headers.
//
// A session belongs to the Twitch client its token was issued to, and every request for it
// presents as that client. The login window signs in as the Android app; a session saved by an
// earlier version's code sign-in belongs to the Android TV app and is still restored as it.
import {
  pickUserAgent,
  type ClientProfile,
  type GqlAuth,
  type IdentityClient,
  type TokenInfo
} from '@tdc/api'
import { AbortError, createEmitter, type Logger } from '@tdc/kernel'

/** What's kept between launches (encrypted by the SessionStore implementation). */
export interface StoredSession {
  accessToken: string
  refreshToken?: string
  userId: string
  login: string
  clientId: string
  deviceId: string
}

export interface SessionStore {
  read(): Promise<StoredSession | undefined>
  write(session: StoredSession): Promise<void>
  clear(): Promise<void>
  /** False when secrets can't be stored safely (Linux without a keyring): sign in each launch. */
  readonly persistent: boolean
}

/** Twitch's login page in an isolated window; resolves with the access token. */
export interface LoginWindow {
  obtainToken(signal: AbortSignal): Promise<string>
  /** Clears the login window's cookies, so the next sign-in asks for credentials again. */
  forget(): Promise<void>
}

export type SignInMethod = 'loginWindow'

export interface TwitchUser {
  id: string
  login: string
}

export type AuthState =
  | { status: 'restoring' }
  | {
      status: 'signedOut'
      message?: string
      /** expired: the site refused the saved session. closed: the user closed the sign-in window. */
      reason?: 'expired' | 'closed' | 'failed' | 'unreachable'
      /** With expired: whose session it was. */
      user?: TwitchUser
    }
  | { status: 'signingIn'; method: SignInMethod }
  | { status: 'signedIn'; user: TwitchUser; verified: boolean }

/** The sign-in page couldn't be loaded. */
export class SiteUnreachableError extends Error {
  constructor(site: string) {
    super(`Can’t reach ${site}`)
    this.name = 'SiteUnreachableError'
  }
}

/** Why a sign-in didn't happen, when it wasn't the app that called it off. */
export function signInFailure(error: unknown): 'closed' | 'failed' | 'unreachable' {
  if (error instanceof AbortError) return 'closed'
  const unreachable = ['SiteUnreachableError', 'RequestFailedError', 'TimeoutError']
  return error instanceof Error && unreachable.includes(error.name) ? 'unreachable' : 'failed'
}

export class NotSignedInError extends Error {
  constructor() {
    super('Not signed in to Twitch')
    this.name = 'NotSignedInError'
  }
}

export interface AuthService {
  state(): AuthState
  onChange(listener: (state: AuthState) => void): () => void
  /** Restores and re-validates the saved session. Never throws. */
  start(): Promise<void>
  signIn(method: SignInMethod): Promise<void>
  cancelSignIn(): void
  signOut(): Promise<void>
  /** Called when Twitch rejects the token (e.g. GQL 401): forget the session. */
  invalidate(message: string): Promise<void>
  /** Headers for GQL requests, as the session's client. Throws NotSignedInError when signed out. */
  readonly gqlAuth: GqlAuth
  /** For PubSub LISTEN. Throws NotSignedInError when signed out. */
  accessToken(): Promise<string>
  deviceId(): string
}

const hex = (length: number, random: () => number): string =>
  Array.from({ length }, () => Math.floor(random() * 16).toString(16)).join('')

const RESTORE_TIMEOUT_MS = 30_000
const EXPIRED_MESSAGE = 'Your Twitch session expired. Sign in again.'

export function createAuthService(deps: {
  identity: IdentityClient
  store: SessionStore
  loginWindow: LoginWindow
  /** The Twitch client the login window signs in as. */
  profile: ClientProfile
  /** Clients a saved session may still belong to, though nothing signs in as them now. */
  earlierProfiles?: readonly ClientProfile[]
  logger: Logger
  random?: () => number
}): AuthService {
  const { identity, store, loginWindow, logger, random = Math.random } = deps
  const profiles = [deps.profile, ...(deps.earlierProfiles ?? [])]
  const events = createEmitter<{ change: AuthState }>({
    onListenerError: (error) => logger.error('Auth listener failed', { error })
  })

  let state: AuthState = { status: 'signedOut' }
  let session: { stored: StoredSession; profile: ClientProfile } | undefined
  let deviceId = hex(32, random)
  const sessionId = hex(16, random)
  let signingIn: AbortController | undefined

  // One user agent per Twitch client, for the whole run.
  const userAgents = new Map<string, string>()
  const userAgentFor = (profile: ClientProfile): string => {
    let agent = userAgents.get(profile.clientId)
    if (!agent) userAgents.set(profile.clientId, (agent = pickUserAgent(profile, random)))
    return agent
  }
  const profileFor = (clientId: string): ClientProfile | undefined =>
    profiles.find((p) => p.clientId === clientId)

  const setState = (next: AuthState): void => {
    state = next
    events.emit('change', next)
  }

  const current = (): { stored: StoredSession; profile: ClientProfile } => {
    if (state.status !== 'signedIn' || !session) throw new NotSignedInError()
    return session
  }

  /** With a message the site refused the session: say whose it was. */
  const forgetSession = async (message?: string): Promise<void> => {
    const stored = session?.stored
    if (message === undefined) {
      // Signing out: a session that can't be cleared stays signed in.
      await store.clear()
      session = undefined
    } else {
      session = undefined
      await store
        .clear()
        .catch((error: unknown) => logger.warn('Could not clear the saved session', { error }))
    }
    setState(
      message
        ? {
            status: 'signedOut',
            message,
            reason: 'expired',
            ...(stored ? { user: { id: stored.userId, login: stored.login } } : {})
          }
        : { status: 'signedOut' }
    )
  }

  return {
    state: () => state,
    onChange: (listener) => events.on('change', listener),

    async start() {
      setState({ status: 'restoring' })
      let stored: StoredSession | undefined
      try {
        stored = await store.read()
      } catch (error) {
        logger.warn('Could not read the saved session', { error })
      }
      if (!stored) {
        setState({ status: 'signedOut' })
        return
      }
      const profile = profileFor(stored.clientId)
      if (!profile) {
        logger.warn('Saved session is for an unknown Twitch client; discarding it')
        await forgetSession(EXPIRED_MESSAGE)
        return
      }
      deviceId = stored.deviceId
      session = { stored, profile }
      let info: TokenInfo | undefined
      try {
        info = await identity.validate(stored.accessToken, AbortSignal.timeout(RESTORE_TIMEOUT_MS))
      } catch (error) {
        // Offline or Twitch unreachable: keep the session and re-validate later.
        logger.warn('Could not validate the saved session; continuing offline', {
          error: error instanceof Error ? error.message : String(error)
        })
        setState({
          status: 'signedIn',
          user: { id: stored.userId, login: stored.login },
          verified: false
        })
        return
      }
      if (info?.client_id !== stored.clientId) {
        await forgetSession(EXPIRED_MESSAGE)
        return
      }
      logger.info('Restored the saved session', { userId: info.user_id, client: profile.name })
      setState({
        status: 'signedIn',
        user: { id: info.user_id, login: info.login },
        verified: true
      })
    },

    async signIn(method) {
      signingIn?.abort()
      const controller = new AbortController()
      signingIn = controller
      const before = state
      const { profile } = deps
      setState({ status: 'signingIn', method })
      try {
        const accessToken = await loginWindow.obtainToken(controller.signal)
        const info = await identity.validate(accessToken, controller.signal)
        if (info?.client_id !== profile.clientId) {
          throw new Error('Twitch did not accept the new sign-in')
        }
        const stored: StoredSession = {
          accessToken,
          userId: info.user_id,
          login: info.login,
          clientId: info.client_id,
          deviceId
        }
        await store.write(stored)
        session = { stored, profile }
        logger.info('Signed in to Twitch', {
          userId: info.user_id,
          client: profile.name,
          persistent: store.persistent
        })
        setState({
          status: 'signedIn',
          user: { id: info.user_id, login: info.login },
          verified: true
        })
      } catch (error) {
        if (signingIn !== controller) return // superseded by a newer sign-in
        const cancelled = controller.signal.aborted || error instanceof AbortError
        if (!cancelled) logger.warn('Sign-in failed', { error })
        // An expired session stays expired when signing in again is given up.
        const stillExpired = before.status === 'signedOut' && before.reason === 'expired'
        if (controller.signal.aborted) {
          setState(stillExpired ? before : { status: 'signedOut' })
        } else if (stillExpired) {
          setState(before)
        } else if (cancelled) {
          setState({ status: 'signedOut', reason: 'closed' })
        } else {
          setState({
            status: 'signedOut',
            reason: signInFailure(error),
            message: error instanceof Error ? error.message : 'Sign-in failed'
          })
        }
      } finally {
        if (signingIn === controller) signingIn = undefined
      }
    },

    cancelSignIn() {
      signingIn?.abort()
    },

    async signOut() {
      signingIn?.abort()
      await loginWindow.forget()
      await forgetSession()
      logger.info('Signed out of Twitch')
    },

    async invalidate(message) {
      logger.warn('Twitch session invalidated', { message })
      await forgetSession(message)
    },

    gqlAuth: {
      headers: async () => {
        const { stored, profile } = current()
        return {
          'Client-Id': profile.clientId,
          Origin: profile.clientUrl,
          Referer: profile.clientUrl,
          'User-Agent': userAgentFor(profile),
          Authorization: `OAuth ${stored.accessToken}`,
          'Client-Session-Id': sessionId,
          'X-Device-Id': deviceId
        }
      }
    },
    accessToken: async () => current().stored.accessToken,
    deviceId: () => deviceId
  }
}
