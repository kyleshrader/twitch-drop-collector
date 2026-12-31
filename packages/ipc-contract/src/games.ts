// Searching Twitch's and Kick's games (categories), so a game without drops can be put on a list too.
import { z } from 'zod'

export const SearchGamesInput = z.object({ query: z.string().trim().min(1).max(100) })
export type SearchGamesInput = z.infer<typeof SearchGamesInput>

export const GameSearchResult = z.object({
  id: z.string(),
  /** The name lists use, as in campaigns. */
  name: z.string(),
  boxArtUrl: z.string().optional(),
  /** Its address: twitch.tv/directory/category/<slug>, or kick.com/category/<slug>. */
  slug: z.string().optional()
})
export type GameSearchResult = z.infer<typeof GameSearchResult>

/** One key per game, whatever the spelling. A copy of @tdc/kernel's (rule 7), checked by a test. */
export function gameKey(name: string): string {
  const key = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
  return key || name.trim().toLowerCase()
}
