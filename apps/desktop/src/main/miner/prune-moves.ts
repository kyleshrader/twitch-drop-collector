// Queue choices whose campaigns are over are forgotten, so they don't pile up: moves, Collect now,
// and the campaign it stopped.
import type { SettingsService } from '@tdc/config'
import { pruneMoves, type Campaign } from '@tdc/core'
import type { Logger } from '@tdc/kernel'
import type { Storage } from '@tdc/storage'

/** Call only with a list of campaigns that has loaded. */
export function pruneQueueMoves(
  section: 'queue' | 'kickQueue',
  campaigns: readonly Campaign[],
  deps: {
    settings: Pick<SettingsService, 'get' | 'update'>
    storage: Pick<Storage, 'seen'>
    now: Date
    logger: Logger
    /** The queue's positions from before this list, for moves whose target has gone. */
    positions?: readonly string[]
  }
): void {
  const { settings, storage, now, logger, positions } = deps
  const { moves, focus, interrupted, skipped } = settings.get()[section]
  if (campaigns.length === 0 || (moves.length === 0 && !focus && !interrupted)) return
  const warn = (error: unknown): void => logger.warn('Tidying the queue’s moves failed', { error })
  try {
    // When campaigns no longer listed were to end, as last recorded.
    const ends = new Map(
      storage.seen.all().flatMap((s) => (s.standing ? [[s.id, s.standing.endsAt] as const] : []))
    )
    const kept = pruneMoves(moves, campaigns, now, ends, {
      skipped,
      ...(positions ? { positions } : {})
    })
    const listed = new Map(campaigns.map((c) => [c.id, c]))
    const over = (id: string): boolean => {
      const c = listed.get(id)
      if (!c) return (ends.get(id)?.getTime() ?? Infinity) <= now.getTime()
      return c.endsAt <= now || (c.drops.length > 0 && c.drops.every((d) => d.claimed))
    }
    const gone = (id: string): boolean => id !== '' && (over(id) || skipped.includes(id))
    const patch = {
      ...(JSON.stringify(kept) === JSON.stringify(moves) ? {} : { moves: kept }),
      ...(gone(focus) ? { focus: '' } : {}),
      ...(gone(interrupted) ? { interrupted: '' } : {})
    }
    if (Object.keys(patch).length === 0) return
    void settings.update({ [section]: patch }).catch(warn)
  } catch (error) {
    warn(error)
  }
}
