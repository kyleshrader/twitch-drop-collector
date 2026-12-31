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
}

/** The signed-in platforms, each with whether it's paused (the engine's word, else the saved). */
export const sidesOf = (
  sources: readonly (PlatformState | undefined)[],
  saved: Readonly<Record<Platform, boolean>>
): Side[] =>
  sources.flatMap((s): Side[] => {
    if (!s?.signedIn || !s.miner) return []
    const { platform, miner } = s
    return [{ platform, miner, paused: miner.userPaused ?? saved[platform] }]
  })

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
      const lane = side.paused ? laneOf(side).campaign?.id : undefined
      return entriesOf(side.miner).flatMap((entry): Row[] => {
        const campaign = campaigns.get(entry.campaignId)
        const start = entry.startsInMinutes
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

/** Campaigns of excluded games that are running (the engine's own list). */
export const excludedOf = (sides: readonly Side[]): Listed[] =>
  sides.flatMap(({ platform, miner }) => {
    const campaigns = byId(miner)
    return (miner.queue?.excluded ?? []).flatMap((piece) =>
      piece.entries.flatMap((entry) => {
        const campaign = campaigns.get(entry.campaignId)
        return campaign ? [{ platform, campaign }] : []
      })
    )
  })

export const upcomingOf = (sides: readonly Side[], lists: Lists): Listed[] =>
  listed(sides, (c, p) => c.state === 'upcoming' && !excluded(lists, c.game, p)).sort((a, b) =>
    a.campaign.startsAt.localeCompare(b.campaign.startsAt)
  )

/** Running campaigns that need the game account linked first. */
export const notLinkedOf = (sides: readonly Side[], lists: Lists): Listed[] =>
  listed(
    sides,
    (c, p) =>
      c.state === 'active' &&
      !c.linked &&
      !c.badgesEmotes &&
      c.drops.some((d) => !d.claimed) &&
      !excluded(lists, c.game, p)
  ).sort((a, b) => a.campaign.endsAt.localeCompare(b.campaign.endsAt))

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
