// Progressive limits. A bucket counts requests in a fixed window; going over adds a strike and a
// block. `runCheck` here and the Lua in limiter-redis.ts are one algorithm: change them together.

export const WINDOW_MS = 600_000
export const DAY_MS = 86_400_000
export const MINUTE_MS = 60_000
export const BLOCKS_MS = [MINUTE_MS, 300_000, 1_800_000, 7_200_000, DAY_MS]
export const DAILY_STEAM_CALLS = 50_000
export const STEAM_CALLS_PER_MINUTE = 300

export const ALLOWANCE = { start: 10, return: 10, games: 10, steamId: 6, metrics: 30 }

/** n: requests counted, w: window start, s: strikes, u: blocked until. */
export interface State {
  n: number
  w: number
  s: number
  u: number
}

export interface Bucket {
  key: string
  /** Yesterday's key for the same caller, so a block outlives the daily salt. */
  previous: string
  limit: number
}

export interface Spend {
  dayKey: string
  minuteKey: string
  calls: number
}

export interface Check {
  buckets: Bucket[]
  /** Strike now, whatever the count (a wrong metrics key). */
  strike?: boolean
  /** Calls to Steam to take from the shared budget, if every bucket allows the request. */
  spend?: Spend
}

export interface Verdict {
  kind: 'ok' | 'limited' | 'budget'
  retryMs: number
  strikes: number
}

export type Limiter = (check: Check, now: number) => Promise<Verdict>

export interface Store {
  read(key: string): State | undefined
  write(key: string, state: State, ttlMs: number): void
  total(key: string): number
  add(key: string, amount: number, ttlMs: number): void
}

export function runCheck(store: Store, check: Check, now: number): Verdict {
  let strikes = 0
  for (const bucket of check.buckets) {
    let { n, w, s, u } = store.read(bucket.key) ??
      store.read(bucket.previous) ?? { n: 0, w: 0, s: 0, u: 0 }
    // One strike fades for each quiet day after a block ends.
    if (s > 0 && now > u) {
      const faded = Math.floor((now - u) / DAY_MS)
      if (faded > 0) {
        s = Math.max(0, s - faded)
        u += faded * DAY_MS
      }
    }
    let blocked = now < u
    if (!blocked && now - w >= WINDOW_MS) {
      n = 0
      w = now
    }
    n += 1
    // While blocked, n counts the hammering: another full allowance is another strike.
    if (check.strike || n > bucket.limit) {
      s = Math.min(s + 1, BLOCKS_MS.length)
      u = now + BLOCKS_MS[s - 1]!
      n = 0
      w = 0
      blocked = true
    }
    store.write(bucket.key, { n, w, s, u }, Math.max(u - now, 0) + s * DAY_MS + WINDOW_MS)
    strikes = Math.max(strikes, s)
    if (blocked) return { kind: 'limited', retryMs: u - now, strikes }
  }

  const spend = check.spend
  if (spend) {
    if (store.total(spend.dayKey) + spend.calls > DAILY_STEAM_CALLS) {
      return { kind: 'budget', retryMs: DAY_MS - (now % DAY_MS), strikes }
    }
    if (store.total(spend.minuteKey) + spend.calls > STEAM_CALLS_PER_MINUTE) {
      return { kind: 'budget', retryMs: MINUTE_MS - (now % MINUTE_MS), strikes }
    }
    store.add(spend.dayKey, spend.calls, 2 * DAY_MS)
    store.add(spend.minuteKey, spend.calls, 2 * MINUTE_MS)
  }
  return { kind: 'ok', retryMs: 0, strikes }
}

/** For start and return while Redis is away. Per instance, and forgotten with it. */
export function memoryLimiter(maxKeys = 5000): Limiter {
  const states = new Map<string, State>()
  const store: Store = {
    read: (key) => states.get(key),
    write: (key, state) => {
      if (!states.has(key) && states.size >= maxKeys) {
        states.delete(states.keys().next().value!)
      }
      states.set(key, state)
    },
    total: () => 0,
    add: () => {}
  }
  return async (check, now) => runCheck(store, check, now)
}
