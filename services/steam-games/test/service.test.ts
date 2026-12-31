import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { IP, KEY, METRICS_KEY, reply, SECRET, STEAM_ID, world, type World } from './fakes.js'
import {
  CHALLENGE,
  games,
  metrics,
  QUERY,
  signInReturn,
  SIGN_IN,
  start,
  ticketFor,
  VERIFIER
} from './flow.js'

const lastLine = (w: World): Record<string, unknown> =>
  JSON.parse(w.lines.at(-1)!) as Record<string, unknown>

describe('log lines', () => {
  it('writes one JSON line per request', async () => {
    const w = world()
    await start(w)
    const ticket = await ticketFor(w)
    await games(w, { ticket, verifier: VERIFIER })
    expect(w.lines).toHaveLength(3)
    expect(lastLine(w)).toEqual({
      time: '2026-06-15T12:00:00.000Z',
      route: 'games',
      result: 'ok',
      ms: 0,
      steamMs: 0,
      country: 'NZ',
      sid: STEAM_ID,
      ip: expect.stringMatching(/^[\w-]{22}$/) as string
    })
  })

  it('never holds an address, name, ticket, verifier, secret or query', async () => {
    const w = world()
    await start(w)
    const ticket = await ticketFor(w)
    await games(w, { ticket, verifier: VERIFIER })
    w.owned = () => reply({}, 500)
    await games(w, { ticket, verifier: VERIFIER })
    await metrics(w, 'wrong-key')

    const stored = [...w.redis.data.keys()].join()
    const logged = w.lines.join() + [...(w.redis.data.get('sg:log') as Map<string, number>).keys()]
    for (const secret of [
      IP,
      'Robin',
      ticket,
      VERIFIER,
      CHALLENGE,
      SIGN_IN.state,
      KEY,
      SECRET,
      METRICS_KEY,
      'wrong-key',
      'openid',
      '?'
    ]) {
      expect(logged).not.toContain(secret)
    }
    // Only the log's lines hold the SteamID, no key does.
    for (const secret of [IP, STEAM_ID]) expect(stored).not.toContain(secret)
    // Nor the limit keys' hashes.
    for (const key of w.redis.data.keys()) {
      if (key.startsWith('sg:limit:')) expect(logged).not.toContain(key.split(':').at(-1))
    }
  })

  it('keeps the same hash for an address on other days, and another for another', async () => {
    const w = world()
    await start(w)
    const first = lastLine(w)['ip']
    w.clock.now += 3 * 86_400_000
    await start(w)
    expect(lastLine(w)['ip']).toBe(first)
    await start(w, QUERY, '198.51.100.1')
    expect(lastLine(w)['ip']).not.toBe(first)
    const other = world({ SERVICE_SECRET: `${SECRET}x` })
    await start(other)
    expect(lastLine(other)['ip']).not.toBe(first)
  })

  it('gives no SteamID before Steam confirms it', async () => {
    const w = world()
    w.isValid = false
    await signInReturn(w)
    expect(lastLine(w)).toMatchObject({ route: 'return', result: 'failed' })
    expect(w.lines[0]).not.toContain(STEAM_ID)
  })

  it('names a missing variable, never its value', async () => {
    for (const [name, value] of [
      ['STEAM_API_KEY', ''],
      ['SERVICE_SECRET', 'too-short-secret'],
      ['KV_REST_API_TOKEN', '']
    ] as const) {
      const w = world({ [name]: value })
      const response = await games(w, { ticket: 'a.b', verifier: VERIFIER })
      expect(response.status).toBe(500)
      expect(await response.json()).toEqual({ error: 'failed' })
      expect(w.lines).toHaveLength(1)
      expect(lastLine(w)['missing']).toBe(name)
      if (value) expect(w.lines[0]).not.toContain(value)
    }
  })

  it('wants an https SERVICE_ORIGIN, and ignores the Host header', async () => {
    const w = world({ SERVICE_ORIGIN: 'http://service.example' })
    expect((await start(w)).status).toBe(500)
    expect((await signInReturn(w)).status).toBe(500)
    expect(lastLine(w)['missing']).toBe('SERVICE_ORIGIN')
  })

  it('takes the Upstash names when the KV ones are absent', async () => {
    const w = world({
      KV_REST_API_URL: undefined,
      KV_REST_API_TOKEN: undefined,
      UPSTASH_REDIS_REST_URL: 'https://redis.example',
      UPSTASH_REDIS_REST_TOKEN: 'fake-token'
    })
    expect((await start(w)).status).toBe(302)
    expect(w.redis.data.size).toBeGreaterThan(0)
  })
})

describe('bans', () => {
  it('turns away a banned address on every step, and nobody else', async () => {
    const w = world()
    const ticket = await ticketFor(w)
    w.redis.data.set(`sg:ban:${String(lastLine(w)['ip'])}`, '1')
    w.steam.length = 0

    expect((await start(w)).headers.get('location')).toContain('error=busy')
    expect((await signInReturn(w)).headers.get('location')).toContain('error=busy')
    expect((await games(w, { ticket, verifier: VERIFIER })).status).toBe(429)
    expect(w.steam).toEqual([])
    expect(w.lines.slice(-3).every((line) => line.includes('"result":"banned"'))).toBe(true)

    const other = await start(w, QUERY, '198.51.100.1')
    expect(other.headers.get('location')).toContain('steamcommunity.com')
  })

  it('turns away a banned SteamID from any address', async () => {
    const w = world()
    const ticket = await ticketFor(w)
    w.redis.data.set(`sg:ban:${STEAM_ID}`, '1')
    w.steam.length = 0
    const from = { 'x-vercel-forwarded-for': '198.51.100.1' }
    expect((await games(w, { ticket, verifier: VERIFIER }, from)).status).toBe(429)
    expect(w.steam).toEqual([])
  })
})

describe('metrics', () => {
  it('counts requests by hour, and stores nothing for a quiet one', async () => {
    const w = world()
    await start(w)
    await start(w)
    w.clock.now += 2 * 3_600_000
    await start(w)
    const response = await metrics(w, METRICS_KEY, '?days=2')
    const { days } = (await response.json()) as { days: { hours: unknown }[] }
    expect(days.map((day) => day.hours)).toEqual([{ '12': 2, '14': 1 }])
  })

  it('counts by day, route and outcome, and returns recent lines', async () => {
    const w = world()
    const ticket = await ticketFor(w)
    await games(w, { ticket, verifier: VERIFIER })
    w.owned = () => reply({ response: {} })
    await games(w, { ticket, verifier: VERIFIER })

    const response = await metrics(w, METRICS_KEY, '?days=2&log=2')
    const data = (await response.json()) as { days: Record<string, unknown>[]; log: unknown[] }
    // Yesterday was quiet, so it isn't there, and neither is any count of 0.
    expect(data.days).toHaveLength(1)
    expect(data.days[0]).toEqual({
      day: '2026-06-15',
      requests: { return: { ok: 1 }, games: { ok: 1, private: 1 } },
      hours: { '12': 3 },
      // check_authentication, then two calls for each list.
      steamCalls: 5,
      steamMs: 0,
      steamMaxMs: 0
    })
    expect(data.log).toHaveLength(2)
  })

  it('keeps the totals for good, and the log for 7 days', async () => {
    const w = world()
    await start(w)
    w.clock.now += 1000 * 86_400_000
    const response = await metrics(w, METRICS_KEY, '?days=2000&log=100')
    const data = (await response.json()) as { days: { day: string }[]; log: unknown[] }
    expect(data.days.map((day) => day.day)).toEqual(['2026-06-15'])
    expect(data.log).toEqual([])
  })

  it('refuses a missing or wrong key, and each try is a strike', async () => {
    const w = world()
    expect((await metrics(w, null)).status).toBe(401)
    expect((await metrics(w, METRICS_KEY)).status).toBe(429)
    w.clock.now += 60_000
    expect((await metrics(w, `${METRICS_KEY}x`)).status).toBe(401)
    const response = await metrics(w, METRICS_KEY)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('300')
    w.clock.now += 300_000
    expect((await metrics(w, METRICS_KEY)).status).toBe(200)
  })

  it('never fails a request because counting failed', async () => {
    const w = world()
    w.redisDown = true
    expect((await start(w)).status).toBe(302)
    expect(w.lines).toHaveLength(1)
  })
})

describe('deploying the folder alone', () => {
  const read = (file: string): Record<string, unknown> =>
    JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')) as Record<
      string,
      unknown
    >

  it('has nothing to install', () => {
    const manifest = read('package.json')
    expect(manifest['dependencies']).toBeUndefined()
    expect(manifest['devDependencies']).toBeUndefined()
    expect(read('vercel.json')['installCommand']).toBe('')
    expect(read('tsconfig.json')['extends']).toBeUndefined()
  })
})
