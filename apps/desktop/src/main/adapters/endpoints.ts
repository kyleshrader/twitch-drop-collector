import {
  KICK_ENDPOINTS,
  TWITCH_ENDPOINTS,
  type KickEndpoints,
  type TwitchEndpoints
} from '@tdc/api'
import { z } from 'zod'

const Override = z.strictObject({
  web: z.url().optional(),
  id: z.url().optional(),
  gql: z.url().optional(),
  usher: z.url().optional(),
  pubsub: z.url().optional()
})

/**
 * Where item views are fetched from instead of the games' sites (TDC_ITEM_VIEWS_ORIGIN), so
 * end-to-end tests never contact them. Ignored in packaged builds.
 */
export function itemViewUrl(
  url: string,
  env: Readonly<Record<string, string | undefined>>,
  isPackaged: boolean
): string {
  const origin = env['TDC_ITEM_VIEWS_ORIGIN']
  return origin && !isPackaged ? new URL(new URL(url).pathname, origin).href : url
}

/** The games-list service that signs in to Steam (services/steam-games). */
export const STEAM_SERVICE = 'https://stream-drop-collector.vercel.app'

/** STEAM_SERVICE, or TDC_STEAM_SERVICE in development and tests. Ignored in packaged builds. */
export function resolveSteamService(
  env: Readonly<Record<string, string | undefined>>,
  isPackaged: boolean
): string {
  const service = env['TDC_STEAM_SERVICE']
  return service && !isPackaged ? service : STEAM_SERVICE
}

/** Steam's store, for looking games up by name. */
export const STEAM_STORE = 'https://store.steampowered.com'

/**
 * STEAM_STORE, or TDC_STEAM_STORE in development and tests. Invisible test runs with neither get
 * an address that answers nothing, so they never reach Steam. Ignored in packaged builds.
 */
export function resolveSteamStore(
  env: Readonly<Record<string, string | undefined>>,
  isPackaged: boolean
): string {
  if (isPackaged) return STEAM_STORE
  if (env['TDC_STEAM_STORE']) return env['TDC_STEAM_STORE']
  return env['TDC_E2E_INVISIBLE'] === '1' ? 'http://127.0.0.1:9' : STEAM_STORE
}

/** Kick's endpoints, all on TDC_KICK_ORIGIN in end-to-end tests. Ignored in packaged builds. */
export function resolveKickEndpoints(
  env: Readonly<Record<string, string | undefined>>,
  isPackaged: boolean
): KickEndpoints {
  const origin = env['TDC_KICK_ORIGIN']
  return origin && !isPackaged ? { web: origin, api: origin, sockets: origin } : KICK_ENDPOINTS
}

/**
 * Twitch endpoints, optionally overridden by TDC_TWITCH_ENDPOINTS (JSON) so end-to-end tests can
 * use a mock Twitch. The override is ignored in packaged builds.
 */
export function resolveEndpoints(
  env: Readonly<Record<string, string | undefined>>,
  isPackaged: boolean
): TwitchEndpoints {
  const raw = env['TDC_TWITCH_ENDPOINTS']
  if (!raw || isPackaged) return TWITCH_ENDPOINTS
  const override = Override.parse(JSON.parse(raw))
  return { ...TWITCH_ENDPOINTS, ...override }
}
