import { describe, expect, it } from 'vitest'

import { clientIp, groupAddress } from '../src/ip.js'
import {
  DAY_MS,
  memoryLimiter,
  runCheck,
  WINDOW_MS,
  type Check,
  type State,
  type Store,
  type Verdict
} from '../src/limiter.js'
import { LIMITER_LUA } from '../src/limiter-redis.js'
import { saltedHash } from '../src/secrets.js'
import { SECRET } from './fakes.js'

const MINUTE = 60_000

function setup(limit = 3): {
  states: Map<string, State>
  hit: (now: number, extra?: Partial<Check>) => Verdict
} {
  const states = new Map<string, State>()
  const store: Store = {
    read: (key) => states.get(key),
    write: (key, state) => void states.set(key, state),
    total: () => 0,
    add: () => {}
  }
  const buckets = [{ key: 'today', previous: 'yesterday', limit }]
  return { states, hit: (now, extra) => runCheck(store, { buckets, ...extra }, now) }
}

const T = Date.parse('2026-06-15T12:00:00Z')

/** Goes over a limit of 3 from a clean window. */
function overflow(hit: (now: number) => Verdict, now: number): Verdict {
  for (let i = 0; i < 3; i++) expect(hit(now).kind).toBe('ok')
  return hit(now)
}

describe('progressive limit', () => {
  it('allows the allowance in each window', () => {
    const { hit } = setup()
    for (const at of [T, T + WINDOW_MS]) {
      for (let i = 0; i < 3; i++) expect(hit(at).kind).toBe('ok')
    }
  })

  it('blocks for 1 min, 5 min, 30 min, 2 h, then 24 h at most', () => {
    const { hit } = setup()
    let now = T
    const blocks = [1, 5, 30, 120, 1440, 1440].map((minutes) => minutes * MINUTE)
    for (const [index, block] of blocks.entries()) {
      expect(overflow(hit, now)).toEqual({
        kind: 'limited',
        retryMs: block,
        strikes: Math.min(index + 1, 5)
      })
      now += block
    }
  })

  it('does not extend a block for a few requests during it', () => {
    const { hit } = setup()
    overflow(hit, T)
    for (let i = 1; i <= 3; i++) {
      expect(hit(T + i * 1000)).toEqual({ kind: 'limited', retryMs: MINUTE - i * 1000, strikes: 1 })
    }
    expect(hit(T + MINUTE).kind).toBe('ok')
  })

  it('escalates when hammered past another full allowance', () => {
    const { hit } = setup()
    overflow(hit, T)
    for (let i = 0; i < 3; i++) hit(T + 1000)
    expect(hit(T + 1000)).toEqual({ kind: 'limited', retryMs: 5 * MINUTE, strikes: 2 })
    for (let i = 0; i < 3; i++) hit(T + 2000)
    expect(hit(T + 2000).strikes).toBe(3)
  })

  it('fades one strike for each quiet day after a block', () => {
    const { hit } = setup()
    let now = T
    for (const block of [1, 5, 30]) {
      overflow(hit, now)
      now += block * MINUTE
    }
    // Under a day: still three strikes, so the next is the fourth step.
    expect(overflow(hit, now + DAY_MS - 1).strikes).toBe(4)
    now += DAY_MS - 1 + 120 * MINUTE
    expect(hit(now + 2 * DAY_MS).strikes).toBe(2)
    expect(hit(now + 10 * DAY_MS).strikes).toBe(0)
  })

  it('strikes at once when told to, and keeps the block over a new day', () => {
    const { hit, states } = setup()
    expect(hit(T, { strike: true }).retryMs).toBe(MINUTE)
    states.set('yesterday', states.get('today')!)
    states.delete('today')
    expect(hit(T + 1000).kind).toBe('limited')
  })

  it('stops the memory limiter growing without end', async () => {
    const limiter = memoryLimiter(2)
    const check = (key: string): Check => ({ buckets: [{ key, previous: '-', limit: 1 }] })
    await limiter(check('a'), T)
    await limiter(check('b'), T)
    await limiter(check('c'), T)
    expect((await limiter(check('a'), T)).kind).toBe('ok')
    expect((await limiter(check('c'), T)).kind).toBe('limited')
  })

  it('has the Lua built from the same numbers', () => {
    expect(LIMITER_LUA).toContain('BLOCKS = { 60000, 300000, 1800000, 7200000, 86400000 }')
    expect(LIMITER_LUA).toContain('WINDOW, DAY, MINUTE = 600000, 86400000, 60000')
    expect(LIMITER_LUA).toContain('> 50000 then')
    expect(LIMITER_LUA).toContain('> 300 then')
  })
})

describe('addresses', () => {
  it('takes the address from the header Vercel sets', () => {
    const headers = new Headers({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-real-ip': '1.1.1.1' })
    expect(clientIp(headers)).toBe('203.0.113.7')
    expect(clientIp(new Headers({ 'x-real-ip': '1.1.1.1' }))).toBe('1.1.1.1')
  })

  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002::9', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['::ffff:cb00:7107', '203.0.113.7'],
    ['', 'unknown'],
    ['evil', 'unknown']
  ])('groups %s as %s', (ip, group) => {
    expect(groupAddress(ip)).toBe(group)
  })

  it('hashes an address differently each day', () => {
    const one = saltedHash(SECRET, '2026-06-15', '203.0.113.7')
    expect(one).not.toContain('203')
    expect(saltedHash(SECRET, '2026-06-16', '203.0.113.7')).not.toBe(one)
  })
})
