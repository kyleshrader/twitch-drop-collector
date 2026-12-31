// The Drops gallery's headings: by month, newest first, or by game. Repeats of one item under a
// heading share a tile.
import type { PlatformDrop } from '../data'
import { shortDate } from '../format'
import { PLATFORMS, type Platform } from '../platform'
import { itemsOf, type GalleryItem } from './gallery-items'
import { strings } from './strings'

export type Item = GalleryItem & { platform: Platform }

export interface GalleryHeading {
  label: string
  /** Claims under it, repeats included. */
  count: number
  items: Item[]
}

const newest = (item: Item): string => item.claims[0]?.claimedAt ?? ''

function tiles(drops: readonly PlatformDrop[]): Item[] {
  return PLATFORMS.flatMap((platform) =>
    itemsOf(drops.filter((d) => d.platform === platform)).map((item) => ({
      ...item,
      key: `${platform}:${item.key}`,
      platform
    }))
  ).sort((a, b) => newest(b).localeCompare(newest(a)))
}

const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' })

/** "This month", "November", or "November 2025" for another year. */
export function monthLabel(iso: string | undefined, now: number): string {
  if (!iso) return strings.noDate
  const at = new Date(iso)
  const today = new Date(now)
  if (at.getFullYear() !== today.getFullYear()) return `${MONTH.format(at)} ${at.getFullYear()}`
  return at.getMonth() === today.getMonth() ? strings.thisMonth : MONTH.format(at)
}

export function galleryOf(
  drops: readonly PlatformDrop[],
  by: 'date' | 'game',
  now: number
): GalleryHeading[] {
  const sorted = [...drops].sort((a, b) => (b.claimedAt ?? '').localeCompare(a.claimedAt ?? ''))
  const headings = new Map<string, PlatformDrop[]>()
  for (const d of sorted) {
    const label = by === 'game' ? d.game : monthLabel(d.claimedAt, now)
    const list = headings.get(label)
    if (list) list.push(d)
    else headings.set(label, [d])
  }
  const all = [...headings].map(([label, list]) => ({
    label,
    count: list.length,
    items: tiles(list)
  }))
  return by === 'game' ? all.sort((a, b) => a.label.localeCompare(b.label)) : all
}

/** When a drop came: "Today", "Yesterday", "Nov 28", "Nov 28, 2025". */
export function claimedWhen(iso: string | undefined, now: number): string {
  if (!iso) return strings.noDate
  const at = new Date(iso)
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  if (at.getTime() >= midnight) return strings.today
  if (at.getTime() >= new Date(midnight - 1).setHours(0, 0, 0, 0)) return strings.yesterday
  const year = at.getFullYear() === new Date(now).getFullYear() ? '' : `, ${at.getFullYear()}`
  return shortDate(iso) + year
}
