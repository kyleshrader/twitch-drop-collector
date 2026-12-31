import { CLIENT_PROFILES, type IdentityClient, type TokenInfo } from '@tdc/api'
import { AbortError, type Logger } from '@tdc/kernel'
import { flushMicrotasks } from '@tdc/kernel/testing'
import { describe, expect, it, vi } from 'vitest'
import {
  createAuthService,
  NotSignedInError,
  type AuthState,
  signInFailure,
  SiteUnreachableError,
  type LoginWindow,
  type SessionStore,
  type StoredSession
} from './auth-service'

const CLIENT_ID = CLIENT_PROFILES.androidApp.clientId
const TV_CLIENT_ID = CLIENT_PROFILES.androidTv.clientId

function testLogger(): Logger {
  const logger: Logger = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: () => logger
  }
  return logger
}

function memoryStore(initial?: StoredSession): SessionStore & { saved?: StoredSession } {
  const store = {
    saved: initial,
    persistent: true,
    read: async () => store.saved,
    write: async (session: StoredSession) => {
      store.saved = session
    },
    clear: async () => {
      store.saved = undefined
    }
  }
  return store
}

const info = (overrides: Partial<TokenInfo> = {}): TokenInfo => ({
  client_id: CLIENT_ID,
  login: 'kyle',
  user_id: '123',
  expires_in: 0,
  ...overrides
})

function setup(
  options: {
    stored?: StoredSession
    validate?: (token: string) => Promise<TokenInfo | undefined>
    obtainToken?: LoginWindow['obtainToken']
  } = {}
) {
  const store = memoryStore(options.stored)
  const identity: IdentityClient = {
    validate: vi.fn(options.validate ?? (async () => info()))
  }
  const loginWindow = {
    obtainToken: vi.fn(options.obtainToken ?? (async () => 'window-token')),
    forget: vi.fn(async () => {})
  }
  const auth = createAuthService({
    identity,
    store,
    loginWindow,
    profile: CLIENT_PROFILES.androidApp,
    earlierProfiles: [CLIENT_PROFILES.androidTv],
    logger: testLogger(),
    random: () => 0.5
  })
  const states: AuthState['status'][] = []
  auth.onChange((s) => states.push(s.status))
  return { auth, store, identity, loginWindow, states }
}

const stored: StoredSession = {
  accessToken: 'saved-token',
  userId: '123',
  login: 'kyle',
  clientId: CLIENT_ID,
  deviceId: 'saved-device'
}

describe('auth service', () => {
  it('starts signed out with nothing saved', async () => {
    const { auth, states } = setup()
    await auth.start()
    expect(auth.state()).toEqual({ status: 'signedOut' })
    expect(states).toEqual(['restoring', 'signedOut'])
    await expect(auth.gqlAuth.headers()).rejects.toBeInstanceOf(NotSignedInError)
  })

  it('restores a saved session after validating it', async () => {
    const { auth, identity } = setup({ stored })
    await auth.start()
    expect(auth.state()).toEqual({
      status: 'signedIn',
      user: { id: '123', login: 'kyle' },
      verified: true
    })
    expect(identity.validate).toHaveBeenCalledWith('saved-token', expect.anything())
    expect(auth.deviceId()).toBe('saved-device')
    expect(await auth.gqlAuth.headers()).toEqual({
      'Client-Id': CLIENT_ID,
      Origin: 'https://www.twitch.tv',
      Referer: 'https://www.twitch.tv',
      'User-Agent': expect.stringContaining('tv.twitch.android.app'),
      Authorization: 'OAuth saved-token',
      'Client-Session-Id': '8888888888888888',
      'X-Device-Id': 'saved-device'
    })
  })

  it.each([
    ['Twitch rejects it', async () => undefined],
    ['it belongs to another client', async () => info({ client_id: 'someone-else' })]
  ])('forgets a saved session when %s', async (_name, validate) => {
    const { auth, store } = setup({ stored, validate })
    await auth.start()
    expect(auth.state()).toMatchObject({
      status: 'signedOut',
      message: expect.stringMatching(/expired/)
    })
    expect(store.saved).toBeUndefined()
  })

  it('keeps the saved session, unverified, when Twitch is unreachable', async () => {
    const { auth, store } = setup({
      stored,
      validate: async () => {
        throw new Error('offline')
      }
    })
    await auth.start()
    expect(auth.state()).toEqual({
      status: 'signedIn',
      user: { id: '123', login: 'kyle' },
      verified: false
    })
    expect(store.saved).toEqual(stored)
  })

  it('signs in with the login window and saves the session', async () => {
    const { auth, store, states } = setup()
    await auth.signIn('loginWindow')
    expect(auth.state()).toMatchObject({ status: 'signedIn', user: { login: 'kyle' } })
    expect(states).toEqual(['signingIn', 'signedIn'])
    expect(store.saved).toEqual({
      accessToken: 'window-token',
      userId: '123',
      login: 'kyle',
      clientId: CLIENT_ID,
      deviceId: auth.deviceId()
    })
    expect(await auth.accessToken()).toBe('window-token')
  })

  it('keeps a session made with the old code sign-in, as the Android TV client', async () => {
    const tv = { ...stored, clientId: TV_CLIENT_ID }
    const { auth, store } = setup({
      stored: tv,
      validate: async () => info({ client_id: TV_CLIENT_ID })
    })
    await auth.start()
    expect(auth.state()).toMatchObject({ status: 'signedIn', verified: true })
    expect(store.saved).toEqual(tv)
    expect(await auth.gqlAuth.headers()).toMatchObject({
      'Client-Id': TV_CLIENT_ID,
      Origin: 'https://android.tv.twitch.tv',
      'User-Agent': expect.stringContaining('Smart Box')
    })
  })

  it('discards a saved session from an unknown client', async () => {
    const { auth, store, identity } = setup({ stored: { ...stored, clientId: 'unknown' } })
    await auth.start()
    expect(auth.state()).toMatchObject({ status: 'signedOut' })
    expect(store.saved).toBeUndefined()
    expect(identity.validate).not.toHaveBeenCalled()
  })

  it('says why a sign-in did not happen', async () => {
    const { auth } = setup({
      obtainToken: async () => {
        throw new AbortError('Login window closed')
      }
    })
    await auth.signIn('loginWindow')
    expect(auth.state()).toEqual({ status: 'signedOut', reason: 'closed' })
    expect(signInFailure(new SiteUnreachableError('Twitch'))).toBe('unreachable')
    expect(signInFailure(new Error('no'))).toBe('failed')
  })

  it('returns to signed out when the user cancels', async () => {
    const { auth, store } = setup({
      obtainToken: (signal) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(new AbortError())))
    })
    const done = auth.signIn('loginWindow')
    await flushMicrotasks()
    auth.cancelSignIn()
    await done
    expect(auth.state()).toEqual({ status: 'signedOut' })
    expect(store.saved).toBeUndefined()
  })

  it('reports a failed sign-in', async () => {
    const { auth } = setup({ validate: async () => undefined })
    await auth.signIn('loginWindow')
    expect(auth.state()).toEqual({
      status: 'signedOut',
      reason: 'failed',
      message: 'Twitch did not accept the new sign-in'
    })
  })

  it('signs out: forgets the token, the saved session and the login cookies', async () => {
    const { auth, store, loginWindow } = setup({ stored })
    await auth.start()
    await auth.signOut()
    expect(auth.state()).toEqual({ status: 'signedOut' })
    expect(store.saved).toBeUndefined()
    expect(loginWindow.forget).toHaveBeenCalled()
    await expect(auth.accessToken()).rejects.toBeInstanceOf(NotSignedInError)
  })

  it('stays signed in when the saved session can’t be cleared', async () => {
    const { auth, store } = setup({ stored })
    await auth.start()
    store.clear = () => Promise.reject(new Error('locked'))
    await expect(auth.signOut()).rejects.toThrow('locked')
    expect(auth.state().status).toBe('signedIn')
    await expect(auth.accessToken()).resolves.toBe(stored.accessToken)
  })

  it('invalidates the session when Twitch rejects the token later', async () => {
    const { auth, store } = setup({ stored })
    await auth.start()
    await auth.invalidate('Your Twitch session expired. Sign in again.')
    expect(auth.state()).toMatchObject({ status: 'signedOut', message: expect.any(String) })
    expect(store.saved).toBeUndefined()
  })
})
