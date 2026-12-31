import { describe, expect, it } from 'vitest'
import { faceOf } from './faces'

const saved = { login: 'demo_viewer', url: 'https://cdn.test/old.png' }
const user = { id: '1', login: 'demo_viewer' }

describe('faceOf', () => {
  it('is the saved one until the session has been checked', () => {
    expect(faceOf({ status: 'restoring' }, undefined, saved)).toEqual(saved)
    expect(faceOf({ status: 'restoring' }, undefined, undefined)).toBeUndefined()
  })
  it('keeps the saved picture until the account’s own is known', () => {
    const auth = { status: 'signedIn', user, verified: false } as const
    expect(faceOf(auth, undefined, saved)).toEqual(saved)
    expect(faceOf(auth, 'https://cdn.test/new.png', saved)?.url).toBe('https://cdn.test/new.png')
  })
  it('never puts one account’s picture on another', () => {
    const auth = { status: 'signedIn', user: { id: '2', login: 'other' }, verified: true } as const
    expect(faceOf(auth, undefined, saved)).toEqual({ login: 'other' })
  })
  it('stays while the session is expired, and goes after signing out', () => {
    expect(faceOf({ status: 'signedOut', reason: 'expired', user }, undefined, saved)).toEqual(
      saved
    )
    expect(faceOf({ status: 'signedOut' }, undefined, saved)).toBeUndefined()
  })
})
