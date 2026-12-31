// Both platforms' histories as one timeline.
import { gameKey, type HistoryEntryView } from '@tdc/ipc-contract'
import { PLATFORMS, type Platform } from '../platform'

/** An entry, and the platforms it happened on (both, for a change that covers the two). */
export type HistoryRow = HistoryEntryView & { platforms: readonly Platform[] }

/** How far apart the two platforms may record one change. */
const SAME_CHANGE_MS = 60_000

/** Both platforms' entries, newest first; a list change or app event on both shows once. */
export function mergeHistory(
  entries: Partial<Record<Platform, readonly HistoryEntryView[]>>
): HistoryRow[] {
  const rows = PLATFORMS.flatMap((p) =>
    (entries[p] ?? []).map((e): HistoryRow => ({ ...e, platforms: [p] }))
  ).sort((a, b) => b.at.localeCompare(a.at))
  const changes = new Map<string, { at: number; index: number }>()
  const merged: HistoryRow[] = []
  for (const row of rows) {
    const change = changeOf(row)
    if (change) {
      const at = Date.parse(row.at)
      const last = changes.get(change)
      const other = last && merged[last.index]
      if (
        last &&
        other &&
        last.at - at <= SAME_CHANGE_MS &&
        !other.platforms.includes(row.platforms[0]!)
      ) {
        merged[last.index] = { ...other, platforms: PLATFORMS }
        changes.delete(change)
        continue
      }
      changes.set(change, { at, index: merged.length })
    }
    merged.push(row)
  }
  return merged
}

/** What a change that can cover both platforms was; other entries belong to one. */
function changeOf(e: HistoryEntryView): string | undefined {
  if (e.kind === 'list') return `list:${gameKey(e.game)}:${e.list}`
  if (e.kind === 'app') return `app:${e.event}:${e.version ?? ''}`
  return undefined
}
