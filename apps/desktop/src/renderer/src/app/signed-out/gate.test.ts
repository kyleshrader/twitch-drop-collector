import { describe, expect, it } from 'vitest'
import { platformState, type PlatformState } from '../sources'
import { noneSignedIn } from './gate'

type Status = 'restoring' | 'signedOut' | 'signingIn' | 'signedIn' | 'expired' | undefined
const sources = (...statuses: Status[]): PlatformState[] =>
  statuses.map((status, i) =>
    platformState(
      i === 0 ? 'twitch' : 'kick',
      (status === 'expired'
        ? { status: 'signedOut', reason: 'expired' }
        : status && { status }) as PlatformState['auth'],
      undefined
    )
  )

describe('noneSignedIn', () => {
  it('is true once both are known to be signed out, or signing in', () => {
    expect(noneSignedIn(sources('signedOut', 'signedOut'))).toBe(true)
    expect(noneSignedIn(sources('signingIn', 'signedOut'))).toBe(true)
  })
  it('waits while a saved session is being checked', () => {
    expect(noneSignedIn(sources(undefined, undefined))).toBe(false)
    expect(noneSignedIn(sources('signedOut', 'restoring'))).toBe(false)
  })
  it('is false with either one signed in', () => {
    expect(noneSignedIn(sources('signedIn', 'signedOut'))).toBe(false)
    expect(noneSignedIn(sources('signedOut', 'signedIn'))).toBe(false)
  })
  it('counts an expired session as there: it keeps its lane instead of signing out', () => {
    expect(noneSignedIn(sources('expired', 'signedOut'))).toBe(false)
    expect(noneSignedIn(sources('expired', 'expired'))).toBe(false)
  })
})
