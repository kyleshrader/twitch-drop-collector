// What the Library and its sidebar show about each game, and the headings they go under. Pure, so
// it's tested apart from the pages.
import { gameKey } from '@tdc/ipc-contract'
import { minutesUntil } from '../format'
import { EXCLUDED, NOT_SET, placeOf, type Lists, type Place } from '../lists'
import { PLATFORMS, type Platform, type PlatformCampaign, type PlatformChoice } from '../platform'
import type { LibraryGame, SeenByGame } from './library'

export type Grouping = 'priority' | 'ending' | 'linked' | 'az' | 'seen' | 'claimed'
export const GROUPINGS: readonly Grouping[] = [
  'priority',
  'ending',
  'linked',
  'seen',
  'claimed',
  'az'
]

export interface Badge {
  platform: Platform
  /** Campaigns the game has had there. */
  seen: number
  running: number
}

export interface GameRow {
  game: LibraryGame
  key: string
  name: string
  place: Place
  /** Its group's number in order; Not set and Excluded come after the groups. */
  order: number
  badges: Badge[]
  /** The running campaign that ends first, and in how many minutes. */
  soonest: PlatformCampaign | undefined
  endsIn: number | undefined
  /** A campaign that is running or coming up needs the game account linked. */
  notLinked: boolean
  /** When a campaign for it was last running, and when a drop of it was last claimed. */
  seenAt: number | undefined
  claimedAt: number | undefined
  /** Drops received from it, and minutes watched of it. */
  received: number
  watched: number
}

export interface RowSources {
  lists: Lists
  seenByGame: SeenByGame
  /** By gameKey. */
  received: ReadonlyMap<string, number>
  watched: ReadonlyMap<string, number>
  now: number
}

/** A campaign that can't be earned until the game account is linked. */
export const needsLink = (c: PlatformCampaign): boolean =>
  c.state !== 'expired' && !c.archived && !c.linked && !c.badgesEmotes

export const isRunning = (c: PlatformCampaign, now: number): boolean =>
  c.state === 'active' && !c.archived && Date.parse(c.endsAt) > now

/** The last moment one of these campaigns was running: now, while one still is. */
export function lastRunning(
  campaigns: readonly PlatformCampaign[],
  now: number
): number | undefined {
  let last: number | undefined
  for (const c of campaigns) {
    if (Date.parse(c.startsAt) > now) continue
    const at = Math.min(Date.parse(c.endsAt), now)
    if (last === undefined || at > last) last = at
  }
  return last
}

/** The headings of Recently seen and Recently claimed. */
export type RecentBucket = 'today' | 'week' | 'month' | 'earlier'
export const RECENT_BUCKETS: readonly RecentBucket[] = ['today', 'week', 'month', 'earlier']

export function recentBucket(at: number, now: number): RecentBucket {
  const today = new Date(now).setHours(0, 0, 0, 0)
  if (at >= today) return 'today'
  const day = DAY_MINUTES * 60_000
  if (at >= today - 6 * day) return 'week'
  return at >= today - 29 * day ? 'month' : 'earlier'
}

export function badgesOf(game: LibraryGame, seenByGame: SeenByGame, now: number): Badge[] {
  return PLATFORMS.flatMap((platform) => {
    const own = game.campaigns.filter((c) => c.platform === platform)
    const id = game.on[platform]?.id
    const seen = Math.max(id ? (seenByGame[platform]?.[id] ?? 0) : 0, own.length)
    const running = own.filter((c) => isRunning(c, now)).length
    return seen > 0 ? [{ platform, seen, running }] : []
  })
}

/**
 * A row per game, in the order games have inside a heading: by their number in the lists, then by
 * name. With one platform chosen, games and counts are that platform's only.
 */
export function rowsOf(
  games: readonly LibraryGame[],
  from: RowSources,
  platform: PlatformChoice = 'both'
): GameRow[] {
  const { lists, seenByGame, received, watched, now } = from
  const rank = new Map<string, number>()
  const orderOf = new Map(lists.groups.map((g, i) => [g.id, i]))
  lists.groups.flatMap((g) => g.games).forEach((name, i) => rank.set(gameKey(name), i))
  const rows = games.flatMap((game): GameRow[] => {
    const badges = badgesOf(game, seenByGame, now).filter(
      (b) => platform === 'both' || b.platform === platform
    )
    if (platform !== 'both' && badges.length === 0) return []
    const own = game.campaigns.filter((c) => platform === 'both' || c.platform === platform)
    const [soonest] = own
      .filter((c) => isRunning(c, now))
      .sort((a, b) => a.endsAt.localeCompare(b.endsAt))
    const place = placeOf(lists, game.name)
    return [
      {
        game,
        key: game.key,
        name: game.name,
        place,
        order: orderOf.get(place) ?? lists.groups.length + (place === EXCLUDED ? 1 : 0),
        badges,
        soonest,
        endsIn: soonest && minutesUntil(soonest.endsAt, now),
        notLinked: own.some(needsLink),
        seenAt: lastRunning(own, now),
        claimedAt: game.lastClaimedAt === undefined ? undefined : Date.parse(game.lastClaimedAt),
        received: received.get(game.key) ?? 0,
        watched: watched.get(game.key) ?? 0
      }
    ]
  })
  return rows.sort(
    (a, b) =>
      (rank.get(a.key) ?? Infinity) - (rank.get(b.key) ?? Infinity) || a.name.localeCompare(b.name)
  )
}

export const DAY_MINUTES = 1440

export type SectionKey =
  | { kind: 'group'; place: Place }
  | { kind: 'next24' | 'thisWeek' | 'later' | 'nothing' | 'notLinked' | 'linked' | 'all' }
  | { kind: 'recent'; bucket: RecentBucket }
  /** No campaign seen yet; no drop claimed yet. */
  | { kind: 'unseen' | 'never' }

export interface Section {
  key: string
  by: SectionKey
  rows: GameRow[]
}

/** The app has never seen a campaign for it. */
export const neverSeen = (r: GameRow): boolean => r.badges.length === 0

const byName = (a: GameRow, b: GameRow): number => a.name.localeCompare(b.name)

/** Games with a running campaign, soonest to end first. Excluded ones aren't collected. */
export const running = (rows: readonly GameRow[]): GameRow[] =>
  rows
    .filter((r) => r.endsIn !== undefined && r.place !== EXCLUDED)
    .sort((a, b) => a.endsIn! - b.endsIn!)

function byTime(
  rows: readonly GameRow[],
  timeOf: (r: GameRow) => number | undefined,
  missing: SectionKey,
  now: number
): [SectionKey, GameRow[]][] {
  const sorted = [...rows].sort((a, b) => (timeOf(b) ?? 0) - (timeOf(a) ?? 0) || byName(a, b))
  return [
    ...RECENT_BUCKETS.map((bucket): [SectionKey, GameRow[]] => [
      { kind: 'recent', bucket },
      sorted.filter((r) => {
        const at = timeOf(r)
        return at !== undefined && recentBucket(at, now) === bucket
      })
    ]),
    [missing, sorted.filter((r) => timeOf(r) === undefined)]
  ]
}

/** The rows under their headings; headings without games are left out. */
export function sectionsOf(
  rows: readonly GameRow[],
  grouping: Grouping,
  lists: Lists,
  now: number
): Section[] {
  const make = (): [SectionKey, GameRow[]][] => {
    switch (grouping) {
      case 'priority':
        return [...lists.groups.map((g) => g.id), NOT_SET, EXCLUDED].map((place) => [
          { kind: 'group', place },
          rows.filter((r) => r.place === place)
        ])
      case 'ending': {
        const run = running(rows)
        const WEEK = 7 * DAY_MINUTES
        return [
          [{ kind: 'next24' }, run.filter((r) => r.endsIn! <= DAY_MINUTES)],
          [{ kind: 'thisWeek' }, run.filter((r) => r.endsIn! > DAY_MINUTES && r.endsIn! <= WEEK)],
          [{ kind: 'later' }, run.filter((r) => r.endsIn! > WEEK)],
          [{ kind: 'nothing' }, rows.filter((r) => r.endsIn === undefined).sort(byName)]
        ]
      }
      case 'linked':
        return [
          [{ kind: 'notLinked' }, rows.filter((r) => r.notLinked)],
          [{ kind: 'linked' }, rows.filter((r) => !r.notLinked)]
        ]
      case 'az':
        return [[{ kind: 'all' }, [...rows].sort(byName)]]
      case 'seen':
        // One without a date that has had campaigns was seen before the ones kept.
        return [
          ...byTime(
            rows.filter((r) => !neverSeen(r)),
            (r) => r.seenAt,
            { kind: 'recent', bucket: 'earlier' },
            now
          ),
          [{ kind: 'unseen' }, rows.filter(neverSeen).sort(byName)]
        ]
      case 'claimed':
        return byTime(rows, (r) => r.claimedAt, { kind: 'never' }, now)
    }
  }
  const sections: Section[] = []
  for (const [by, list] of make()) {
    if (list.length === 0) continue
    const key = by.kind === 'group' ? by.place : by.kind === 'recent' ? by.bucket : by.kind
    // "Earlier" can come from the dated games and the undated ones.
    const same = sections.find((s) => s.key === key)
    if (same) same.rows.push(...list)
    else sections.push({ key, by, rows: list })
  }
  return sections
}

/** The sidebar's quick filters. */
export type QuickFilter = 'running' | 'received' | 'notLinked'

export const passes = (row: GameRow, filter: QuickFilter | undefined): boolean =>
  filter === 'running'
    ? row.endsIn !== undefined
    : filter === 'received'
      ? row.received > 0
      : filter === 'notLinked'
        ? row.notLinked
        : true
