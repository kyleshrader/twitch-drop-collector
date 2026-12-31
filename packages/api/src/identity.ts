// Twitch's identity endpoint (id.twitch.tv): token validation.
import { z } from 'zod'
import { ResponseShapeError } from './errors'
import { checkShape, safely, type ApiMonitor } from './monitor'
import type { HttpClient } from './http'

export const TokenInfo = z.looseObject({
  client_id: z.string(),
  login: z.string(),
  user_id: z.string(),
  /** Seconds until expiry; 0 for tokens that don't expire. */
  expires_in: z.number().nullish()
})
export type TokenInfo = z.infer<typeof TokenInfo>

export interface IdentityClient {
  /** The token's owner, or undefined if Twitch says the token is invalid (401). */
  validate(accessToken: string, signal?: AbortSignal): Promise<TokenInfo | undefined>
}

function parse<T>(schema: z.ZodType<T>, operation: string, text: string, monitor?: ApiMonitor): T {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new ResponseShapeError(operation, ['response is not JSON'])
  }
  const result = checkShape(monitor, 'identity', operation, schema, json)
  if (!result.success) {
    throw new ResponseShapeError(
      operation,
      result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
    )
  }
  return result.data
}

export function createIdentityClient(deps: {
  http: HttpClient
  /** Base URL, normally https://id.twitch.tv. */
  url: string
  /** Told about responses that suggest Twitch changed its API. */
  monitor?: ApiMonitor
}): IdentityClient {
  const { http, url } = deps
  const monitor = safely(deps.monitor)

  return {
    async validate(accessToken, signal) {
      const response = await http.request({
        method: 'GET',
        url: `${url}/oauth2/validate`,
        headers: { Authorization: `OAuth ${accessToken}` },
        signal
      })
      if (response.status === 401) return undefined
      if (response.status !== 200) {
        throw new ResponseShapeError('validate', [`HTTP ${response.status}`])
      }
      return parse(TokenInfo, 'validate', response.text, monitor)
    }
  }
}
