// Searching Kick's categories. Kick matches the text anywhere in a name, punctuation included,
// and answers in no useful order and without a limit, so the order and the limit are set here.
import { gameKey } from '@tdc/kernel'

/** Kick answers shorter searches with an error. */
export const KICK_MIN_SEARCH = 3

export interface KickFoundCategory {
  id: string
  name: string
  slug?: string
  imageUrl?: string
  viewers: number
}

const words = (text: string): string[] => text.split(/\s+/).filter(Boolean)

/**
 * What to ask instead when Kick finds nothing for a phrase: its longest word. "guild wars
 * reforged" then finds "Guild Wars: Reforged".
 */
export function widerSearch(query: string): string | undefined {
  const all = words(query)
  if (all.length < 2) return undefined
  const longest = all.reduce((a, b) => (b.length > a.length ? b : a))
  return longest.length >= KICK_MIN_SEARCH ? longest : undefined
}

/** The categories with every word of the search in their name, whatever the punctuation. */
export function withAllWords(
  found: readonly KickFoundCategory[],
  query: string
): KickFoundCategory[] {
  const keys = words(query).map(gameKey)
  return found.filter(({ name }) => keys.every((key) => gameKey(name).includes(key)))
}

/** The name itself first, then names starting with it, then a word that does, then the rest. */
export function bestFirst(
  found: readonly KickFoundCategory[],
  query: string,
  limit: number
): KickFoundCategory[] {
  const wanted = gameKey(query)
  const place = (name: string): number => {
    const key = gameKey(name)
    if (key === wanted) return 0
    if (key.startsWith(wanted)) return 1
    const starts = words(name).map((_, i, all) => gameKey(all.slice(i).join(' ')))
    return starts.some((s) => s.startsWith(wanted)) ? 2 : 3
  }
  return found
    .map((category) => ({ category, place: place(category.name) }))
    .sort(
      (a, b) =>
        a.place - b.place ||
        b.category.viewers - a.category.viewers ||
        a.category.name.localeCompare(b.category.name)
    )
    .slice(0, limit)
    .map(({ category }) => category)
}
