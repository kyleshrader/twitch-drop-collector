// `runCheck` from limiter.ts as one Lua script, so a check is atomic.
// KEYS: key and previous key per bucket, then the day and minute budget keys if calls > 0.
// ARGV: now, strike (0 or 1), bucket count, each bucket's limit, calls.
import {
  BLOCKS_MS,
  DAILY_STEAM_CALLS,
  DAY_MS,
  MINUTE_MS,
  STEAM_CALLS_PER_MINUTE,
  WINDOW_MS,
  type Limiter,
  type Verdict
} from './limiter.js'
import type { Redis } from './redis.js'

export const LIMITER_LUA = `
local WINDOW, DAY, MINUTE = ${WINDOW_MS}, ${DAY_MS}, ${MINUTE_MS}
local BLOCKS = { ${BLOCKS_MS.join(', ')} }
local now = tonumber(ARGV[1])
local strike = ARGV[2] == '1'
local count = tonumber(ARGV[3])
local strikes = 0

for i = 1, count do
  local key = KEYS[2 * i - 1]
  local v = redis.call('HMGET', key, 'n', 'w', 's', 'u')
  if not v[1] then v = redis.call('HMGET', KEYS[2 * i], 'n', 'w', 's', 'u') end
  local n, w = tonumber(v[1]) or 0, tonumber(v[2]) or 0
  local s, u = tonumber(v[3]) or 0, tonumber(v[4]) or 0
  if s > 0 and now > u then
    local faded = math.floor((now - u) / DAY)
    if faded > 0 then
      s = math.max(0, s - faded)
      u = u + faded * DAY
    end
  end
  local blocked = now < u
  if not blocked and now - w >= WINDOW then
    n, w = 0, now
  end
  n = n + 1
  if strike or n > tonumber(ARGV[3 + i]) then
    s = math.min(s + 1, #BLOCKS)
    u = now + BLOCKS[s]
    n, w = 0, 0
    blocked = true
  end
  redis.call('HSET', key, 'n', n, 'w', w, 's', s, 'u', u)
  redis.call('PEXPIRE', key, math.max(u - now, 0) + s * DAY + WINDOW)
  strikes = math.max(strikes, s)
  if blocked then return { 'limited', u - now, strikes } end
end

local calls = tonumber(ARGV[4 + count])
if calls > 0 then
  local dayKey, minuteKey = KEYS[2 * count + 1], KEYS[2 * count + 2]
  if (tonumber(redis.call('GET', dayKey)) or 0) + calls > ${DAILY_STEAM_CALLS} then
    return { 'budget', DAY - now % DAY, strikes }
  end
  if (tonumber(redis.call('GET', minuteKey)) or 0) + calls > ${STEAM_CALLS_PER_MINUTE} then
    return { 'budget', MINUTE - now % MINUTE, strikes }
  end
  redis.call('INCRBY', dayKey, calls)
  redis.call('PEXPIRE', dayKey, 2 * DAY)
  redis.call('INCRBY', minuteKey, calls)
  redis.call('PEXPIRE', minuteKey, 2 * MINUTE)
end
return { 'ok', 0, strikes }
`

export function redisLimiter(redis: Redis): Limiter {
  return async ({ buckets, strike, spend }, now) => {
    const keys = buckets.flatMap((bucket) => [bucket.key, bucket.previous])
    if (spend) keys.push(spend.dayKey, spend.minuteKey)
    const limits = buckets.map((bucket) => bucket.limit)
    const reply = await redis.command(
      [
        'EVAL',
        LIMITER_LUA,
        keys.length,
        ...keys,
        now,
        strike ? 1 : 0,
        buckets.length,
        ...limits,
        spend?.calls ?? 0
      ],
      2000
    )
    return toVerdict(reply)
  }
}

function toVerdict(reply: unknown): Verdict {
  if (!Array.isArray(reply)) throw new Error('redis')
  const [kind, retryMs, strikes] = reply as unknown[]
  if (kind !== 'ok' && kind !== 'limited' && kind !== 'budget') throw new Error('redis')
  return { kind, retryMs: Number(retryMs), strikes: Number(strikes) }
}
