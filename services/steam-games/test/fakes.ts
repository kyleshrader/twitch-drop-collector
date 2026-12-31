// Stand-ins for Upstash and Steam, behind one fake fetch. Nothing here touches the network.
import { memoryLimiter, runCheck, type State, type Store } from '../src/limiter.js'
import { LIMITER_LUA } from '../src/limiter-redis.js'
import { STEAM_LOGIN } from '../src/openid.js'
import type { Deps } from '../src/routes.js'

export const ORIGIN = 'https://service.example'
export const STEAM_ID = '76561197960287930'
export const KEY = 'FAKE-STEAM-KEY'
export const SECRET = 'test-secret-that-is-long-enough-123456'
export const METRICS_KEY = 'test-metrics-key'
export const IP = '203.0.113.7'

type Command = (string | number)[]

/** Just the Redis commands the service sends. EVAL of the limiter runs the TypeScript twin. */
export function fakeRedis(now: () => number): {
  run: (command: Command) => unknown
  data: Map<string, unknown>
  commands: Command[]
} {
  const data = new Map<string, unknown>()
  const expiry = new Map<string, number>()
  const commands: Command[] = []

  const get = <T>(key: string): T | undefined => {
    if ((expiry.get(key) ?? Infinity) <= now()) data.delete(key)
    return data.get(key) as T | undefined
  }
  const expire = (key: string, ms: number): void => void expiry.set(key, now() + ms)
  const hash = (key: string): Map<string, number> => {
    const found = get<Map<string, number>>(key) ?? new Map<string, number>()
    data.set(key, found)
    return found
  }
  const zset = (key: string): Map<string, number> => hash(key)

  const store: Store = {
    read: (key) => get<State>(key),
    write: (key, state, ttl) => {
      data.set(key, state)
      expire(key, ttl)
    },
    total: (key) => get<number>(key) ?? 0,
    add: (key, amount, ttl) => {
      data.set(key, (get<number>(key) ?? 0) + amount)
      expire(key, ttl)
    }
  }

  function run(command: Command): unknown {
    commands.push(command)
    const [name, ...args] = command.map(String)
    const key = args[0]!
    switch (name) {
      case 'EVAL': {
        const [script, count, ...rest] = args
        const keys = rest.slice(0, Number(count))
        const argv = rest.slice(Number(count))
        if (script !== LIMITER_LUA) {
          const fields = hash(keys[0]!)
          fields.set('steam_max_ms', Math.max(fields.get('steam_max_ms') ?? 0, Number(argv[0])))
          return 0
        }
        const [at, strike, buckets] = argv.map(Number) as [number, number, number]
        const calls = Number(argv[3 + buckets])
        const verdict = runCheck(
          store,
          {
            buckets: Array.from({ length: buckets }, (_, i) => ({
              key: keys[2 * i]!,
              previous: keys[2 * i + 1]!,
              limit: Number(argv[3 + i])
            })),
            strike: strike === 1,
            spend: calls
              ? { dayKey: keys[2 * buckets]!, minuteKey: keys[2 * buckets + 1]!, calls }
              : undefined
          },
          at
        )
        return [verdict.kind, verdict.retryMs, verdict.strikes]
      }
      case 'SET':
        if (get(key) !== undefined) return null
        data.set(key, args[1])
        expire(key, Number(args[4]) * 1000)
        return 'OK'
      case 'EXISTS':
        return args.filter((name) => get(name) !== undefined).length
      case 'INCRBY':
        data.set(key, (get<number>(key) ?? 0) + Number(args[1]))
        return data.get(key)
      case 'HINCRBY':
        hash(key).set(args[1]!, (hash(key).get(args[1]!) ?? 0) + Number(args[2]))
        return 1
      case 'HGETALL':
        return [...(get<Map<string, number>>(key) ?? [])].flatMap(([f, v]) => [f, String(v)])
      case 'ZADD':
        zset(key).set(args[2]!, Number(args[1]))
        return 1
      case 'ZREMRANGEBYSCORE':
        for (const [member, score] of zset(key)) {
          if (score <= Number(args[2])) zset(key).delete(member)
        }
        return 0
      case 'ZREMRANGEBYRANK': {
        const sorted = [...zset(key)].sort((a, b) => a[1] - b[1])
        const drop = Math.max(0, sorted.length + Number(args[2]) + 1)
        for (const [member] of sorted.slice(0, drop)) zset(key).delete(member)
        return 0
      }
      case 'ZREVRANGEBYSCORE':
        return [...(get<Map<string, number>>(key) ?? [])]
          .filter(([, score]) => score >= Number(args[2]))
          .sort((a, b) => b[1] - a[1])
          .slice(0, Number(args[5]))
          .map(([member]) => member)
      case 'EXPIRE':
        expire(key, Number(args[1]) * 1000)
        return 1
      default:
        throw new Error(`fake redis has no ${name}`)
    }
  }

  return { run, data, commands }
}

export interface World {
  deps: Deps
  redis: ReturnType<typeof fakeRedis>
  lines: string[]
  /** Every request that went to Steam. */
  steam: { url: string; init?: RequestInit }[]
  clock: { now: number }
  redisDown: boolean
  isValid: boolean
  summaries: () => Response
  owned: () => Response
}

export const reply = (body: unknown, status = 200): Response => Response.json(body, { status })

export function world(env: Record<string, string | undefined> = {}): World {
  const clock = { now: Date.parse('2026-06-15T12:00:00Z') }
  const redis = fakeRedis(() => clock.now)
  const lines: string[] = []

  const fetcher = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    if (url.startsWith('https://redis.example')) {
      if (state.redisDown) throw new Error('connect ECONNREFUSED')
      const body = JSON.parse(String(init?.body)) as Command & Command[]
      if (url.endsWith('/pipeline')) {
        return reply((body as Command[]).map((command) => ({ result: redis.run(command) })))
      }
      return reply({ result: redis.run(body) })
    }
    state.steam.push({ url, init })
    if (url === STEAM_LOGIN) {
      return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${state.isValid}\n`)
    }
    if (url.includes('GetPlayerSummaries')) return state.summaries()
    if (url.includes('GetOwnedGames')) return state.owned()
    throw new Error('unexpected request')
  }

  const state: World = {
    clock,
    redis,
    lines,
    steam: [],
    redisDown: false,
    isValid: true,
    summaries: () =>
      reply({ response: { players: [{ steamid: STEAM_ID, personaname: 'Robin' }] } }),
    owned: () =>
      reply({
        response: {
          game_count: 1,
          games: [{ appid: 440, name: 'Team Fortress 2', playtime_forever: 12 }]
        }
      }),
    deps: {
      env: {
        STEAM_API_KEY: KEY,
        SERVICE_SECRET: SECRET,
        METRICS_KEY,
        SERVICE_ORIGIN: ORIGIN,
        KV_REST_API_URL: 'https://redis.example',
        KV_REST_API_TOKEN: 'fake-token',
        ...env
      },
      fetch: fetcher as typeof fetch,
      now: () => clock.now,
      log: (line) => lines.push(line),
      memory: memoryLimiter(),
      usedNonces: new Map()
    }
  }
  return state
}
