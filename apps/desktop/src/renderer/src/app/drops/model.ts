// What the Drops page shows, from both platforms' engine views. Pure, so it's tested apart from
// the page. "Minutes" are from now unless said; times come from the engine's queue.
import {
  gameKey,
  type CampaignView,
  type DropView,
  type MinerView,
  type QueueEntryView,
  type SettingsView
} from '@tdc/ipc-contract'
import { currentOf, dropMinutes, type Current } from '../current'
import { minutesUntil } from '../format'
import { EXCLUDED, isCollectedOn, placeOf, type Lists } from '../lists'
import type { Platform } from '../platform'
import type { PlatformState } from '../sources'

export interface Side {
  platform: Platform
  miner: MinerView
  paused: boolean
  /** The session ran out: the rows stay, without times. */
  expired?: boolean
}

/** The platforms shown, each with whether it's paused (the engine's word, else the saved). */
export const sidesOf = (
  sources: readonly (PlatformState | undefined)[],
  saved: Readonly<Record<Platform, boolean>>
): Side[] =>
  sources.flatMap((s): Side[] => {
    // An expired session keeps its place and rows (sources.ts).
    if (!s?.miner || !(s.present ?? s.signedIn)) return []
    const { platform, miner, expired } = s
    return [{ platform, miner, expired, paused: miner.userPaused ?? saved[platform] }]
  })

export type Stopped = 'paused' | 'offline' | 'expired' | 'problem' | 'loading' | 'nolive'

/** Why a platform isn't collecting now, when its times aren't known or it's paused. */
export function stoppedOf({ miner, paused, expired }: Side): Stopped | undefined {
  if (expired) return 'expired'
  if (paused) return 'paused'
  // The engine's "paused" without the user's is offline or asleep.
  if (miner.status === 'paused') return 'offline'
  if (miner.status === 'loading' && miner.campaigns.length === 0) return 'loading'
  if (miner.problem) return 'problem'
  const queued = miner.queue?.pieces.some((p) => p.entries.some((e) => e.mined))
  return miner.status === 'idle' && !miner.active && queued ? 'nolive' : undefined
}

/** How Up next is grouped, when the platforms shown agree. */
export function layoutOf(
  settings: SettingsView,
  platforms: readonly Platform[]
): 'games' | 'campaigns' | undefined {
  return (['games', 'campaigns'] as const).find((layout) =>
    platforms.every((p) => settings[p === 'kick' ? 'kickQueue' : 'queue'].layout === layout)
  )
}

export interface LaneDrop {
  drop: DropView
  /** Minutes of this drop alone. */
  watched: number
  needed: number
  /** Minutes until it's due; 0 once claimed or finished. */
  due: number
}

export interface Block {
  campaign: CampaignView
  start: number
  end: number
  warning: boolean
  drops: LaneDrop[]
  /** Unclaimed drops still to be watched for. */
  open: number
}

export interface Lane extends Side {
  campaign: CampaignView | undefined
  channel: Current['channel']
  /** The drop being worked on. */
  current: string | undefined
  claimed: LaneDrop[]
  ahead: LaneDrop[]
  blocks: Block[]
}

const entriesOf = (miner: MinerView): QueueEntryView[] =>
  (miner.queue?.pieces ?? []).flatMap((p) => p.entries)

const byId = (miner: MinerView): Map<string, CampaignView> =>
  new Map(miner.campaigns.map((c) => [c.id, c]))

const inOrder = (campaign: CampaignView): DropView[] =>
  [...campaign.drops].sort((a, b) => a.requiredMinutes - b.requiredMinutes)

/**
 * A campaign's drops with when each is due: the campaign's start plus the watching left to reach
 * it. `end - need` is below the start when watching an earlier campaign already counts for this
 * one.
 */
export function dropsOf(campaign: CampaignView, start: number, end: number): LaneDrop[] {
  const left = (d: DropView): number => (d.claimed ? 0 : Math.max(0, d.requiredMinutes - d.minutes))
  const need = Math.max(0, ...campaign.drops.map(left))
  return inOrder(campaign).map((drop) => {
    const { watched, needed } = dropMinutes(campaign, drop)
    const due = drop.claimed ? 0 : Math.max(start, end - (need - left(drop)))
    return { drop, watched: drop.claimed ? needed : watched, needed, due }
  })
}

export function laneOf(side: Side): Lane {
  const { miner, paused } = side
  const now = currentOf(miner, paused)
  const entries = entriesOf(miner)
  const campaigns = byId(miner)
  const campaign =
    now.campaign ??
    (paused ? campaigns.get(entries.find((e) => e.mined)?.campaignId ?? '') : undefined)
  if (!campaign) {
    return {
      ...side,
      campaign: undefined,
      channel: now.channel,
      current: undefined,
      claimed: [],
      ahead: [],
      blocks: []
    }
  }
  const own = entries.find((e) => e.campaignId === campaign.id)
  const need =
    (paused ? own?.needMinutes : miner.queue?.currentNeedMinutes) ??
    Math.max(0, ...campaign.drops.map((d) => (d.claimed ? 0 : d.requiredMinutes - d.minutes)))
  const drops = dropsOf(campaign, 0, need)
  const ahead = drops.filter((d) => !d.drop.claimed)
  const active = miner.active?.campaignId === campaign.id ? miner.active.drop?.id : undefined
  const current = ahead.find((d) => d.drop.id === (now.drop?.id ?? active)) ?? ahead[0]

  const blocks: Block[] = []
  // Paused, the engine has this campaign in the queue with the rest: they follow it here.
  let clock = need
  for (const entry of entries) {
    const next = campaigns.get(entry.campaignId)
    if (!next || next.id === campaign.id || !entry.mined) continue
    if (entry.startsInMinutes === undefined) continue
    const length = (entry.finishesInMinutes ?? entry.startsInMinutes) - entry.startsInMinutes
    const start = paused ? clock : entry.startsInMinutes
    clock += length
    // Finished along the way by an earlier campaign's watching: it takes no time of its own.
    if (length <= 0) continue
    const inside = dropsOf(next, start, start + length)
    blocks.push({
      campaign: next,
      start,
      end: start + length,
      warning: entry.warning !== undefined,
      drops: inside,
      open: inside.filter((d) => !d.drop.claimed).length
    })
  }
  return {
    ...side,
    campaign,
    channel: now.channel,
    current: current?.drop.id,
    claimed: drops.filter((d) => d.drop.claimed),
    ahead,
    blocks
  }
}

export interface Row {
  key: string
  platform: Platform
  campaign: CampaignView
  entry: QueueEntryView
  /** When it starts. */
  start: number
  paused: boolean
  drops: LaneDrop[]
}

/** Up next: every queued campaign that will start, both platforms by start time. */
export function rowsOf(sides: readonly Side[]): Row[] {
  return sides
    .flatMap((side) => {
      const campaigns = byId(side.miner)
      const stopped = stoppedOf(side)
      // Stopped, its campaign stays in the lane: it isn't listed twice.
      const lane = stopped && stopped !== 'nolive' ? laneOf(side).campaign?.id : undefined
      return entriesOf(side.miner).flatMap((entry): Row[] => {
        const campaign = campaigns.get(entry.campaignId)
        const start = entry.startsInMinutes ?? (stopped ? 0 : undefined)
        if (!campaign || !entry.mined || start === undefined || campaign.id === lane) return []
        return [
          {
            key: `${side.platform}:${campaign.id}`,
            platform: side.platform,
            campaign,
            entry,
            start,
            paused: side.paused,
            drops: dropsOf(campaign, start, entry.finishesInMinutes ?? start + entry.needMinutes)
          }
        ]
      })
    })
    .sort((a, b) => a.start - b.start)
}

/** Grouped by game: a game's campaigns together, games by when their first one starts. */
export function groupByGame(rows: readonly Row[]): Row[] {
  const games = new Map<string, Row[]>()
  for (const row of rows) {
    const key = gameKey(row.campaign.game)
    games.set(key, [...(games.get(key) ?? []), row])
  }
  return [...games.values()].flat()
}

export const gamesIn = (rows: readonly Row[]): number =>
  new Set(rows.map((r) => gameKey(r.campaign.game))).size

export interface Listed {
  platform: Platform
  campaign: CampaignView
}

const excluded = (lists: Lists, game: string, platform: Platform): boolean =>
  placeOf(lists, game) === EXCLUDED || !isCollectedOn(lists, game, platform)

const listed = (
  sides: readonly Side[],
  keep: (campaign: CampaignView, platform: Platform) => boolean
): Listed[] =>
  sides.flatMap(({ platform, miner }) =>
    miner.campaigns.filter((c) => keep(c, platform)).map((campaign) => ({ platform, campaign }))
  )

export const upcomingOf = (sides: readonly Side[], lists: Lists): Listed[] =>
  listed(sides, (c, p) => c.state === 'upcoming' && !excluded(lists, c.game, p)).sort((a, b) =>
    a.campaign.startsAt.localeCompare(b.campaign.startsAt)
  )

export interface Done extends Listed {
  key: string
  drop: DropView
}

/** Claimed drops, newest first; ones without a claim time last. */
export const completedOf = (sides: readonly Side[]): Done[] =>
  sides
    .flatMap(({ platform, miner }) =>
      miner.campaigns.flatMap((campaign) =>
        campaign.drops
          .filter((d) => d.claimed)
          .map((drop) => ({ key: `${campaign.id}:${drop.id}`, platform, campaign, drop }))
      )
    )
    .sort((a, b) => (b.drop.claimedAt ?? '').localeCompare(a.drop.claimedAt ?? ''))

export const endsIn = (campaign: CampaignView, now: number): number =>
  minutesUntil(campaign.endsAt, now)

export const RANGES = [0, 1, 2] as const
export type Range = (typeof RANGES)[number]

/** The hours the first range shows: as many as fit, from 3 to 9. */
export const shortHours = (track: number): number =>
  Math.max(3, Math.min(9, Math.round((track / 103) * 2) / 2))

export const spanOf = (range: Range, track: number): number =>
  [shortHours(track) * 60, 25 * 60, 7 * 1440][range]!

/** The time axis's marks, as timestamps. */
export function ticksOf(range: Range, now: number, span: number, track: number): number[] {
  const at = new Date(now)
  at.setMinutes(0, 0, 0)
  if (range === 1) at.setHours(at.getHours() - (at.getHours() % 3))
  if (range === 2) at.setHours(0)
  const step = range === 1 ? 3 * (track < 560 ? 2 : 1) : 1
  // The first one stays clear of the time now; the last one of the edge.
  const from = range === 1 ? 90 : 0
  const to = span - (range === 0 ? 15 : range === 1 ? 60 : 0)
  const ticks: number[] = []
  for (let first = true; ; first = false) {
    if (range === 2) at.setDate(at.getDate() + 1)
    else at.setHours(at.getHours() + (range === 1 && first ? 3 : step))
    const minutes = (at.getTime() - now) / 60_000
    if (minutes >= to) return ticks
    if (minutes > from) ticks.push(at.getTime())
  }
}

/** When the row dropped at `at` would start, among its platform's other rows in order. */
export function slotStart(rows: readonly Row[], first: number, at: number): number {
  return rows.slice(0, at).reduce((start, r) => start + r.entry.needMinutes, first)
}

/** Watching still needed by a campaign on its own, whatever else counts toward it. */
export const ownNeed = (campaign: CampaignView): number =>
  Math.max(0, ...campaign.drops.map((d) => (d.claimed ? 0 : d.requiredMinutes - d.minutes)))

/** How many unclaimed drops can still finish with this many minutes of watching. */
export const dropsThatFit = (campaign: CampaignView, minutes: number): number =>
  campaign.drops.filter((d) => !d.claimed && d.requiredMinutes - d.minutes <= minutes).length

/** Why a campaign that runs isn't in Up next (the design's DATA.md, `leftOut`). */
export type LeftOut =
  | 'excluded'
  | 'skipped'
  | 'badges-off'
  | 'not-set-off'
  | 'unlinked-off'
  | 'cant-finish'
  | 'never-link'
  | 'platform-off'

const REASONS: Partial<Record<NonNullable<QueueEntryView['notMined']>, LeftOut>> = {
  notLinked: 'unlinked-off',
  cantFinish: 'cant-finish',
  badgesOff: 'badges-off',
  priorityOnly: 'not-set-off',
  skipped: 'skipped',
  neverLink: 'never-link',
  platformOff: 'platform-off'
}

const allEntries = (miner: MinerView): QueueEntryView[] => [
  ...entriesOf(miner),
  ...(miner.queue?.excluded ?? []).flatMap((p) => p.entries)
]

function reasonOf(
  lists: Lists,
  campaign: CampaignView,
  entry: QueueEntryView | undefined
): LeftOut | undefined {
  if (placeOf(lists, campaign.game) === EXCLUDED) return 'excluded'
  return entry?.notMined ? REASONS[entry.notMined] : undefined
}

export interface Left extends Listed {
  reason: LeftOut
}

/** Running campaigns left out by choice, for Show excluded. */
export function leftOutOf(sides: readonly Side[], lists: Lists): Left[] {
  return sides.flatMap(({ platform, miner }) => {
    const campaigns = byId(miner)
    const listedOnce = new Set<string>()
    return allEntries(miner).flatMap((entry): Left[] => {
      const campaign = campaigns.get(entry.campaignId)
      if (!campaign || campaign.state !== 'active' || listedOnce.has(campaign.id)) return []
      const reason = reasonOf(lists, campaign, entry)
      if (!reason) return []
      listedOnce.add(campaign.id)
      return [{ platform, campaign, reason }]
    })
  })
}

/** One game on one platform in Link to claim or Link accounts: one link covers its campaigns. */
export interface LinkEntry {
  key: string
  platform: Platform
  game: string
  /** The one named and shown: the soonest to matter. */
  campaign: CampaignView
  url: string | undefined
  /** Drops whose pictures show, and how many there are. */
  drops: DropView[]
  /** Minutes until it starts, when it's waiting in Up next. */
  start: number | undefined
  watched: number
  total: number
  miner: MinerView
}

export interface ClaimEntry extends LinkEntry {
  /** The last moment to link and claim, as a timestamp. */
  until: number
}

export interface LinkGroups {
  claims: ClaimEntry[]
  now: (LinkEntry & { live: boolean })[]
  stuck: LinkEntry[]
  next: LinkEntry[]
  unsure: LinkEntry[]
  skip: (LinkEntry & { reason: LeftOut })[]
  never: LinkEntry[]
}

const DAY_MS = 86_400_000

/** A day after the end, unless the site says otherwise. */
export const claimDeadline = (campaign: CampaignView): number =>
  campaign.claimUntil ? Date.parse(campaign.claimUntil) : Date.parse(campaign.endsAt) + DAY_MS

const needsLink = (c: CampaignView): boolean => !c.badgesEmotes && (!c.linked || !!c.linkUnknown)

/** Finished, and waiting for nothing but the link. */
export const isOwed = (campaign: CampaignView, drop: DropView): boolean =>
  !campaign.linked && !campaign.badgesEmotes && !drop.claimed && drop.awaitsConnection

const neverLinked = (lists: Lists, game: string, platform: Platform): boolean =>
  (lists.neverLink ?? []).some((n) => n.platform === platform && gameKey(n.game) === gameKey(game))

export function linkGroupsOf(sides: readonly Side[], lists: Lists, now: number): LinkGroups {
  const groups: LinkGroups = {
    claims: [],
    now: [],
    stuck: [],
    next: [],
    unsure: [],
    skip: [],
    never: []
  }
  for (const side of sides) {
    const { platform, miner } = side
    const entries = new Map<string, QueueEntryView>()
    for (const e of allEntries(miner)) {
      if (!entries.has(e.campaignId)) entries.set(e.campaignId, e)
    }
    const games = new Map<string, CampaignView[]>()
    for (const c of miner.campaigns) {
      if (!needsLink(c)) continue
      const key = gameKey(c.game)
      games.set(key, [...(games.get(key) ?? []), c])
    }
    const lastId = stoppedOf(side) ? miner.lastWatched?.campaignId : undefined
    for (const [gameId, all] of games) {
      const key = `${platform}:${gameId}`
      const entryOf = (c: CampaignView, shown: DropView[], start?: number): LinkEntry => ({
        key,
        platform,
        game: c.game,
        campaign: c,
        url: c.linkUrl,
        drops: shown,
        start,
        watched: Math.max(0, ...c.drops.map((d) => Math.min(d.minutes, d.requiredMinutes))),
        total: Math.max(0, ...c.drops.map((d) => d.requiredMinutes)),
        miner
      })
      const never = neverLinked(lists, all[0]!.game, platform)

      const owed = all
        .map((c) => ({ c, drops: inOrder(c).filter((d) => isOwed(c, d)) }))
        .filter((o) => o.drops.length > 0 && claimDeadline(o.c) > now)
        .sort((a, b) => claimDeadline(a.c) - claimDeadline(b.c))
      if (owed[0] && !never) {
        groups.claims.push({
          ...entryOf(
            owed[0].c,
            owed.flatMap((o) => o.drops)
          ),
          until: claimDeadline(owed[0].c)
        })
        continue
      }

      const running = all
        .filter((c) => c.state === 'active' && c.drops.some((d) => !d.claimed))
        .sort((a, b) => a.endsAt.localeCompare(b.endsAt))
      const first = running[0]
      if (!first) continue
      if (never) {
        groups.never.push(entryOf(first, inOrder(first)))
        continue
      }
      const unclaimed = (c: CampaignView): DropView[] => inOrder(c).filter((d) => !d.claimed)
      const pick = (test: (c: CampaignView) => boolean): CampaignView | undefined =>
        running.find(test)
      const active = pick((c) => c.id === miner.active?.campaignId && miner.status === 'watching')
      if (active) {
        groups.now.push({ ...entryOf(active, unclaimed(active)), live: true })
        continue
      }
      const mined = pick((c) => !!entries.get(c.id)?.mined || c.id === lastId)
      const part = pick(
        (c) => (!!entries.get(c.id)?.mined || c.id === lastId) && c.drops.some((d) => d.minutes > 0)
      )
      if (part) {
        groups.now.push({ ...entryOf(part, unclaimed(part)), live: false })
        continue
      }
      const stuck = pick((c) => entries.get(c.id)?.notMined === 'noProgress')
      if (stuck) {
        groups.stuck.push(entryOf(stuck, unclaimed(stuck)))
        continue
      }
      if (mined) {
        const start = entries.get(mined.id)?.startsInMinutes
        const list = mined.linkUnknown ? groups.unsure : groups.next
        list.push(entryOf(mined, unclaimed(mined), stoppedOf(side) ? undefined : start))
        continue
      }
      const reason = reasonOf(lists, first, entries.get(first.id))
      if (reason === 'never-link') groups.never.push(entryOf(first, unclaimed(first)))
      else if (reason) groups.skip.push({ ...entryOf(first, unclaimed(first)), reason })
    }
  }
  groups.claims.sort((a, b) => a.until - b.until)
  // What is being collected right now comes first.
  groups.now.sort((a, b) => Number(b.live) - Number(a.live))
  const soonest = (a: LinkEntry, b: LinkEntry): number =>
    (a.start ?? Infinity) - (b.start ?? Infinity)
  groups.next.sort(soonest)
  groups.unsure.sort(soonest)
  return groups
}

/** "6 to link": games per platform that need a link and will be, or are being, collected. */
export const toLinkCount = (g: LinkGroups): number =>
  g.now.length + g.stuck.length + g.next.length + g.unsure.length
