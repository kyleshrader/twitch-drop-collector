// What a game's page says about its campaigns and their drops. Pure, so it's tested apart from it.
import type { DropView, QueueEntryView } from '@tdc/ipc-contract'
import { dropMinutes } from '../current'
import { clockTime, hoursMinutes, progressText } from '../format'
import { timesKey, type CampaignTimes } from '../library/queue'
import type { PlatformCampaign } from '../platform'
import { strings } from './strings'

const t = strings
const MINUTE = 60_000

/** What a running campaign's row says (the design's App-Campaign). */
export type RowState =
  | 'on'
  | 'paused'
  | 'expired'
  | 'next'
  | 'late'
  | 'nolive'
  | 'soon'
  | 'stuck'
  | 'owed'
  | 'skip'
  | 'excl'
  | 'poff'
  | 'unl'
  | 'nots'
  | 'badges'
  | 'cant'
  | 'never'
  | 'done'

const LEFT_OUT: ReadonlySet<RowState> = new Set([
  'stuck',
  'skip',
  'excl',
  'poff',
  'unl',
  'nots',
  'badges',
  'cant',
  'never',
  'nolive'
])
/** A campaign that isn't being collected, or has no channel, shows no times. */
export const leftOut = (state: RowState): boolean => LEFT_OUT.has(state)

export type RowFix =
  'link' | 'linkOwed' | 'includeAgain' | 'include' | 'turnOn' | 'settings' | 'askAgain'

export interface Row {
  state: RowState
  chip: { text: string; tone: 'on' | 'next' | 'warn' | 'plain' }
  why: string
  fix: RowFix | undefined
  collectNow: boolean
  /** The channel button: 'change' for what's collected, 'watch' to pick one. */
  channels: 'change' | 'watch' | undefined
  /** Shows the dashed Not linked tag. */
  unlinked: boolean
}

export interface RowInput {
  campaign: PlatformCampaign
  times: CampaignTimes | undefined
  /** The platform's session ran out. */
  expired: boolean
  /** The queue's reason for leaving it out. */
  notMined: QueueEntryView['notMined'] | undefined
  now: number
  /** The channel being watched, for the collected campaign. */
  channel: string | undefined
  game: string
  platformName: string
  excluded: boolean
  notSet: boolean
  platformOff: boolean
  skipped: boolean
  never: boolean
  /** Finished drops wait for the link, until then. */
  owedUntil: string | undefined
  /** In a priority group: only those are warned about not finishing. */
  inGroup: boolean
  enableUnlinked: boolean
  enableBadges: boolean
  priorityOnly: boolean
}

const no = (why: string, state: RowState, fix: RowFix): Omit<Row, 'unlinked'> => ({
  state,
  chip: { text: t.state.notCollected, tone: 'plain' },
  why,
  fix,
  collectNow: false,
  channels: undefined
})

const plain = (
  state: RowState,
  text: string,
  why: string,
  more: Partial<Row> = {}
): Omit<Row, 'unlinked'> => ({
  state,
  chip: { text, tone: 'plain' },
  why,
  fix: undefined,
  collectNow: false,
  channels: undefined,
  ...more
})

export const claimedCount = (c: PlatformCampaign): number => c.drops.filter((d) => d.claimed).length

function stateOf(i: RowInput): Omit<Row, 'unlinked'> {
  const { campaign: c, times, now, notMined } = i
  const needsLink = !c.linked && !c.badgesEmotes
  // The switches and lists come first: they apply at once, before main has built a new queue.
  if (i.excluded) return no(t.why.excluded(i.game), 'excl', 'include')
  if (i.platformOff) return no(t.why.platformOff(i.platformName, i.game), 'poff', 'turnOn')
  if (times?.state === 'collecting' && !i.expired) {
    return {
      state: 'on',
      chip: { text: t.state.collecting, tone: 'on' },
      why: i.channel ? t.why.watching(i.channel) : '',
      fix: undefined,
      collectNow: false,
      channels: 'change'
    }
  }
  if (i.owedUntil) {
    return {
      state: 'owed',
      chip: { text: t.state.linkToClaim, tone: 'warn' },
      why: t.why.linkBy(clockTime(Date.parse(i.owedUntil), now)),
      fix: 'linkOwed',
      collectNow: false,
      channels: undefined
    }
  }
  if (c.drops.length > 0 && claimedCount(c) === c.drops.length) {
    return plain('done', t.completed, '')
  }
  if (i.never && needsLink) return no(t.why.never, 'never', 'askAgain')
  if (i.skipped) return no(t.why.skipped, 'skip', 'includeAgain')
  if (i.expired) {
    return {
      ...plain('expired', t.state.expired, ''),
      chip: { text: t.state.expired, tone: 'warn' }
    }
  }
  if (c.state === 'upcoming') {
    return plain('soon', t.state.upcoming, t.why.starts(clockTime(Date.parse(c.startsAt), now)))
  }
  if (notMined === 'noProgress' && needsLink) {
    return plain('stuck', t.state.cantStart, t.why.stuck, { fix: 'link' })
  }
  if (needsLink && (!i.enableUnlinked || notMined === 'notLinked'))
    return no(t.why.unlinkedOff, 'unl', 'settings')
  if (c.badgesEmotes && (!i.enableBadges || notMined === 'badgesOff'))
    return no(t.why.badgesOff, 'badges', 'settings')
  if (i.notSet && (i.priorityOnly || notMined === 'priorityOnly'))
    return no(t.why.notSetOff, 'nots', 'settings')
  if (notMined === 'cantFinish') return no(t.why.cantFinish, 'cant', 'settings')
  if (times?.state === 'paused') {
    return plain('paused', t.state.paused, '')
  }
  if (times) {
    const starts = now + times.start * MINUTE
    if (times.warning && i.inGroup) {
      const after = (Date.parse(c.endsAt) - starts) / MINUTE
      return {
        state: 'late',
        chip: { text: t.state.wontFinish, tone: 'warn' },
        why: Math.round(after) > 0 ? t.why.endsAfter(hoursMinutes(after)) : t.why.endsBefore,
        fix: undefined,
        collectNow: true,
        channels: 'watch'
      }
    }
    return {
      state: 'next',
      chip: { text: t.state.upNext, tone: 'next' },
      why: t.why.starts(clockTime(starts, now)),
      fix: undefined,
      collectNow: true,
      channels: 'watch'
    }
  }
  return plain('nolive', t.state.waiting, t.why.noChannel, { channels: 'watch' })
}

export function rowOf(input: RowInput): Row {
  const row = stateOf(input)
  const c = input.campaign
  return {
    ...row,
    unlinked: !c.linked && !c.badgesEmotes && !['stuck', 'owed', 'never', 'unl'].includes(row.state)
  }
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
  return (
    campaigns
      // A finished one that waits for the link stays until the last moment to claim it.
      .filter(
        (c) =>
          !c.archived &&
          (c.state !== 'expired' && Date.parse(c.endsAt) > now
            ? true
            : !c.linked &&
              c.claimUntil !== undefined &&
              Date.parse(c.claimUntil) > now &&
              c.drops.some((d) => d.awaitsConnection && !d.claimed))
      )
      .sort(
        (a, b) =>
          startOf(a) - startOf(b) ||
          Number(a.state === 'upcoming') - Number(b.state === 'upcoming') ||
          a.endsAt.localeCompare(b.endsAt)
      )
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
