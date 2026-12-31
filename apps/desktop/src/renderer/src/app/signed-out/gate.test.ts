import { describe, expect, it } from 'vitest'
import type { PlatformState } from '../sources'
import { noneSignedIn } from './gate'

type Status = 'restoring' | 'signedOut' | 'signingIn' | 'signedIn' | undefined
const sources = (...statuses: Status[]): PlatformState[] =>
  statuses.map((status, i) => ({
    platform: i === 0 ? 'twitch' : 'kick',
    auth: status && ({ status } as PlatformState['auth']),
    miner: undefined,
    signedIn: status === 'signedIn'
  }))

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
})
