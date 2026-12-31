import type { Session } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import {
  isKickNavigationAllowed,
  isStreamRequest,
  kickLoginSite,
  tokenFromCookie
} from './kick-login'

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

describe('isStreamRequest', () => {
  it.each([
    ['https://fa1.us-west-2.playback.live-video.net/api/video/v1/a.channel.b.m3u8', 'xhr', true],
    ['https://player.stats.live-video.net/', 'xhr', true],
    ['https://cdn.example/live/segment-1.ts?x=1', 'xhr', true],
    ['https://stream.kick.com/vod/master.m3u8', 'xhr', true],
    ['https://files.kick.com/preview.mp4', 'media', true],
    ['https://www.google.com/recaptcha/enterprise/payload/audio.mp3', 'media', false],
    ['https://kick.com/ivs/1.56.2/amazon-ivs-wasmworker.min.js', 'script', false],
    ['https://kick.com/api/v2/channels/x/playback-url', 'xhr', false],
    ['https://accounts.google.com/o/oauth2/v2/auth', 'mainFrame', false],
    ['not a url', 'xhr', false]
  ])('%s (%s): %s', (url, type, stream) => {
    expect(isStreamRequest(url, type)).toBe(stream)
  })

  it('cancels them in the sign-in session', () => {
    const onBeforeRequest = vi.fn()
    const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }
    const site = kickLoginSite({
      web: WEB,
      accepts: async () => true,
      logger: { ...logger, child: () => logger as never }
    })
    site.guard?.({ webRequest: { onBeforeRequest } } as unknown as Session)
    const listener = onBeforeRequest.mock.calls[0]?.[0]
    const callback = vi.fn()
    listener({ url: 'https://x.hls.live-video.net/v1/segment.ts', resourceType: 'xhr' }, callback)
    listener({ url: 'https://kick.com/login', resourceType: 'mainFrame' }, callback)
    expect(callback.mock.calls).toEqual([[{ cancel: true }], [{ cancel: false }]])
  })
})
