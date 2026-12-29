import { describe, expect, it } from 'vitest'
import { isKickNavigationAllowed, tokenFromCookie } from './kick-login'

const WEB = 'https://kick.com'

describe('isKickNavigationAllowed', () => {
  it.each([
    ['https://kick.com/login', true],
    ['https://id.kick.com/x', true],
    ['https://accounts.google.com/o/oauth2/v2/auth?client_id=x', true],
    ['https://appleid.apple.com/auth/authorize', true],
    ['http://accounts.google.com/', false],
    ['https://www.google.com/', false],
    ['https://notkick.com/', false],
    ['https://kick.com.evil.example/', false],
    ['https://accounts.google.com.evil.example/', false],
    ['not a url', false]
  ])('%s: %s', (url, allowed) => {
    expect(isKickNavigationAllowed(url, WEB)).toBe(allowed)
  })
})

describe('tokenFromCookie', () => {
  it("takes only Kick's session cookie", () => {
    const cookie = { name: 'session_token', value: '1%7Cabc', domain: '.kick.com' }
    expect(tokenFromCookie(cookie, WEB)).toBe('1|abc')
    expect(tokenFromCookie({ ...cookie, name: 'other' }, WEB)).toBeUndefined()
    expect(tokenFromCookie({ ...cookie, domain: 'accounts.google.com' }, WEB)).toBeUndefined()
    expect(tokenFromCookie({ ...cookie, value: '' }, WEB)).toBeUndefined()
  })
})
