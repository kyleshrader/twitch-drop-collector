// The user's Steam games, kept on this computer, for putting them in the library.
import { z } from 'zod'

/** The most games kept from one account. */
export const MAX_STEAM_GAMES = 20_000

export const SteamGame = z.object({
  appId: z.number().int().positive(),
  name: z.string().min(1).max(200),
  /** Played, in minutes. */
  minutes: z.number().nonnegative()
})
export type SteamGame = z.infer<typeof SteamGame>

export const SteamAccount = z.object({
  name: z.string(),
  games: z.array(SteamGame).max(MAX_STEAM_GAMES),
  /** When the list was read from Steam. */
  readAt: z.string()
})
export type SteamAccount = z.infer<typeof SteamAccount>

/** What's saved on this computer: no account until Steam is connected. */
export const SteamSaved = z.object({ account: SteamAccount.optional() })
export type SteamSaved = z.infer<typeof SteamSaved>

/** Where signing in to Steam and reading the games has got to. Kept in memory only. */
export const SteamConnecting = z.object({
  /** refused: Steam answered, but didn't sign the user in. failed: anything that couldn't be reached. */
  status: z.enum([
    'idle',
    'browser',
    'reading',
    'private',
    'cancelled',
    'refused',
    'failed',
    'busy'
  ]),
  /** With 'busy': when to try again. */
  retryAt: z.string().optional()
})
export type SteamConnecting = z.infer<typeof SteamConnecting>

export const SteamView = SteamSaved.extend({ connecting: SteamConnecting })
export type SteamView = z.infer<typeof SteamView>

/** How many games one steam:platforms request may ask about. */
export const MAX_PLATFORM_LOOKUPS = 20
const Name = z.string().trim().min(1).max(200)
export const SteamPlatformsInput = z.strictObject({
  games: z.array(Name).min(1).max(MAX_PLATFORM_LOOKUPS)
})
export type SteamPlatformsInput = z.infer<typeof SteamPlatformsInput>

/** Where a game has a category. A platform that couldn't be asked is absent, not false. */
export const GamePlatforms = z.object({
  /** As asked. */
  game: z.string(),
  twitch: z.boolean().optional(),
  kick: z.boolean().optional()
})
export type GamePlatforms = z.infer<typeof GamePlatforms>

export const SteamLookupInput = SteamPlatformsInput
/** A game looked up on Steam's store by name; kept for 30 days. */
export const SteamMatch = z.object({
  /** As asked. */
  game: z.string(),
  /** exact: one result, with the same name. */
  result: z.enum(['exact', 'unsure', 'none']),
  appId: z.number().int().positive().optional(),
  /** Steam's one-line description; only for exact. */
  description: z.string().max(1000).optional()
})
export type SteamMatch = z.infer<typeof SteamMatch>

/** Steam's portrait art for a game; some have none. */
export const steamCoverUrl = (appId: number): string =>
  `https://shared.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900.jpg`

/** Without the marks campaigns don't have in their names, so the two match. */
export const steamGameName = (name: string): string =>
  name.replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim() || name
