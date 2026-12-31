// What a platform's half of the bottom bar, and its lane or row in the mini player, shows. Pure,
// so it's tested apart from both. The states are the Drops page's (drops/LaneModel.ts).
import type { CampaignView, DropView } from '@tdc/ipc-contract'
import { barStrings } from '../bar-strings'
import type { Current, DropMinutes } from '../current'
import { laneState, type Halt } from '../drops/LaneModel'
import { sidesOf, upcomingOf } from '../drops/model'
import { whenShort } from '../drops/text'
import { clockTime } from '../format'
import { isNeverLinked, linkOf, owed } from '../linking'
import type { Lists } from '../lists'
import { PLATFORM_INFO, type Platform } from '../platform'
import type { PlatformState } from '../sources'

export interface Owed {
  /** Finished drops waiting for a link. */
  count: number
  tip: string
}

export type Half = {
  state: PlatformState
  platform: Platform
  owed: Owed | undefined
} & (
  | { kind: 'wait'; loading: boolean }
  | {
      kind: 'lane'
      campaign: CampaignView
      drop: DropView
      minutes: DropMinutes
      /** Watched now, or last watched while it isn't. */
      channel: Current['channel']
      halt: Halt | undefined
      unlinked: boolean
    }
  | {
      kind: 'idle'
      why: 'nolive' | 'empty' | 'expired' | 'problem' | 'offline'
      paused: boolean
      /** With `empty`: the next campaign and when it starts. */
      next: string | undefined
    }
)

function owedOf(state: PlatformState, lists: Lists, now: number): Owed | undefined {
  const waiting = owed(state.miner, now).filter(
    (o) => !isNeverLinked(lists, o.campaign.game, state.platform)
  )
  const [first] = waiting
  if (!first) return undefined
  const count = waiting.reduce((n, o) => n + o.drops.length, 0)
  const when = clockTime(Date.parse(first.claimUntil), now)
  return { count, tip: barStrings.bar.owedTip(first.campaign.game, when, first.drops.length) }
}

/** A platform's half; none for one that isn't shown. */
export function halfOf(
  state: PlatformState,
  savedPaused: boolean,
  lists: Lists,
  now: number
): Half | undefined {
  const lane = laneState(state, savedPaused)
  if (!lane) return undefined
  const { platform, miner } = state
  const base = { state, platform, owed: owedOf(state, lists, now) }
  if (lane.kind === 'wait') return { ...base, kind: 'wait', loading: lane.loading }
  if (lane.kind === 'idle') {
    const why = lane.why === 'alone' ? 'nolive' : lane.why
    const upcoming =
      why === 'empty'
        ? upcomingOf(sidesOf([state], { twitch: savedPaused, kick: savedPaused }), lists)[0]
        : undefined
    const next =
      upcoming && `${upcoming.campaign.game}, ${whenShort(upcoming.campaign.startsAt, now)}`
    return { ...base, kind: 'idle', why, paused: lane.paused, next }
  }
  const { campaign, current, ahead, channel } = lane.lane
  const shown = ahead.find((d) => d.drop.id === current) ?? ahead[0]
  if (!campaign || !shown) {
    return {
      ...base,
      kind: 'idle',
      why: 'empty',
      paused: miner?.userPaused ?? savedPaused,
      next: undefined
    }
  }
  const { drop, watched, needed } = shown
  return {
    ...base,
    kind: 'lane',
    campaign,
    drop,
    minutes: { watched, needed, left: needed - watched },
    channel,
    halt: lane.halt,
    unlinked: linkOf([state], lists, campaign.game, platform).state === 'not-linked'
  }
}

/** Both halves. Undefined until both sessions have been looked at. */
export function halvesOf(
  sources: readonly PlatformState[],
  saved: Readonly<Record<Platform, boolean>>,
  lists: Lists,
  now: number
): Half[] | undefined {
  if (sources.some((s) => s.auth === undefined)) return undefined
  return sources.flatMap((s) => halfOf(s, saved[s.platform], lists, now) ?? [])
}

/** The word in place of the time left, when there is one. */
export const haltWord = (halt: Halt): string =>
  ({
    paused: barStrings.bar.paused,
    offline: barStrings.bar.offline,
    expired: barStrings.bar.stopped,
    problem: barStrings.bar.retrying
  })[halt]

/** A platform's name in the states' words. */
export const nameOf = (platform: Platform): string => PLATFORM_INFO[platform].name

const DAY_MINUTES = 1440

/** When a campaign starts: the time alone within a day, then with its weekday. */
export function startClock(startsIn: number, now: number): string {
  const at = now + startsIn * 60_000
  return clockTime(at, startsIn < DAY_MINUTES ? at : now)
}
export const isFarOff = (startsIn: number): boolean => startsIn >= DAY_MINUTES
