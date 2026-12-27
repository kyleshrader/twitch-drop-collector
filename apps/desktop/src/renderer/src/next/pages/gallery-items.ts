// The Library's gallery of claimed drops: the same item claimed several times is one tile. Pure,
// so it's unit-tested apart from the page.
import type { CollectedDropView } from '@tdc/ipc-contract'
import { DATE_BUCKETS, dateBucket, type DateBucket } from '../format'

export interface GalleryItem {
  key: string
  name: string
  game: string
  imageUrl?: string
  /** A video of it, from the game's site. */
  videoUrl?: string
  /** Every time it was claimed, newest first; the ones without a known time last. */
  claims: CollectedDropView[]
}

export type GallerySort = 'newest' | 'game'
export const GALLERY_SORTS: readonly GallerySort[] = ['newest', 'game']

/** A heading: a date bucket (newest) or a game's name (by game). */
export type GalleryGroup =
  | { by: 'date'; bucket: DateBucket; items: GalleryItem[] }
  | { by: 'game'; game: string; items: GalleryItem[] }

const nameOf = (d: CollectedDropView): string => d.rewards.join(', ') || d.name
const newestFirst = (a: CollectedDropView, b: CollectedDropView): number =>
  (b.claimedAt ?? '').localeCompare(a.claimedAt ?? '')

/**
 * One item per game, name and picture: games reuse names such as "2 Hour Reward" for different
 * things, which only their pictures tell apart. A claim without a picture joins the item of its
 * name when there's only one it could be. Newest claim first.
 */
export function itemsOf(drops: readonly CollectedDropView[]): GalleryItem[] {
  const nameKey = (d: CollectedDropView): string => JSON.stringify([d.game, nameOf(d)])
  const pictures = new Map<string, Set<string>>()
  for (const d of drops) {
    if (!d.imageUrl) continue
    pictures.set(nameKey(d), (pictures.get(nameKey(d)) ?? new Set()).add(d.imageUrl))
  }
  const pictureOf = (d: CollectedDropView): string | undefined => {
    if (d.imageUrl) return d.imageUrl
    const known = [...(pictures.get(nameKey(d)) ?? [])]
    return known.length === 1 ? known[0] : undefined
  }
  const items = new Map<string, GalleryItem>()
  for (const d of [...drops].sort(newestFirst)) {
    const name = nameOf(d)
    const imageUrl = pictureOf(d)
    const key = JSON.stringify([d.game, name, imageUrl ?? ''])
    const item = items.get(key)
    if (item) {
      item.claims.push(d)
      if (d.videoUrl) item.videoUrl ??= d.videoUrl
    } else {
      items.set(key, {
        key,
        name,
        game: d.game,
        ...(imageUrl ? { imageUrl } : {}),
        ...(d.videoUrl ? { videoUrl: d.videoUrl } : {}),
        claims: [d]
      })
    }
  }
  return [...items.values()]
}

/** Items whose name, game, or a campaign or drop they came from contains `query`. */
export function searchItems(items: readonly GalleryItem[], query: string): GalleryItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...items]
  return items.filter((item) =>
    [item.name, item.game, ...item.claims.flatMap((c) => [c.name, c.campaign ?? ''])].some((text) =>
      text.toLowerCase().includes(q)
    )
  )
}

/** Items under headings, keeping their order inside each. */
export function groupItems(
  items: readonly GalleryItem[],
  sort: GallerySort,
  now: number
): GalleryGroup[] {
  if (sort === 'game') {
    const byGame = new Map<string, GalleryItem[]>()
    for (const item of items) byGame.set(item.game, [...(byGame.get(item.game) ?? []), item])
    return [...byGame.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([game, list]) => ({ by: 'game', game, items: list }))
  }
  const bucketOf = (item: GalleryItem): DateBucket => {
    const at = item.claims[0]?.claimedAt
    return at ? dateBucket(at, now) : 'older'
  }
  return DATE_BUCKETS.map((bucket) => ({
    by: 'date' as const,
    bucket,
    items: items.filter((item) => bucketOf(item) === bucket)
  })).filter((group) => group.items.length > 0)
}
