// What gets done when, for "24 hours" and "Week" (the design's DATA.md and its buckets()): one walk
// through a platform's queue puts each drop in its part of the day, or its day. Pure, so it's
// tested apart from the page. "Minutes" are from now.
import type { MinerView } from '@tdc/ipc-contract'
import { clockTime } from '../format'
import { dropsOf, type Lane } from './model'

export type SpanMode = 'day' | 'week'

export interface SpanCell {
  a: number
  b: number
  /** "This afternoon", "Today", "Wed". */
  name: string
  /** The same when compact. */
  short: string
  /** The title of the open cell. */
  long: string
}

const MINUTE = 60_000
const PARTS = [
  { name: 'Overnight', short: 'Overnight', from: 'midnight', to: '6 AM' },
  { name: 'morning', short: 'Morning', from: '6 AM', to: 'noon' },
  { name: 'afternoon', short: 'Afternoon', from: 'noon', to: '6 PM' },
  { name: 'evening', short: 'Evening', from: '6 PM', to: 'midnight' }
] as const

const DAY_LONG = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric'
})
const DAY_SHORT = new Intl.DateTimeFormat('en-US', { weekday: 'short' })

const midnight = (at: number): number => new Date(at).setHours(0, 0, 0, 0)

/** Five parts of the day from the current one, or seven days from today. */
export function spanCells(mode: SpanMode, now: number): SpanCell[] {
  const edge = new Date(now)
  if (mode === 'week') {
    edge.setHours(0, 0, 0, 0)
    return Array.from({ length: 7 }, (_, d) => {
      const day = edge.getTime()
      // By the calendar, so a clock change doesn't move midnight.
      edge.setDate(edge.getDate() + 1)
      const name = d === 0 ? 'Today' : DAY_SHORT.format(day)
      return {
        a: d === 0 ? 0 : (day - now) / MINUTE,
        b: (edge.getTime() - now) / MINUTE,
        name,
        short: name,
        long: DAY_LONG.format(day)
      }
    })
  }
  edge.setHours(edge.getHours() - (edge.getHours() % 6), 0, 0, 0)
  return Array.from({ length: 5 }, (_, i) => {
    const start = edge.getTime()
    const part = PARTS[Math.floor(edge.getHours() / 6)]!
    edge.setHours(edge.getHours() + 6)
    const today = midnight(start) === midnight(now)
    const overnight = part.name === 'Overnight'
    const tonight = part.name === 'evening' && today
    const name = overnight
      ? part.name
      : tonight
        ? 'Tonight'
        : `${today ? 'This' : 'Tomorrow'} ${part.name}`
    const range = i === 0 ? `until ${part.to}` : `${part.from} to ${part.to}`
    return {
      a: i === 0 ? 0 : (start - now) / MINUTE,
      b: (edge.getTime() - now) / MINUTE,
      name,
      short: tonight ? 'Tonight' : part.short,
      long: `${name}, ${range}`
    }
  })
}

export interface PlanCampaign {
  id: string
  game: string
  campaign: string
  imageUrl: string | undefined
  /** In a priority group. */
  priority: boolean
}

export interface PlanItem extends PlanCampaign {
  /** When watching for it starts, and when the campaign ends. */
  start: number
  end: number
  /** When each drop still to get would be due, soonest first. */
  dues: number[]
  /** The drops "all 4 drops" counts. */
  total: number
}

const HELD_BACK = (drop: { awaitsConnection: boolean; minutes: number; requiredMinutes: number }) =>
  drop.awaitsConnection && drop.minutes >= drop.requiredMinutes

/**
 * The current campaign, then the queue in its order. Start times are the engine's, so the cells
 * agree with Up next; a campaign that is late gets only its own minutes.
 */
export function planOf(
  miner: MinerView,
  lane: Lane,
  now: number,
  info: (campaignId: string, game: string) => { imageUrl: string | undefined; priority: boolean }
): PlanItem[] {
  const campaigns = new Map(miner.campaigns.map((c) => [c.id, c]))
  const item = (id: string, start: number, dues: number[], total: number): PlanItem | undefined => {
    const c = campaigns.get(id)
    return (
      c && {
        id,
        game: c.game,
        campaign: c.name,
        ...info(id, c.game),
        start,
        end: (Date.parse(c.endsAt) - now) / MINUTE,
        dues,
        total
      }
    )
  }
  const items: PlanItem[] = []
  const current = lane.campaign
  if (current) {
    const open = lane.ahead.filter((d) => !HELD_BACK(d.drop))
    const own = item(
      current.id,
      0,
      open.map((d) => d.due),
      current.drops.length
    )
    if (own) items.push(own)
  }
  for (const entry of (miner.queue?.pieces ?? []).flatMap((p) => p.entries)) {
    const next = campaigns.get(entry.campaignId)
    const start = entry.startsInMinutes
    if (!next || next.id === current?.id || !entry.mined || start === undefined) continue
    const open = next.drops.filter((d) => !d.claimed && !HELD_BACK(d))
    const dues = entry.warning
      ? open.map((d) => start + Math.max(0, d.requiredMinutes - d.minutes))
      : dropsOf(next, start, entry.finishesInMinutes ?? start + entry.needMinutes)
          .filter((d) => !d.drop.claimed && !HELD_BACK(d.drop))
          .map((d) => d.due)
    const added = item(
      next.id,
      start,
      [...dues].sort((a, b) => a - b),
      open.length
    )
    if (added) items.push(added)
  }
  return items
}

export interface CellDrops extends PlanCampaign {
  /** Drops it gives in this cell, when the last of them is due, and whether it ends here. */
  got: number
  at: number
  whole: boolean
  total: number
}

export interface CellLate extends PlanCampaign {
  miss: number
  of: number
  end: number
}

export interface Bucket extends SpanCell {
  games: CellDrops[]
  late: CellLate[]
  drops: number
  /** A campaign running through a cell that gets no drop. */
  run: PlanCampaign | undefined
}

export interface Buckets {
  cells: Bucket[]
  /** When the last drop in line is due. */
  end: number
}

export function buckets(items: readonly PlanItem[], spans: readonly SpanCell[]): Buckets {
  const cells: Bucket[] = spans.map((s) => ({
    ...s,
    games: [],
    late: [],
    drops: 0,
    run: undefined
  }))
  const cellAt = (minutes: number): Bucket | undefined =>
    cells.find((s) => minutes >= s.a && minutes <= s.b && (minutes > s.a || s.a === 0))
  const runs: { from: number; to: number; item: PlanItem }[] = []
  let end = 0
  for (const item of items) {
    const n = item.dues.length
    let got = 0
    while (got < n && item.dues[got]! <= item.end) got++
    if (got < n) cellAt(item.end)?.late.push({ ...item, miss: n - got, of: n, end: item.end })
    for (let j = 0; j < got; j++) {
      const at = item.dues[j]!
      const cell = cellAt(at)
      if (!cell) continue
      cell.drops++
      let game = cell.games.find((g) => g.id === item.id)
      if (!game) cell.games.push((game = { ...item, got: 0, at, whole: false }))
      game.got++
      game.at = at
      game.whole ||= j === n - 1
    }
    if (got > 0) {
      const to = item.dues[got - 1]!
      end = Math.max(end, to)
      runs.push({ from: item.start, to, item })
    }
  }
  for (const cell of cells) {
    if (cell.games.length === 0) {
      cell.run = runs.find((r) => r.from < cell.b && r.to > cell.a)?.item
    }
  }
  return { cells, end }
}

/** How many cells to draw: the last one stands for the rest once the queue has run out. */
export function shownCells(cells: readonly Bucket[]): { count: number; ended: boolean } {
  const empty = (c: Bucket): boolean => c.games.length === 0 && !c.run && c.late.length === 0
  const cut = cells.findIndex((_, k) => cells.slice(k).every(empty))
  return cut < 0 ? { count: cells.length, ended: false } : { count: cut + 1, ended: true }
}

/** What a cell draws, for its inner width: covers, or one game with its name. */
export interface CellLook {
  /** A game's campaigns as one. */
  games: CellDrops[]
  /** The one game with room for its name. */
  one: CellDrops | PlanCampaign | undefined
  /** Week, one game: the larger cover. */
  solo: boolean
  shown: CellDrops[]
  /** The games counted instead of drawn. */
  more: number
}

export const coverSize = (
  mode: SpanMode,
  compact: boolean
): { w: number; h: number; gap: number } =>
  mode === 'week'
    ? { w: 22, h: 29, gap: 3 }
    : { w: compact ? 30 : 36, h: compact ? 40 : 48, gap: 6 }

/** The width inside one cell, from the width of the whole row. */
export const cellInner = (width: number, cells: number, mode: SpanMode, compact: boolean): number =>
  Math.floor((width - 18 - (cells - 1) * (compact ? 4 : 6)) / cells) -
  (compact ? 14 : mode === 'week' ? 18 : 20)

export function cellLook(cell: Bucket, mode: SpanMode, inner: number, compact: boolean): CellLook {
  const sorted = [...cell.games].sort((a, b) => a.at - b.at)
  const week = mode === 'week'
  const ordered = week
    ? [...sorted.filter((g) => g.whole), ...sorted.filter((g) => !g.whole)]
    : sorted
  const games: CellDrops[] = []
  for (const game of ordered) {
    const same = games.find((g) => g.game === game.game)
    if (same) same.got += game.got
    else games.push({ ...game })
  }
  const room = inner >= 118
  const one =
    games.length === 1 && room ? games[0] : games.length === 0 && room ? cell.run : undefined
  const solo = !one && week && (games.length || 1) === 1
  const { w, gap } = coverSize(mode, compact)
  const per = Math.max(1, Math.floor((inner + gap) / (w + gap)))
  const cap = per * (week && !(compact && cell.late.length > 0) ? 2 : 1)
  const few = games.length > cap
  const shown = few ? games.slice(0, cap - 1) : games
  return { games, one, solo, shown, more: few ? games.length - cap + 1 : 0 }
}

/** "4:28 PM", with its weekday on another day. */
export const spanClock = (now: number, minutes: number): string =>
  clockTime(now + minutes * MINUTE, now)
