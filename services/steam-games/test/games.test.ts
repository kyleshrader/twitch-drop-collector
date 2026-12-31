import { describe, expect, it } from 'vitest'

import { DAILY_STEAM_CALLS, STEAM_CALLS_PER_MINUTE } from '../src/limiter.js'
import { signTicket, readTicket } from '../src/secrets.js'
import { parseGames } from '../src/steam.js'
import { KEY, reply, SECRET, STEAM_ID, world, type World } from './fakes.js'
import { CHALLENGE, games, ticketFor, VERIFIER } from './flow.js'

const body = async (w: World): Promise<{ ticket: string; verifier: string }> => ({
  ticket: await ticketFor(w),
  verifier: VERIFIER
})

const apiCalls = (w: World): string[] =>
  w.steam.map((call) => call.url).filter((url) => url.startsWith('https://api.steampowered.com/'))

describe('ticket', () => {
  const now = Date.parse('2026-06-15T12:00:00Z')
  const ticket = signTicket(SECRET, STEAM_ID, CHALLENGE, now)

  it('gives back the SteamID with the right verifier', () => {
    expect(readTicket(SECRET, ticket, VERIFIER, now)).toBe(STEAM_ID)
  })

  it('refuses tampering, another secret, the wrong verifier and an old ticket', () => {
    const [payload, signature] = ticket.split('.') as [string, string]
    const forged = Buffer.from(
      JSON.stringify({ id: '76561197960287931', c: CHALLENGE, exp: now / 1000 + 60 })
    ).toString('base64url')
    for (const bad of [
      `${forged}.${signature}`,
      `${payload}.${signature.slice(0, -1)}`,
      `${payload}.`,
      `${ticket}.more`,
      payload
    ]) {
      expect(readTicket(SECRET, bad, VERIFIER, now)).toBeNull()
    }
    expect(readTicket(`${SECRET}x`, ticket, VERIFIER, now)).toBeNull()
    expect(readTicket(SECRET, ticket, 'w'.repeat(43), now)).toBeNull()
    expect(readTicket(SECRET, ticket, VERIFIER, now + 3_600_000)).toBeNull()
  })
})

describe('games', () => {
  it('returns the name and games, and can be asked again with the same ticket', async () => {
    const w = world()
    const request = await body(w)
    for (let i = 0; i < 2; i++) {
      const response = await games(w, request)
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.json()).toEqual({
        name: 'Robin',
        games: [{ appId: 440, name: 'Team Fortress 2', minutes: 12 }]
      })
    }
    // In a header: hosts may log addresses.
    const api = w.steam.filter((call) => call.url.startsWith('https://api.steampowered.com/'))
    expect(api).toHaveLength(4)
    for (const { url, init } of api) {
      expect(url).not.toContain(KEY)
      expect(new Headers(init?.headers).get('x-webapi-key')).toBe(KEY)
    }
    const owned = new URL(apiCalls(w).find((url) => url.includes('GetOwnedGames'))!)
    expect(Object.fromEntries(owned.searchParams)).toEqual({
      steamid: STEAM_ID,
      include_appinfo: '1',
      include_played_free_games: '1',
      skip_unvetted_apps: '0'
    })
  })

  it('tells a private list from an empty one', async () => {
    const w = world()
    const request = await body(w)
    w.owned = () => reply({ response: {} })
    expect(await (await games(w, request)).json()).toEqual({ private: true })
    w.owned = () => reply({ response: { game_count: 0 } })
    expect(await (await games(w, request)).json()).toEqual({ name: 'Robin', games: [] })
  })

  it('drops bad entries, cuts long names and stops at 20,000', () => {
    const entry = { appid: 1, name: 'Game', playtime_forever: 0 }
    const parsed = parseGames({
      response: {
        game_count: 6,
        games: [
          null,
          { ...entry, appid: 0 },
          { ...entry, appid: '2' },
          { ...entry, name: 7 },
          { ...entry, playtime_forever: -1 },
          { ...entry, name: 'a'.repeat(199) + '\u{1F3AE}' }
        ]
      }
    })
    expect(parsed).toEqual([{ appId: 1, name: 'a'.repeat(199), minutes: 0 }])
    const many = Array.from({ length: 20_001 }, () => entry)
    expect(parseGames({ response: { game_count: many.length, games: many } })).toHaveLength(20_000)
    expect(() => parseGames('<html>')).toThrow()
  })

  it.each([
    ['not JSON', 'nope'],
    ['no verifier', { ticket: 'a.b' }],
    ['over 4 KB', { ticket: 'a'.repeat(5000), verifier: VERIFIER }]
  ])('answers bad_request to a body that is %s', async (_name, sent) => {
    const response = await games(world(), sent)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'bad_request' })
  })

  it('answers expired to a bad or old ticket, without calling Steam', async () => {
    const w = world()
    const request = await body(w)
    w.steam.length = 0
    expect((await games(w, { ...request, verifier: 'w'.repeat(43) })).status).toBe(401)
    w.clock.now += 3_600_000
    const response = await games(w, request)
    expect(await response.json()).toEqual({ error: 'expired' })
    expect(w.steam).toEqual([])
  })

  it('retries a server error once, and counts the extra call against the budget', async () => {
    const w = world()
    const request = await body(w)
    w.owned = () => reply({}, 503)
    const response = await games(w, request)
    expect(response.status).toBe(502)
    expect(await response.json()).toEqual({ error: 'steam' })
    expect(apiCalls(w).filter((url) => url.includes('GetOwnedGames'))).toHaveLength(2)
    expect(w.redis.data.get('sg:budget:2026-06-15')).toBe(3)
  })

  it('does not retry other failures, and passes none of their text on', async () => {
    const w = world()
    const request = await body(w)
    w.owned = () => {
      throw new Error(`failed to fetch https://api.steampowered.com/?key=${KEY}`)
    }
    const response = await games(w, request)
    expect(await response.text()).toBe('{"error":"steam"}')
    expect(apiCalls(w).filter((url) => url.includes('GetOwnedGames'))).toHaveLength(1)
    expect(w.lines.join()).not.toContain(KEY)
  })

  it('limits a SteamID to 6 lists in 10 minutes, whatever the address', async () => {
    const w = world()
    const request = await body(w)
    for (let i = 0; i < 6; i++) {
      expect(
        (await games(w, request, { 'x-vercel-forwarded-for': `198.51.100.${i}` })).status
      ).toBe(200)
    }
    const response = await games(w, request, { 'x-vercel-forwarded-for': '198.51.100.99' })
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(await response.json()).toEqual({ error: 'busy' })
  })

  it.each([
    ['the day', 'sg:budget:2026-06-15', DAILY_STEAM_CALLS],
    [
      'the minute',
      `sg:burst:${Date.parse('2026-06-15T12:00:00Z') / 60_000}`,
      STEAM_CALLS_PER_MINUTE
    ]
  ])('answers busy once the budget for %s is spent', async (_name, key, spent) => {
    const w = world()
    const request = await body(w)
    w.redis.data.set(key, spent - 1)
    w.steam.length = 0
    const response = await games(w, request)
    expect(response.status).toBe(429)
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(w.steam).toEqual([])
    expect(w.lines.at(-1)).toContain('"result":"budget"')
  })

  it('fails closed without Redis', async () => {
    const w = world()
    const request = await body(w)
    w.redisDown = true
    w.steam.length = 0
    const response = await games(w, request)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    expect(w.steam).toEqual([])
  })

  it('takes POST only', async () => {
    const w = world()
    const { serve } = await import('../src/app.js')
    const response = await serve('games', new Request('https://service.example/api/games'), w.deps)
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('POST')
  })
})
