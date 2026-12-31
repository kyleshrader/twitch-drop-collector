// The Library's games: built from both platforms' campaigns and the app's own history, then
// filtered, sorted and grouped (with date headings for the time-based sorts). Pure, so it's
// unit-tested apart from the page.
import { gameKey, type CampaignView } from '@tdc/ipc-contract'
import { DATE_BUCKETS, dateBucket, type DateBucket } from '../format'
import { EXCLUDED, NOT_SET, type Place } from '../lists'
import { PLATFORMS, type Platform, type PlatformCampaign } from '../platform'

export type Sorting = 'list' | 'account' | 'name' | 'seen' | 'claimed'
export const SORTINGS: readonly Sorting[] = ['list', 'account', 'name', 'seen', 'claimed']
export type Account = 'linked' | 'notLinked' | 'unknown' | 'notNeeded'
export type CampaignStatus =
  'active' | 'upcoming' | 'unclaimed' | 'completed' | 'partial' | 'missed'
export const CAMPAIGN_STATUSES: readonly CampaignStatus[] = [
  'active',
  'upcoming',
  'unclaimed',
  'completed',
  'partial',
  'missed'
]
/** The filters in the sort menu. */
export type Filter = 'hideExcluded' | 'active' | 'recentlyClaimed' | 'unclaimed'
export const FILTERS: readonly Filter[] = ['hideExcluded', 'active', 'recentlyClaimed', 'unclaimed']
/** "Recently claimed" means within this many days. */
export const RECENT_DAYS = 7

/** What's known about a game on one platform. */
export interface GameOn {
  id?: string
  /** Its address there, when known. */
  slug?: string
  linkUrl?: string
}

export interface LibraryGame {
  /** For its address: Twitch's game ID, Kick's as "kick:<id>", or its name (nameId). */
  id: string
  key: string
  name: string
  boxArtUrl?: string
  /** The platforms it's known on. */
  on: Partial<Record<Platform, GameOn>>
  /** Its campaigns: the listed ones, and the app's copies of the ones no longer listed. */
  campaigns: PlatformCampaign[]
  /** Every campaign the app has seen for the game, including ones without a copy. */
  seen: number
  /** When the newest campaign was first seen. */
  lastSeenAt?: string
  /** When a drop was last claimed. */
  lastClaimedAt?: string
}

export const platformsOf = (game: LibraryGame): Platform[] =>
  PLATFORMS.filter((p) => game.on[p] !== undefined)

/** The platforms a game has active campaigns on. */
export const activeOn = (game: LibraryGame): Platform[] =>
  PLATFORMS.filter((p) => game.campaigns.some((c) => c.platform === p && c.state === 'active'))

const latest = (times: readonly (string | undefined)[]): string | undefined =>
  times.reduce<string | undefined>(
    (best, at) => (at && (!best || at > best) ? at : best),
    undefined
  )

/**
 * The claimed drops also count for "Recently claimed": a drop received before its campaign was
 * dropped from the lists has no campaign left to say so.
 */
export function withClaims(
  games: readonly LibraryGame[],
  claims: readonly { game: string; claimedAt?: string }[]
): LibraryGame[] {
  const newest = new Map<string, string>()
  for (const { game, claimedAt } of claims) {
    const key = gameKey(game)
    if (claimedAt && claimedAt > (newest.get(key) ?? '')) newest.set(key, claimedAt)
  }
  return games.map((game) => {
    const at = latest([game.lastClaimedAt, newest.get(game.key)])
    return at ? { ...game, lastClaimedAt: at } : game
  })
}

/** What the app or a search knows about a game. */
export interface KnownGame {
  id?: string
  boxArtUrl?: string
  slug?: string
}
/** Known games by gameKey, for each platform. */
export type KnownGames = Partial<Record<Platform, ReadonlyMap<string, KnownGame>>>

/** The id of a game by name: on a list, or found by a search, without campaigns. */
export const nameId = (name: string): string => `name:${name}`
const NAME_ID = /^name:(.+)$/

function gameFrom(
  name: string,
  campaigns: PlatformCampaign[],
  known: KnownGames,
  seen: SeenByGame
): LibraryGame {
  const key = gameKey(name)
  const on: LibraryGame['on'] = {}
  let id: string | undefined
  let boxArtUrl: string | undefined
  let count = 0
  for (const platform of PLATFORMS) {
    const own = campaigns.filter((c) => c.platform === platform)
    const saved = known[platform]?.get(key)
    if (own.length === 0 && !saved) continue
    const gameId = own[0]?.gameId ?? saved?.id
    const slug = own.find((c) => c.gameSlug)?.gameSlug ?? saved?.slug
    const linkUrl = own.find((c) => c.linkUrl)?.linkUrl
    on[platform] = {
      ...(gameId ? { id: gameId } : {}),
      ...(slug ? { slug } : {}),
      ...(linkUrl ? { linkUrl } : {})
    }
    if (own[0]) id ??= platform === 'kick' ? `kick:${own[0].gameId}` : own[0].gameId
    boxArtUrl ??= own.find((c) => c.boxArtUrl)?.boxArtUrl ?? saved?.boxArtUrl
    // No campaigns now, but the history may have some, counted by the platform's game ID.
    count += Math.max(gameId ? (seen[platform]?.[gameId] ?? 0) : 0, own.length)
  }
  const lastSeenAt = latest(campaigns.map((c) => c.firstSeenAt))
  const lastClaimedAt = latest(campaigns.flatMap((c) => c.drops.map((d) => d.claimedAt)))
  return {
    id: id ?? nameId(name),
    key,
    name,
    on,
    campaigns,
    seen: count,
    ...(boxArtUrl ? { boxArtUrl } : {}),
    ...(lastSeenAt ? { lastSeenAt } : {}),
    ...(lastClaimedAt ? { lastClaimedAt } : {})
  }
}

/** A game without campaigns, known only by name (and what a search found about it). */
export const gameFromName = (name: string, known: KnownGames = {}): LibraryGame =>
  gameFrom(name, [], known, {})

/** The game an address names: one in the Library, or one known only by name. */
export function findGame(
  games: readonly LibraryGame[],
  id: string,
  known: KnownGames = {}
): LibraryGame | undefined {
  const name = NAME_ID.exec(id)?.[1]
  if (!name)
    return games.find((g) => g.id === id || (g.on.kick?.id && `kick:${g.on.kick.id}` === id))
  const key = gameKey(name)
  return games.find((g) => g.key === key) ?? gameFromName(name, known)
}

/** How many campaigns the app has seen, by platform and that platform's game ID. */
export type SeenByGame = Partial<Record<Platform, Readonly<Record<string, number>>>>

/**
 * Every game with campaigns on either platform, once, plus the games on the user's lists that
 * have none (games without drops the user still wants to rank or skip).
 */
export function gamesOf(
  campaigns: readonly PlatformCampaign[],
  more: { seen?: SeenByGame; listed?: readonly string[]; known?: KnownGames } = {}
): LibraryGame[] {
  const { seen = {}, listed = [], known = {} } = more
  const byKey = new Map<string, { name: string; campaigns: PlatformCampaign[] }>()
  // Twitch's campaigns first: its spelling of a name is the one shown.
  for (const platform of PLATFORMS) {
    for (const c of campaigns) {
      if (c.platform !== platform) continue
      const key = gameKey(c.game)
      const game = byKey.get(key)
      if (game) game.campaigns.push(c)
      else byKey.set(key, { name: c.game, campaigns: [c] })
    }
  }
  for (const name of listed) {
    const key = gameKey(name)
    if (!byKey.has(key)) byKey.set(key, { name, campaigns: [] })
  }
  return [...byKey.values()]
    .map((g) => gameFrom(g.name, g.campaigns, known, seen))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export function statusOf(c: CampaignView): CampaignStatus {
  if (c.drops.some((d) => d.awaitsConnection)) return 'unclaimed'
  // Every drop claimed: completed, even while the campaign still runs.
  const claimed = c.drops.filter((d) => d.claimed).length
  if (c.drops.length > 0 && claimed === c.drops.length) return 'completed'
  if (c.state === 'active') return 'active'
  if (c.state === 'upcoming') return 'upcoming'
  // Ended with some drops claimed, or none.
  return claimed > 0 ? 'partial' : 'missed'
}

export function accountOf(game: LibraryGame): Account {
  if (game.campaigns.length > 0 && game.campaigns.every((c) => c.badgesEmotes)) return 'notNeeded'
  if (game.campaigns.some((c) => c.linked && !c.linkUnknown)) return 'linked'
  return game.campaigns.some((c) => c.linkUnknown) ? 'unknown' : 'notLinked'
}

export const countStatus = (game: LibraryGame, status: CampaignStatus): number =>
  game.campaigns.filter((c) => statusOf(c) === status).length

/** How many campaigns are in each state, plus the ones Twitch no longer lists. */
export function breakdown(game: LibraryGame): {
  counts: Partial<Record<CampaignStatus, number>>
  unlisted: number
} {
  const counts: Partial<Record<CampaignStatus, number>> = {}
  for (const status of CAMPAIGN_STATUSES) {
    const n = countStatus(game, status)
    if (n > 0) counts[status] = n
  }
  return { counts, unlisted: game.seen - game.campaigns.length }
}

export function applyFilters(
  games: readonly LibraryGame[],
  filters: ReadonlySet<Filter>,
  placeOf: (game: string) => Place,
  now: number
): LibraryGame[] {
  const recent = now - RECENT_DAYS * 24 * 3_600_000
  return games.filter(
    (g) =>
      (!filters.has('hideExcluded') || placeOf(g.name) !== EXCLUDED) &&
      (!filters.has('active') || g.campaigns.some((c) => c.state === 'active')) &&
      (!filters.has('unclaimed') || countStatus(g, 'unclaimed') > 0) &&
      (!filters.has('recentlyClaimed') ||
        (g.lastClaimedAt !== undefined && Date.parse(g.lastClaimedAt) >= recent))
  )
}

/** A heading's key: a group's ID, Not set or Excluded, an account state, a date bucket, or one of the catch-alls. */
export type GroupKey = string
type Heading = Account | DateBucket | 'all' | 'neverClaimed'

export interface GameGroup {
  key: GroupKey
  games: LibraryGame[]
}

/**
 * Games by when their campaigns end: the soonest end among campaigns still running or to come
 * first; games with only ended campaigns after them, most recently ended first.
 */
export function byCampaignEnd(a: LibraryGame, b: LibraryGame): number {
  const open = (g: LibraryGame): string[] =>
    g.campaigns.filter((c) => c.state !== 'expired').map((c) => c.endsAt)
  const soonest = (g: LibraryGame): string | undefined => open(g).sort()[0]
  const lastEnded = (g: LibraryGame): string =>
    g.campaigns
      .map((c) => c.endsAt)
      .sort()
      .at(-1) ?? ''
  const [sa, sb] = [soonest(a), soonest(b)]
  if (sa && sb) return sa.localeCompare(sb) || a.name.localeCompare(b.name)
  if (sa || sb) return sa ? -1 : 1
  return lastEnded(b).localeCompare(lastEnded(a)) || a.name.localeCompare(b.name)
}

/** Games with campaigns running, then ones to come, then the rest; by name in each. */
export function byActivity(a: LibraryGame, b: LibraryGame): number {
  const order = (g: LibraryGame): number =>
    countState(g, 'active') > 0 ? 0 : countState(g, 'upcoming') > 0 ? 1 : 2
  return order(a) - order(b) || a.name.localeCompare(b.name)
}
const countState = (g: LibraryGame, state: CampaignView['state']): number =>
  g.campaigns.filter((c) => c.state === state).length

/** A game's number across the priority groups, by gameKey. */
export type Rank = (key: string) => number | undefined

function byDate(
  games: readonly LibraryGame[],
  timeOf: (g: LibraryGame) => string | undefined,
  now: number,
  missing: Heading,
  /** Order inside a heading (default: newest time first). */
  order: (a: LibraryGame, b: LibraryGame) => number = (a, b) =>
    (timeOf(b) ?? '').localeCompare(timeOf(a) ?? '') || a.name.localeCompare(b.name)
): GameGroup[] {
  const sorted = [...games].sort(order)
  const groups: GameGroup[] = DATE_BUCKETS.map((key) => ({
    key,
    games: sorted.filter((g) => {
      const at = timeOf(g)
      return at !== undefined && dateBucket(at, now) === key
    })
  }))
  const undated = sorted.filter((g) => timeOf(g) === undefined)
  const same = groups.find((g) => g.key === missing)
  if (same) same.games.push(...undated)
  else groups.push({ key: missing, games: undated })
  return groups.filter((g) => g.games.length > 0)
}

export function groupGames(
  games: readonly LibraryGame[],
  sorting: Sorting,
  lists: { groups: readonly string[]; placeOf: (game: string) => Place; rank: Rank },
  now: number
): GameGroup[] {
  if (sorting === 'name') return games.length ? [{ key: 'all', games: [...games] }] : []
  // Headed by when games were first seen; inside a heading, by when their campaigns end. Games
  // not seen since the history started count as seen long ago.
  if (sorting === 'seen') return byDate(games, (g) => g.lastSeenAt, now, 'older', byCampaignEnd)
  if (sorting === 'claimed') return byDate(games, (g) => g.lastClaimedAt, now, 'neverClaimed')
  const inOrder =
    sorting === 'list'
      ? [...games].sort(
          (a, b) =>
            (lists.rank(a.key) ?? Infinity) - (lists.rank(b.key) ?? Infinity) || byActivity(a, b)
        )
      : games
  const keys =
    sorting === 'list'
      ? [...lists.groups, NOT_SET, EXCLUDED]
      : ['linked', 'notLinked', 'unknown', 'notNeeded']
  const keyOf = (g: LibraryGame): GroupKey =>
    sorting === 'list' ? lists.placeOf(g.name) : accountOf(g)
  return keys
    .map((key) => ({ key, games: inOrder.filter((g) => keyOf(g) === key) }))
    .filter((g) => g.games.length > 0)
}

/** What a tile says about a game: the first of these that holds. */
export type TileState =
  | { kind: 'collecting' | 'notLinked' | 'none' }
  | { kind: 'unclaimed' | 'active'; count: number }
  | { kind: 'starts'; at: string }

export function tileState(game: LibraryGame, collecting: boolean): TileState {
  if (collecting) return { kind: 'collecting' }
  const unclaimed = countStatus(game, 'unclaimed')
  if (unclaimed > 0) return { kind: 'unclaimed', count: unclaimed }
  const active = game.campaigns.filter((c) => c.state === 'active')
  if (active.length > 0) {
    return active.every((c) => !c.linked && !c.badgesEmotes)
      ? { kind: 'notLinked' }
      : { kind: 'active', count: active.length }
  }
  const [next] = game.campaigns
    .filter((c) => c.state === 'upcoming')
    .map((c) => c.startsAt)
    .sort()
  return next ? { kind: 'starts', at: next } : { kind: 'none' }
}
