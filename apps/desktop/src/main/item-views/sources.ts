// Where item views (a video of a claimed item, shown in the Library) come from. One file per game
// in this folder, each reading only the game's official site; list it in ITEM_VIEW_SOURCES.
import { rust } from './rust'

export interface ListedItem {
  /** The item's name, as the site words it. */
  name: string
  video: string
}

export interface ItemViewSource {
  /** The game's name on Twitch. */
  game: string
  /** The site's pages of current drops: one per platform. */
  pages: readonly string[]
  /** The only host its videos are downloaded from. */
  videoHost: string
  /** Items the page no longer lists but whose videos are still up, by their names on Twitch. */
  past: readonly (ListedItem & { claimedFrom: string; claimedUntil: string })[]
  /** The items on the page. */
  parse(html: string): ListedItem[]
}

export const ITEM_VIEW_SOURCES: readonly ItemViewSource[] = [rust]

const wordsOf = (name: string): string[] =>
  name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/**
 * The listed item a drop is. Sites word names a little differently ("Christmas Frozen Garage
 * Door", or "Team hJune" for "Team hJune Turret"), so one name may hold all the words of the
 * other. Nothing when it could be more than one item.
 */
export function matchItem(drop: string, items: readonly ListedItem[]): ListedItem | undefined {
  const wanted = wordsOf(drop)
  const only = (found: ListedItem[]): ListedItem | undefined =>
    new Set(found.map((i) => i.video)).size === 1 ? found[0] : undefined
  const same = items.filter((i) => wordsOf(i.name).join(' ') === wanted.join(' '))
  if (same.length > 0) return only(same)
  const holds = (all: string[], some: string[]): boolean =>
    some.length >= 2 && some.every((word) => all.includes(word))
  return only(
    items.filter((i) => {
      const words = wordsOf(i.name)
      return holds(words, wanted) || holds(wanted, words)
    })
  )
}
