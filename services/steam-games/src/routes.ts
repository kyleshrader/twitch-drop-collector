// The four endpoints. Each returns its answer and fills in what the log line needs.
import { metricsKey, serviceOrigin, serviceSecret, steamApiKey, type Env } from './config.js'
import { blank, json, readBody, redirect, retryAfter } from './http.js'
import { clientIp, groupAddress } from './ip.js'
import {
  ALLOWANCE,
  DAY_MS,
  MINUTE_MS,
  type Bucket,
  type Check,
  type Limiter,
  type Verdict
} from './limiter.js'
import { redisLimiter } from './limiter-redis.js'
import { budgetKey, LOG_LINES, report, REPORT_DAYS } from './metrics.js'
import {
  appUrl,
  checkAssertion,
  confirmWithSteam,
  loginUrl,
  parseSignIn,
  returnTo,
  type SignIn
} from './openid.js'
import type { Redis } from './redis.js'
import { readTicket, sameText, saltedHash, sha256, signTicket, utcDay } from './secrets.js'
import { readLibrary, SteamError, type SteamStats } from './steam.js'

export type Route = 'start' | 'return' | 'games' | 'metrics'

export type Outcome =
  | 'ok'
  | 'private'
  | 'cancelled'
  | 'failed'
  | 'bad_request'
  | 'expired'
  | 'limited'
  | 'banned'
  | 'budget'
  | 'steam'

export interface Deps {
  env: Env
  fetch: typeof fetch
  now: () => number
  log: (line: string) => void
  /** Used by start and return when Redis can't be reached. */
  memory: Limiter
  usedNonces: Map<string, number>
}

export interface Context {
  request: Request
  url: URL
  deps: Deps
  redis: () => Redis
  stats: SteamStats
  /** Hash of the caller's address. */
  ip?: string
  /** The SteamID, once proven. */
  sid?: string
  /** Calls already taken from the daily budget. */
  budgeted: number
}

export interface Answer {
  response: Response
  outcome: Outcome
}

const BODY_LIMIT = 4096
const NONCE_SECONDS = 360
const CALLS_PER_LIBRARY = 2

const answer = (outcome: Outcome, response: Response): Answer => ({ response, outcome })

const wrongMethod = (allow: string): Answer =>
  answer('bad_request', json(405, { error: 'bad_request' }, { allow }))

function bucket(ctx: Context, name: string, value: string, limit: number): Bucket {
  const secret = serviceSecret(ctx.deps.env)
  const key = (at: number): string => `sg:limit:${name}:${saltedHash(secret, utcDay(at), value)}`
  const now = ctx.deps.now()
  return { key: key(now), previous: key(now - DAY_MS), limit }
}

const addressBucket = (ctx: Context, route: Route): Bucket =>
  bucket(ctx, route, groupAddress(clientIp(ctx.request.headers)), ALLOWANCE[route])

const limit = (ctx: Context, limiter: Limiter, check: Check): Promise<Verdict> =>
  limiter(check, ctx.deps.now())

/** Whether the maintainer has added `sg:ban:<ip hash or SteamID>` to Redis. */
async function banned(ctx: Context): Promise<boolean> {
  const keys = [ctx.ip, ctx.sid].flatMap((id) => (id ? [`sg:ban:${id}`] : []))
  try {
    return Number(await ctx.redis().command(['EXISTS', ...keys], 2000)) > 0
  } catch {
    // Without Redis, game lists are refused anyway.
    return false
  }
}

/** For the pages the browser visits: Redis, or this instance's memory without it. */
async function browserLimit(ctx: Context, route: Route): Promise<Verdict['kind'] | 'banned'> {
  if (await banned(ctx)) return 'banned'
  const check = { buckets: [addressBucket(ctx, route)] }
  const redis = ctx.redis()
  try {
    return (await limit(ctx, redisLimiter(redis), check)).kind
  } catch {
    return (await limit(ctx, ctx.deps.memory, check)).kind
  }
}

const busyRedirect = (outcome: Outcome, signIn: SignIn): Answer =>
  answer(outcome, redirect(appUrl(signIn, { error: 'busy' })))

const badSignIn = (): Answer => answer('bad_request', blank(400))

export async function start(ctx: Context): Promise<Answer> {
  if (ctx.request.method !== 'GET') return wrongMethod('GET')
  const origin = serviceOrigin(ctx.deps.env)
  const verdict = await browserLimit(ctx, 'start')
  const signIn = parseSignIn(ctx.url.searchParams)
  if (!signIn) return badSignIn()
  if (verdict !== 'ok') return busyRedirect(verdict, signIn)
  return answer('ok', redirect(loginUrl(origin, signIn)))
}

/** Steam accepts a sign-in once; this also remembers it here. */
async function firstUse(ctx: Context, nonce: string): Promise<boolean> {
  const hash = sha256(nonce)
  const now = ctx.deps.now()
  const used = ctx.deps.usedNonces
  for (const [key, until] of used) if (until <= now) used.delete(key)
  if (used.has(hash)) return false
  used.set(hash, now + NONCE_SECONDS * 1000)
  try {
    const set = ['SET', `sg:nonce:${hash}`, 1, 'NX', 'EX', NONCE_SECONDS]
    return (await ctx.redis().command(set, 2000)) === 'OK'
  } catch {
    return true
  }
}

export async function finish(ctx: Context): Promise<Answer> {
  if (ctx.request.method !== 'GET') return wrongMethod('GET')
  const { env, fetch: fetcher, now } = ctx.deps
  const origin = serviceOrigin(env)
  const verdict = await browserLimit(ctx, 'return')
  const query = ctx.url.searchParams
  const signIn = parseSignIn(query)
  if (!signIn) return badSignIn()
  if (verdict !== 'ok') return busyRedirect(verdict, signIn)

  const back = (outcome: Outcome, error: 'cancelled' | 'failed' | 'unreachable'): Answer =>
    answer(outcome, redirect(appUrl(signIn, { error })))
  if (query.get('openid.mode') === 'cancel') return back('cancelled', 'cancelled')

  const claim = checkAssertion(query, returnTo(origin, signIn), now())
  if (!claim) return back('failed', 'failed')
  try {
    if (!(await confirmWithSteam(query, fetcher, now, ctx.stats))) return back('failed', 'failed')
  } catch (error) {
    if (error instanceof SteamError) return back('steam', 'unreachable')
    throw error
  }
  ctx.sid = claim.id
  if (!(await firstUse(ctx, claim.nonce))) return back('failed', 'failed')

  const ticket = signTicket(serviceSecret(env), claim.id, signIn.challenge, now())
  return answer('ok', redirect(appUrl(signIn, { ticket })))
}

function parseBody(body: string | null): { ticket: string; verifier: string } | null {
  if (body === null) return null
  try {
    const { ticket, verifier } = JSON.parse(body) as Record<string, unknown>
    if (typeof ticket !== 'string' || typeof verifier !== 'string') return null
    return { ticket, verifier }
  } catch {
    return null
  }
}

export async function games(ctx: Context): Promise<Answer> {
  if (ctx.request.method !== 'POST') return wrongMethod('POST')
  const { env, fetch: fetcher, now } = ctx.deps
  const key = steamApiKey(env)
  const secret = serviceSecret(env)
  const redis = ctx.redis()

  const body = parseBody(await readBody(ctx.request, BODY_LIMIT))
  const id = body && readTicket(secret, body.ticket, body.verifier, now())
  if (id) ctx.sid = id
  if (await banned(ctx)) {
    return answer('banned', json(429, { error: 'busy' }, retryAfter(DAY_MS)))
  }
  const check: Check = { buckets: [addressBucket(ctx, 'games')] }
  if (id) {
    check.buckets.push(bucket(ctx, 'steam', id, ALLOWANCE.steamId))
    check.spend = {
      dayKey: budgetKey(utcDay(now())),
      minuteKey: `sg:burst:${Math.floor(now() / MINUTE_MS)}`,
      calls: CALLS_PER_LIBRARY
    }
  }

  let verdict: Verdict
  try {
    verdict = await limit(ctx, redisLimiter(redis), check)
  } catch {
    // Without limits the key is unprotected, so nothing goes to Steam.
    return answer('failed', json(429, { error: 'busy' }, retryAfter(MINUTE_MS)))
  }
  if (verdict.kind !== 'ok') {
    return answer(verdict.kind, json(429, { error: 'busy' }, retryAfter(verdict.retryMs)))
  }
  if (!body) return answer('bad_request', json(400, { error: 'bad_request' }))
  if (!id) return answer('expired', json(401, { error: 'expired' }))

  ctx.budgeted = CALLS_PER_LIBRARY
  try {
    const library = await readLibrary(key, id, fetcher, now, ctx.stats)
    if ('private' in library) return answer('private', json(200, library))
    return answer('ok', json(200, library))
  } catch (error) {
    if (error instanceof SteamError) return answer('steam', json(502, { error: 'steam' }))
    throw error
  }
}

function whole(value: string | null, fallback: number, min: number, max: number): number {
  const number = value && /^\d{1,6}$/.test(value) ? Number(value) : fallback
  return Math.min(max, Math.max(min, number))
}

export async function metrics(ctx: Context): Promise<Answer> {
  if (ctx.request.method !== 'GET') return wrongMethod('GET')
  const expected = `Bearer ${metricsKey(ctx.deps.env)}`
  const redis = ctx.redis()
  const limiter = redisLimiter(redis)
  const buckets = [addressBucket(ctx, 'metrics')]
  try {
    const verdict = await limit(ctx, limiter, { buckets })
    if (verdict.kind === 'ok') {
      if (sameText(ctx.request.headers.get('authorization') ?? '', expected)) {
        const query = ctx.url.searchParams
        const days = whole(query.get('days'), 7, 1, REPORT_DAYS)
        const lines = whole(query.get('log'), 0, 0, LOG_LINES)
        return answer('ok', json(200, await report(redis, days, lines, ctx.deps.now())))
      }
      await limit(ctx, limiter, { buckets, strike: true })
      return answer('failed', json(401, { error: 'unauthorized' }))
    }
    return answer('limited', json(429, { error: 'busy' }, retryAfter(verdict.retryMs)))
  } catch {
    return answer('failed', json(503, { error: 'busy' }, retryAfter(MINUTE_MS)))
  }
}
