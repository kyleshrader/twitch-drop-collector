// What the mini player shows for each platform. Pure, so it's tested apart from the window.
import type { CampaignView, DropView } from '@tdc/ipc-contract'
import { currentOf, dropMinutes, quietMessage, type Current, type DropMinutes } from '../current'
import { clockTime } from '../format'
import { PLATFORM_INFO, type Platform } from '../platform'
import type { PlatformState } from '../sources'
import { strings } from '../strings'

export interface MiniLane {
  state: PlatformState
  platform: Platform
  paused: boolean
  /** It has an engine to pause. */
  canPause: boolean
  /** Set with a drop to show. */
  now:
    | {
        campaign: CampaignView
        drop: DropView
        minutes: DropMinutes
        channel: Current['channel']
        /** The engine can't watch: its message instead of the channel. */
        trouble: boolean
      }
    | undefined
  /** In place of the drop. */
  message: string
}

/**
 * A lane for each signed-in platform, and for one whose session ran out. Undefined until both
 * sessions have been looked at.
 */
export function miniLanes(
  sources: readonly PlatformState[],
  saved: Readonly<Record<Platform, boolean>>
): MiniLane[] | undefined {
  if (sources.some((s) => s.auth === undefined)) return undefined
  return sources.flatMap((state): MiniLane[] => {
    const { platform, auth, miner, signedIn } = state
    const paused = miner?.userPaused ?? saved[platform]
    const lane = { state, platform, paused, canPause: false, now: undefined }
    if (auth!.status === 'restoring') return [{ ...lane, message: strings.now.loading }]
    if (!signedIn) {
      return auth!.status === 'signedOut' && auth!.message
        ? [{ ...lane, message: auth!.message }]
        : []
    }
    if (!miner) return [{ ...lane, message: strings.now.loading }]
    const { campaign, drop, channel } = currentOf(miner, paused)
    const canPause = miner.status !== 'stopped'
    if (!campaign || !drop) {
      const message = quietMessage(miner, paused, PLATFORM_INFO[platform].name)
      return [{ ...lane, canPause, message }]
    }
    const trouble = !paused && (miner.status === 'error' || miner.status === 'paused')
    const minutes = dropMinutes(campaign, drop)
    return [{ ...lane, canPause, message: '', now: { campaign, drop, minutes, channel, trouble } }]
  })
}

const DAY_MINUTES = 1440

/** When a campaign starts: the time alone within a day, then with its weekday. */
export function startClock(startsIn: number, now: number): string {
  const at = now + startsIn * 60_000
  return clockTime(at, startsIn < DAY_MINUTES ? at : now)
}
export const isFarOff = (startsIn: number): boolean => startsIn >= DAY_MINUTES
