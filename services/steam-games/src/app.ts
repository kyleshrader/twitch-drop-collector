// Runs a route, then writes its one log line and counters. The line holds the SteamID and a
// keyed hash of the address, never the address, a name, ticket, verifier, query string or response.
import { MissingConfig, redisConfig, serviceSecret } from './config.js'
import { json } from './http.js'
import { clientIp, groupAddress } from './ip.js'
import { memoryLimiter } from './limiter.js'
import { record } from './metrics.js'
import { redisClient, type Redis } from './redis.js'
import {
  finish,
  games,
  metrics,
  start,
  type Answer,
  type Context,
  type Deps,
  type Route
} from './routes.js'
import { addressHash } from './secrets.js'

const ROUTES: Record<Route, (ctx: Context) => Promise<Answer>> = {
  start,
  return: finish,
  games,
  metrics
}

export function defaultDeps(): Deps {
  return {
    env: process.env,
    fetch: (input, init) => fetch(input, init),
    now: () => Date.now(),
    log: (line) => console.log(line),
    memory: memoryLimiter(),
    usedNonces: new Map()
  }
}

// Kept while the instance lives.
const shared = defaultDeps()

export async function serve(route: Route, request: Request, deps = shared): Promise<Response> {
  const started = deps.now()
  let client: Redis | undefined
  const redis = (): Redis => {
    const { url, token } = redisConfig(deps.env)
    return (client ??= redisClient(url, token, deps.fetch))
  }

  let missing: string | undefined
  let result: Answer
  const ctx: Context = {
    request,
    url: new URL(request.url, 'http://localhost'),
    deps,
    redis,
    stats: { calls: 0, ms: 0, max: 0 },
    budgeted: 0
  }
  try {
    ctx.ip = addressHash(serviceSecret(deps.env), groupAddress(clientIp(request.headers)))
    result = await ROUTES[route](ctx)
  } catch (error) {
    // Only the variable's name is kept; other errors may quote a URL.
    if (error instanceof MissingConfig) missing = error.variable
    result = { outcome: 'failed', response: json(500, { error: 'failed' }) }
  }

  const now = deps.now()
  const country = request.headers.get('x-vercel-ip-country') ?? ''
  const line = JSON.stringify({
    time: new Date(now).toISOString(),
    route,
    result: result.outcome,
    ms: now - started,
    steamMs: ctx.stats.ms,
    country: /^[A-Z]{2}$/.test(country) ? country : undefined,
    sid: ctx.sid,
    ip: ctx.ip,
    missing
  })
  deps.log(line)

  try {
    const extraCalls = ctx.budgeted && ctx.stats.calls - ctx.budgeted
    await record(
      redis(),
      { line, route, outcome: result.outcome, stats: ctx.stats, extraCalls },
      now
    )
  } catch {
    // Counting never fails a request.
  }
  return result.response
}
