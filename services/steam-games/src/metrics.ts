// Daily counters, kept for good, and the recent log lines, both in Redis.
import { DAY_MS } from './limiter.js'
import type { Command, Redis } from './redis.js'
import { utcDay } from './secrets.js'
import type { SteamStats } from './steam.js'

/** The most days one report covers. */
export const REPORT_DAYS = 3660
export const LOG_LINES = 1000
const LOG_MS = 7 * DAY_MS
const LOG_KEY = 'sg:log'

const dayKey = (day: string): string => `sg:metrics:${day}`
export const budgetKey = (day: string): string => `sg:budget:${day}`

const KEEP_MAX_LUA = `
if tonumber(ARGV[1]) > (tonumber(redis.call('HGET', KEYS[1], 'steam_max_ms')) or 0) then
  redis.call('HSET', KEYS[1], 'steam_max_ms', ARGV[1])
end
return 0
`

export interface Entry {
  line: string
  route: string
  outcome: string
  stats: SteamStats
  /** Calls to Steam that the budget did not count beforehand (retries). */
  extraCalls: number
}

export async function record(redis: Redis, entry: Entry, now: number): Promise<void> {
  const day = utcDay(now)
  const key = dayKey(day)
  const { outcome, stats } = entry
  const add = (field: string, amount = 1): Command => ['HINCRBY', key, field, amount]

  const commands: Command[] = [
    add(`req:${entry.route}:${outcome}`),
    add(`hour:${new Date(now).toISOString().slice(11, 13)}`)
  ]
  if (stats.calls > 0) {
    commands.push(add('steam_calls', stats.calls), add('steam_ms', Math.round(stats.ms)))
    commands.push(['EVAL', KEEP_MAX_LUA, 1, key, Math.round(stats.max)])
  }
  if (entry.extraCalls > 0) commands.push(['INCRBY', budgetKey(day), entry.extraCalls])
  commands.push(
    // A sorted set by time, so old lines really go after 7 days.
    ['ZADD', LOG_KEY, now, entry.line],
    ['ZREMRANGEBYSCORE', LOG_KEY, '-inf', now - LOG_MS],
    ['ZREMRANGEBYRANK', LOG_KEY, 0, -(LOG_LINES + 1)],
    ['EXPIRE', LOG_KEY, LOG_MS / 1000]
  )
  await redis.pipeline(commands, 500)
}

/** Only what happened: a missing count, hour or day is 0. */
interface Day {
  day: string
  requests?: Record<string, Record<string, number>>
  /** Requests by UTC hour, '00' to '23'. */
  hours?: Record<string, number>
  steamCalls?: number
  steamMs?: number
  steamMaxMs?: number
}

/** HGETALL answers with fields and values in turn, and with nothing for a quiet day. */
function toDay(day: string, reply: unknown): Day | null {
  const flat = Array.isArray(reply) ? (reply as unknown[]) : []
  if (flat.length === 0) return null
  const result: Day = { day }
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const [kind, name, outcome] = String(flat[i]).split(':')
    const value = Number(flat[i + 1])
    if (kind === 'req' && name && outcome) ((result.requests ??= {})[name] ??= {})[outcome] = value
    else if (kind === 'hour' && name) (result.hours ??= {})[name] = value
    else if (kind === 'steam_calls') result.steamCalls = value
    else if (kind === 'steam_ms') result.steamMs = value
    else if (kind === 'steam_max_ms') result.steamMaxMs = value
  }
  return result
}

export async function report(
  redis: Redis,
  days: number,
  lines: number,
  now: number
): Promise<{ days: Day[]; log?: unknown[] }> {
  const names = Array.from({ length: days }, (_, i) => utcDay(now - i * DAY_MS))
  const commands: Command[] = names.map((day) => ['HGETALL', dayKey(day)])
  if (lines > 0) {
    commands.push(['ZREVRANGEBYSCORE', LOG_KEY, '+inf', now - LOG_MS, 'LIMIT', 0, lines])
  }
  const replies = await redis.pipeline(commands, 3000)
  const result = { days: names.flatMap((day, i) => toDay(day, replies[i]) ?? []) }
  if (lines === 0) return result
  const log = replies[days]
  return {
    ...result,
    log: Array.isArray(log) ? log.map((line) => JSON.parse(String(line)) as unknown) : []
  }
}
