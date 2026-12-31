// What the History page shows, from both platforms' histories. Pure, so it's unit-tested apart
// from the page. Times are local.
import { gameKey } from '@tdc/ipc-contract'
import { PLATFORMS, type Platform, type PlatformChoice } from '../platform'
import type { HistoryRow } from './merge'

export type Range = '7d' | '30d' | '90d' | 'all'
export const RANGES: readonly Range[] = ['7d', '30d', '90d', 'all']
export type Kind = 'all' | 'new' | 'claimed' | 'missed' | 'completed' | 'watching' | 'library'
export const KINDS: readonly Kind[] = [
  'all',
  'new',
  'claimed',
  'missed',
  'completed',
  'watching',
  'library'
]

const DAYS: Readonly<Record<Exclude<Range, 'all'>, number>> = { '7d': 7, '30d': 30, '90d': 90 }

export function midnight(at: number): number {
  return new Date(at).setHours(0, 0, 0, 0)
}

/** Midnight `days` calendar days later (days aren't always 24 hours). */
export function addDays(day: number, days: number): number {
  const date = new Date(day)
  date.setDate(date.getDate() + days)
  return date.getTime()
}

/** The first midnight of the range: "7 days" is today and the six days before. */
export function rangeStart(range: Range, now: number): number {
  return range === 'all' ? -Infinity : addDays(midnight(now), 1 - DAYS[range])
}

/** A watch session's minutes by local day: one across midnight is shared by the time in each. */
export function splitByDay(
  start: number,
  end: number,
  minutes: number
): { day: number; minutes: number }[] {
  if (end <= start) return [{ day: midnight(start), minutes }]
  const parts: { day: number; minutes: number }[] = []
  for (let from = start; from < end;) {
    const day = midnight(from)
    const to = Math.min(end, addDays(day, 1))
    parts.push({ day, minutes: (minutes * (to - from)) / (end - start) })
    from = to
  }
  return parts
}

/** Minutes watched on one day, on one platform, for one game. */
export interface Watched {
  day: number
  platform: Platform
  game: string
  minutes: number
}

export function watchedOf(rows: readonly HistoryRow[]): Watched[] {
  return rows.flatMap((e) =>
    e.kind !== 'watch'
      ? []
      : splitByDay(Date.parse(e.at), Date.parse(e.endedAt), e.minutes).map((part) => ({
          ...part,
          platform: e.platforms[0]!,
          game: e.game
        }))
  )
}

export const onChoice = (platforms: readonly Platform[], choice: PlatformChoice): boolean =>
  choice === 'both' || platforms.includes(choice)

export interface Totals {
  drops: number
  minutes: number
  completed: number
  /** Ended with drops left that the account could earn, whether or not some were claimed. */
  missed: number
}

export function totalsOf(
  rows: readonly HistoryRow[],
  watched: readonly Watched[],
  range: Range,
  choice: PlatformChoice,
  now: number
): Totals {
  const from = rangeStart(range, now)
  const totals: Totals = { drops: 0, minutes: 0, completed: 0, missed: 0 }
  for (const w of watched) {
    if (w.day >= from && onChoice([w.platform], choice)) totals.minutes += w.minutes
  }
  for (const e of rows) {
    if (!onChoice(e.platforms, choice) || Date.parse(e.at) < from) continue
    if (e.kind === 'claim') totals.drops += 1
    else if (e.kind === 'ended') {
      if (e.outcome === 'completed') totals.completed += 1
      else if (e.outcome === 'missed' || e.outcome === 'partial') totals.missed += 1
    }
  }
  return totals
}

export interface Bar {
  /** First midnight it covers. */
  from: number
  /** The midnight after its last day. */
  to: number
  minutes: Record<Platform, number>
}

export type Unit = 'day' | 'week' | 'month'
export const unitOf = (range: Range): Unit =>
  range === 'all' ? 'month' : range === '90d' ? 'week' : 'day'

/**
 * The chart's bars, oldest first: days for 7 and 30 days, weeks ending today for 90 days (the
 * first one cut at the range's start), calendar months since `first` for all time.
 */
export function barsOf(
  range: Range,
  watched: readonly Watched[],
  first: number | undefined,
  now: number
): Bar[] {
  const today = midnight(now)
  const end = addDays(today, 1)
  const bars: Bar[] = []
  const bar = (from: number, to: number): Bar => ({ from, to, minutes: { twitch: 0, kick: 0 } })
  if (range === 'all') {
    const month = (at: number, shift = 0): number => {
      const date = new Date(at)
      return new Date(date.getFullYear(), date.getMonth() + shift, 1).getTime()
    }
    for (let from = month(first ?? now); from <= today; from = month(from, 1)) {
      bars.push(bar(from, month(from, 1)))
    }
  } else {
    const start = rangeStart(range, now)
    const size = range === '90d' ? 7 : 1
    for (let to = end; to > start; to = addDays(to, -size)) {
      bars.unshift(bar(Math.max(start, addDays(to, -size)), to))
    }
  }
  for (const w of watched) {
    const into = bars.find((b) => w.day >= b.from && w.day < b.to)
    if (into) into.minutes[w.platform] += w.minutes
  }
  return bars
}

export interface GameTime {
  game: string
  minutes: Record<Platform, number>
}

/** Games watched in the range on the chosen platforms, most first. */
export function timePerGame(
  watched: readonly Watched[],
  range: Range,
  choice: PlatformChoice,
  now: number
): GameTime[] {
  const from = rangeStart(range, now)
  const games = new Map<string, GameTime>()
  for (const w of watched) {
    if (w.day < from || !onChoice([w.platform], choice)) continue
    const key = gameKey(w.game)
    const game = games.get(key) ?? { game: w.game, minutes: { twitch: 0, kick: 0 } }
    game.minutes[w.platform] += w.minutes
    games.set(key, game)
  }
  const total = (g: GameTime): number => PLATFORMS.reduce((sum, p) => sum + g.minutes[p], 0)
  return [...games.values()]
    .filter((g) => total(g) >= 1)
    .sort((a, b) => total(b) - total(a) || a.game.localeCompare(b.game))
}

export function inKind(e: HistoryRow, kind: Kind): boolean {
  switch (kind) {
    case 'all':
      return true
    case 'new':
      return e.kind === 'new' || e.kind === 'newGame' || e.kind === 'started'
    case 'claimed':
      return e.kind === 'claim'
    case 'missed':
      return e.kind === 'ended' && (e.outcome === 'missed' || e.outcome === 'partial')
    case 'completed':
      return e.kind === 'ended' && e.outcome === 'completed'
    case 'watching':
      return e.kind === 'watch'
    case 'library':
      return e.kind === 'list' || e.kind === 'linked' || e.kind === 'app'
  }
}

/** Platform-less events (the design's app events): updates and list moves. */
export const isAppWide = (e: HistoryRow): boolean =>
  e.kind === 'list' || (e.kind === 'app' && (e.event === 'updated' || e.platforms.length > 1))

/**
 * The one platform the whole history is from, if it is from one; the page then drops the other
 * side. It depends on what was recorded, not on who is signed in now.
 */
export function onlyPlatform(rows: readonly HistoryRow[]): Platform | undefined {
  const seen = new Set<Platform>()
  for (const e of rows) {
    if (isAppWide(e)) continue
    for (const p of e.platforms) seen.add(p)
    if (seen.size > 1) return undefined
  }
  return [...seen][0]
}

export interface Day<T> {
  /** Local midnight. */
  start: number
  /** Drops claimed that day on the chosen platforms, whatever else the list is narrowed to. */
  drops: number
  items: T[]
}

/**
 * The list: entries in the range on the chosen platforms, of one kind and matching every word of
 * the search, by the local day they started. `textOf` gives the words an entry is shown with.
 */
export function daysOf<T extends { row: HistoryRow }>(
  items: readonly T[],
  query: { range: Range; choice: PlatformChoice; kind: Kind; text: string; now: number },
  textOf: (item: T) => string
): Day<T>[] {
  const from = rangeStart(query.range, query.now)
  const words = query.text.toLowerCase().split(/\s+/).filter(Boolean)
  const days = new Map<number, Day<T>>()
  for (const item of items) {
    const e = item.row
    const at = Date.parse(e.at)
    if (at < from) continue
    // With one platform picked, the app's own events are left out (they have no platform).
    if (query.choice !== 'both' && (isAppWide(e) || !e.platforms.includes(query.choice))) continue
    const start = midnight(at)
    let day = days.get(start)
    if (!day) {
      day = { start, drops: 0, items: [] }
      days.set(start, day)
    }
    if (e.kind === 'claim') day.drops += 1
    if (!inKind(e, query.kind)) continue
    if (words.length > 0) {
      const text = textOf(item).toLowerCase()
      if (!words.every((w) => text.includes(w))) continue
    }
    day.items.push(item)
  }
  return [...days.values()].filter((d) => d.items.length > 0).sort((a, b) => b.start - a.start)
}

/** The first `limit` entries of the days, in order. */
export function takeDays<T>(days: readonly Day<T>[], limit: number): Day<T>[] {
  const taken: Day<T>[] = []
  let left = limit
  for (const day of days) {
    if (left <= 0) break
    taken.push(day.items.length > left ? { ...day, items: day.items.slice(0, left) } : day)
    left -= day.items.length
  }
  return taken
}
