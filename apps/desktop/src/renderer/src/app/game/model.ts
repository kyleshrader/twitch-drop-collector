// What a game's page says about its campaigns and their drops. Pure, so it's tested apart from it.
import type { DropView } from '@tdc/ipc-contract'
import { dropMinutes } from '../current'
import { clockTime, hoursMinutes, progressText } from '../format'
import { timesKey, type CampaignTimes } from '../library/queue'
import type { PlatformCampaign } from '../platform'
import { strings } from './strings'

const t = strings
const MINUTE = 60_000

export interface Chip {
  text: string
  tone: 'on' | 'next' | 'done' | 'missed' | 'warn' | 'plain'
}

export interface DropLine {
  drop: DropView
  state: 'claimed' | 'current' | 'waiting'
  watched: number
  needed: number
  minutes: string
  status: string
  tone: 'done' | 'now' | 'plain'
}

export const claimedCount = (c: PlatformCampaign): number => c.drops.filter((d) => d.claimed).length

const allClaimed = (c: PlatformCampaign): boolean =>
  c.drops.length > 0 && claimedCount(c) === c.drops.length

export function chipOf(
  c: PlatformCampaign,
  times: CampaignTimes | undefined,
  now: number
): Chip | undefined {
  if (times?.state === 'collecting') return { text: t.collecting, tone: 'on' }
  if (times?.state === 'paused') return { text: t.paused, tone: 'plain' }
  if (times?.warning) return { text: t.wontFinish, tone: 'warn' }
  if (times) return { text: t.upNext(clockTime(now + times.start * MINUTE, now)), tone: 'next' }
  if (allClaimed(c)) return { text: t.completed, tone: 'done' }
  if (!c.linked && !c.badgesEmotes) return { text: t.notLinked, tone: 'plain' }
  if (c.state === 'upcoming') {
    return { text: t.starts(clockTime(Date.parse(c.startsAt), now)), tone: 'plain' }
  }
  return undefined
}

export function dropLines(
  c: PlatformCampaign,
  times: CampaignTimes | undefined,
  now: number
): DropLine[] {
  return [...c.drops]
    .sort((a, b) => a.requiredMinutes - b.requiredMinutes)
    .map((drop) => {
      const own = dropMinutes(c, drop)
      const watched = drop.claimed ? own.needed : own.watched
      const current = times?.current === drop.id
      const due = times?.due.get(drop.id)
      const status = drop.claimed
        ? t.claimed
        : current
          ? t.left(hoursMinutes(own.needed - watched))
          : due !== undefined && times?.state !== 'paused'
            ? t.due(clockTime(now + due * MINUTE, now))
            : ''
      return {
        drop,
        state: drop.claimed
          ? 'claimed'
          : current && times?.state === 'collecting'
            ? 'current'
            : 'waiting',
        watched,
        needed: own.needed,
        minutes: progressText(watched, own.needed),
        status,
        tone: drop.claimed ? 'done' : current ? 'now' : 'plain'
      }
    })
}

/** Campaigns running or coming up, the one being collected first, then in queue order. */
export function liveCampaigns(
  campaigns: readonly PlatformCampaign[],
  times: ReadonlyMap<string, CampaignTimes>,
  now: number
): PlatformCampaign[] {
  const startOf = (c: PlatformCampaign): number => {
    const own = times.get(timesKey(c.platform, c.id))
    if (own) return own.state === 'queued' ? own.start : -1
    return Infinity
  }
  return campaigns
    .filter((c) => c.state !== 'expired' && !c.archived && Date.parse(c.endsAt) > now)
    .sort(
      (a, b) =>
        startOf(a) - startOf(b) ||
        Number(a.state === 'upcoming') - Number(b.state === 'upcoming') ||
        a.endsAt.localeCompare(b.endsAt)
    )
}

/** Ended or no longer listed campaigns, newest first: the listed ones and the kept copies. */
export function earlierCampaigns(
  campaigns: readonly PlatformCampaign[],
  kept: readonly PlatformCampaign[],
  live: readonly PlatformCampaign[]
): PlatformCampaign[] {
  const seen = new Set(live.map((c) => timesKey(c.platform, c.id)))
  return [...campaigns, ...kept]
    .filter((c) => {
      const key = timesKey(c.platform, c.id)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt))
}
