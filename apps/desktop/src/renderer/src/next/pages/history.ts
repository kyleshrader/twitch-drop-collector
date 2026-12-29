// The History page's sums and groups, apart from the page so they can be tested: both platforms'
// histories as one, what's in the chosen range and filter, the totals, the games, and the days.
import { gameKey, type HistoryEntryView } from '@tdc/ipc-contract'
import { PLATFORMS, type Platform } from '../platform'

/** An entry, and the platforms it happened on (both, for a change that covers the two). */
export type HistoryRow = HistoryEntryView & { platforms: readonly Platform[] }

/** How far apart the two platforms may record one change. */
const SAME_CHANGE_MS = 60_000

/** Both platforms' entries, newest first; a list change or app event on both shows once. */
export function mergeHistory(
  entries: Partial<Record<Platform, readonly HistoryEntryView[]>>
): HistoryRow[] {
  const rows = PLATFORMS.flatMap((p) =>
    (entries[p] ?? []).map((e): HistoryRow => ({ ...e, platforms: [p] }))
  ).sort((a, b) => b.at.localeCompare(a.at))
  const changes = new Map<string, { at: number; index: number }>()
  const merged: HistoryRow[] = []
  for (const row of rows) {
    const change = changeOf(row)
    if (change) {
      const at = Date.parse(row.at)
      const last = changes.get(change)
      const other = last && merged[last.index]
      if (
        last &&
        other &&
        last.at - at <= SAME_CHANGE_MS &&
        !other.platforms.includes(row.platforms[0]!)
      ) {
        merged[last.index] = { ...other, platforms: PLATFORMS }
        changes.delete(change)
        continue
      }
      changes.set(change, { at, index: merged.length })
    }
    merged.push(row)
  }
  return merged
}

/** What a change that can cover both platforms was; other entries belong to one. */
function changeOf(e: HistoryEntryView): string | undefined {
  if (e.kind === 'list') return `list:${gameKey(e.game)}:${e.list}`
  if (e.kind === 'app') return `app:${e.event}:${e.version ?? ''}`
  return undefined
}

export type HistoryRange = '7d' | '30d' | '90d' | 'all'
export const HISTORY_RANGES: readonly HistoryRange[] = ['7d', '30d', '90d', 'all']
/**
 * The page's views. New: campaigns that turned up, a new game's included. Claimed: drops.
 * Completed and missed: ended campaigns with every drop claimed, or none though the account could
 * earn them. Campaigns: every campaign entry, so also started, partly claimed and not earnable
 * ones. Library: new games, list changes and linked accounts, and the app's own pauses and updates.
 */
export type HistoryFilter =
  'all' | 'new' | 'claimed' | 'missed' | 'completed' | 'watching' | 'campaigns' | 'library'
export const HISTORY_FILTERS: readonly HistoryFilter[] = [
  'all',
  'new',
  'claimed',
  'missed',
  'completed',
  'watching',
  'campaigns',
  'library'
]

const DAY = 24 * 60 * 60 * 1000
const RANGE_DAYS: Readonly<Record<Exclude<HistoryRange, 'all'>, number>> = {
  '7d': 7,
  '30d': 30,
  '90d': 90
}

/** The start of the range: midnight, so "7 days" is today and the six days before. */
export function rangeStart(range: HistoryRange, now: number): number {
  if (range === 'all') return -Infinity
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (RANGE_DAYS[range] - 1))
  return start.getTime()
}

type Entry = HistoryEntryView
const of =
  (...kinds: Entry['kind'][]) =>
  (e: Entry): boolean =>
    kinds.includes(e.kind)
const endedAs =
  (outcome: 'completed' | 'missed') =>
  (e: Entry): boolean =>
    e.kind === 'ended' && e.outcome === outcome

/** Which entries each view lists. */
const inView: Readonly<Record<HistoryFilter, (e: Entry) => boolean>> = {
  all: () => true,
  new: of('new', 'newGame'),
  claimed: of('claim'),
  missed: endedAs('missed'),
  completed: endedAs('completed'),
  watching: of('watch'),
  campaigns: of('ended', 'new', 'newGame', 'started'),
  library: of('newGame', 'list', 'linked', 'app')
}

/** The game an entry is about (app events have none). */
export const gameOf = (e: HistoryEntryView): string | undefined =>
  'game' in e ? e.game : undefined

/** Everything an entry can be found by: game, campaign, drop, rewards, channel. */
export function searchText(e: HistoryEntryView): string {
  const parts: string[] = [gameOf(e) ?? '']
  if (e.kind === 'claim') parts.push(e.campaign ?? '', e.drop, ...e.rewards)
  if (e.kind === 'watch') parts.push(e.channelName, e.channelLogin, e.campaign ?? '')
  if (e.kind === 'ended') parts.push(e.campaign)
  if (e.kind === 'new' || e.kind === 'newGame') parts.push(...e.campaigns.map((c) => c.name))
  if (e.kind === 'started') parts.push(e.campaign)
  if (e.kind === 'app') parts.push(e.event, e.version ?? '')
  return parts.join('\n').toLowerCase()
}

export interface HistoryQuery {
  range: HistoryRange
  filter: HistoryFilter
  /** Free text; every word must match. */
  text: string
  /** Only this game. */
  game?: string | undefined
  now: number
}

/** The entries in the range that match the search and game, of any kind (for the totals). */
export function inScope<E extends HistoryEntryView>(
  entries: readonly E[],
  q: Omit<HistoryQuery, 'filter'>
): E[] {
  const from = rangeStart(q.range, q.now)
  const only = q.game === undefined ? undefined : gameKey(q.game)
  const words = q.text.toLowerCase().split(/\s+/).filter(Boolean)
  return entries.filter(
    (e) =>
      Date.parse(e.kind === 'watch' ? e.endedAt : e.at) >= from &&
      (only === undefined || gameKey(gameOf(e) ?? '') === only) &&
      words.every((w) => searchText(e).includes(w))
  )
}

/** What the list shows: the entries in scope that belong to the view. */
export function visibleEntries<E extends HistoryEntryView>(
  entries: readonly E[],
  q: HistoryQuery
): E[] {
  return inScope(entries, q).filter(inView[q.filter])
}

export interface GameTotal {
  game: string
  minutes: number
  drops: number
}

export interface HistoryTotals {
  drops: number
  minutes: number
  /** Ended campaigns, and of those: all drops claimed, some, none though earnable. */
  ended: number
  completed: number
  partial: number
  missed: number
  /** Games by time watched, then drops claimed. */
  games: GameTotal[]
}

export function totalsOf(entries: readonly HistoryEntryView[]): HistoryTotals {
  const games = new Map<string, GameTotal>()
  const game = (name: string): GameTotal => {
    const key = gameKey(name)
    const known = games.get(key) ?? { game: name, minutes: 0, drops: 0 }
    games.set(key, known)
    return known
  }
  const totals: HistoryTotals = {
    drops: 0,
    minutes: 0,
    ended: 0,
    completed: 0,
    partial: 0,
    missed: 0,
    games: []
  }
  for (const e of entries) {
    if (e.kind === 'claim') {
      totals.drops += 1
      game(e.game).drops += 1
    } else if (e.kind === 'watch') {
      totals.minutes += e.minutes
      game(e.game).minutes += e.minutes
    } else if (e.kind === 'ended') {
      totals.ended += 1
      if (e.outcome === 'completed') totals.completed += 1
      if (e.outcome === 'partial') totals.partial += 1
      if (e.outcome === 'missed') totals.missed += 1
    }
  }
  totals.games = [...games.values()].sort(
    (a, b) => b.minutes - a.minutes || b.drops - a.drops || a.game.localeCompare(b.game)
  )
  return totals
}

export interface HistoryDay<E extends HistoryEntryView = HistoryEntryView> {
  /** Local midnight. */
  start: number
  entries: E[]
  drops: number
  minutes: number
}

/** Entries (newest first) by local day; a watch session belongs to the day it started. */
export function byDay<E extends HistoryEntryView>(entries: readonly E[]): HistoryDay<E>[] {
  const days: HistoryDay<E>[] = []
  for (const e of entries) {
    const midnight = new Date(e.at)
    midnight.setHours(0, 0, 0, 0)
    const start = midnight.getTime()
    let day = days.at(-1)
    if (day?.start !== start) {
      day = { start, entries: [], drops: 0, minutes: 0 }
      days.push(day)
    }
    day.entries.push(e)
    if (e.kind === 'claim') day.drops += 1
    if (e.kind === 'watch') day.minutes += e.minutes
  }
  return days
}

/** Days apart from today: 0 today, 1 yesterday. */
export function daysAgo(start: number, now: number): number {
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  return Math.round((today.getTime() - start) / DAY)
}
