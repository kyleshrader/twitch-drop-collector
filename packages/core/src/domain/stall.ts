// Not every publisher counts watching for an account that isn't linked. An unlinked campaign
// watched this long with no increase in the platform's own minutes is given up on. So is one that
// has no minutes at all when Kick hasn't said whether it's linked: it only says once there are
// some. Pure.
import { isUnlinked } from './rules'
import type { Campaign } from './types'

export const UNLINKED_STALL_MS = 15 * 60_000

/** The minutes the platform has reported; the app's own estimates don't count. */
export const reportedMinutes = (c: Campaign): number =>
  c.drops.reduce((n, d) => n + d.realMinutes, 0)

export interface StallGuard {
  /** Counts `ms` of watching `c`. True once it has had the limit with no progress. */
  watched(c: Campaign, ms: number): boolean
  /** Starts over for this campaign. */
  forget(campaignId: string): void
}

export function createStallGuard(limitMs = UNLINKED_STALL_MS): StallGuard {
  const seen = new Map<string, { reported: number; watchedMs: number }>()
  return {
    watched(c, ms) {
      const reported = reportedMinutes(c)
      if (!isUnlinked(c) && !(c.linkUnknown && reported === 0)) {
        seen.delete(c.id)
        return false
      }
      const entry = seen.get(c.id)
      if (!entry || reported > entry.reported) {
        seen.set(c.id, { reported, watchedMs: entry ? 0 : ms })
        return false
      }
      entry.watchedMs += ms
      return entry.watchedMs >= limitMs
    },
    forget(campaignId) {
      seen.delete(campaignId)
    }
  }
}
