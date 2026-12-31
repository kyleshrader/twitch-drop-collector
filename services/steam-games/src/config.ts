// Environment settings. A missing one is reported by name, never by value.

export type Env = Record<string, string | undefined>

export class MissingConfig extends Error {
  readonly variable: string
  constructor(variable: string) {
    super(`${variable} is not set`)
    this.variable = variable
  }
}

function need(env: Env, name: string, minLength = 1): string {
  const value = env[name]
  if (!value || value.length < minLength) throw new MissingConfig(name)
  return value
}

export const steamApiKey = (env: Env): string => need(env, 'STEAM_API_KEY')

export const serviceSecret = (env: Env): string => need(env, 'SERVICE_SECRET', 32)

export const metricsKey = (env: Env): string => need(env, 'METRICS_KEY')

/** The service's own https origin. The Host header is never trusted for it. */
export function serviceOrigin(env: Env): string {
  const value = need(env, 'SERVICE_ORIGIN').replace(/\/$/, '')
  const url = URL.canParse(value) ? new URL(value) : null
  if (url?.protocol !== 'https:' || url.origin !== value) throw new MissingConfig('SERVICE_ORIGIN')
  return value
}

export function redisConfig(env: Env): { url: string; token: string } {
  const prefix = env['KV_REST_API_URL'] ? 'KV_REST_API' : 'UPSTASH_REDIS_REST'
  const url = need(env, `${prefix}_URL`).replace(/\/$/, '')
  return { url, token: need(env, `${prefix}_TOKEN`) }
}
