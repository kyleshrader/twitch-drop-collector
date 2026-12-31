// "Move above …" choices whose campaigns are over are forgotten, so they don't pile up.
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
  }
): void {
  const { settings, storage, now, logger } = deps
  const { moves } = settings.get()[section]
  if (moves.length === 0 || campaigns.length === 0) return
  const warn = (error: unknown): void => logger.warn('Tidying the queue’s moves failed', { error })
  try {
    // When campaigns no longer listed were to end, as last recorded.
    const ends = new Map(
      storage.seen.all().flatMap((s) => (s.standing ? [[s.id, s.standing.endsAt] as const] : []))
    )
    const kept = pruneMoves(moves, campaigns, now, ends)
    if (kept.length === moves.length) return
    void settings.update({ [section]: { moves: kept } }).catch(warn)
  } catch (error) {
    warn(error)
  }
}
