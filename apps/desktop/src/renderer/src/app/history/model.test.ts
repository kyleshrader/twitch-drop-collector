import type { HistoryEntryView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { mergeHistory } from './merge'
import {
  barsOf,
  daysOf,
  onlyPlatform,
  splitByDay,
  takeDays,
  timePerGame,
  totalsOf,
  watchedOf
} from './model'

const at = (day: number, hour: number, minute = 0): number =>
  new Date(2026, 11, day, hour, minute).getTime()
const iso = (day: number, hour: number, minute = 0): string =>
  new Date(at(day, hour, minute)).toISOString()
const NOW = at(29, 14)

const watch = (id: string, game: string, from: number, to: number): HistoryEntryView => ({
  kind: 'watch',
  id,
  at: new Date(from).toISOString(),
  endedAt: new Date(to).toISOString(),
  minutes: (to - from) / 60_000,
  game,
  channelLogin: 'c',
  channelName: 'C'
})
const claim = (id: string, when: string): HistoryEntryView => ({
  kind: 'claim',
  id,
  at: when,
  game: 'Rust',
  campaignId: 'c',
  drop: id,
  rewards: []
})
const ended = (id: string, outcome: 'completed' | 'partial' | 'missed'): HistoryEntryView => ({
  kind: 'ended',
  id,
  at: iso(28, 18),
  game: 'Palia',
  campaignId: id,
  campaign: id,
  claimed: 1,
  total: 2,
  outcome,
  watchedMinutes: 0
})

const rows = mergeHistory({
  twitch: [
    watch('w1', 'Rust', at(28, 23), at(29, 1)),
    watch('w2', 'Apex', at(20, 10), at(20, 11)),
    claim('a', iso(29, 9)),
    ended('done', 'completed'),
    ended('part', 'partial'),
    { kind: 'app', id: 'u', at: iso(28, 9), event: 'updated', version: '2.0.0' }
  ],
  kick: [
    watch('w3', 'rust', at(29, 2), at(29, 5)),
    claim('b', iso(29, 10)),
    ended('gone', 'missed'),
    { kind: 'app', id: 'u2', at: iso(28, 9), event: 'updated', version: '2.0.0' }
  ]
})
const watched = watchedOf(rows)

describe('a history from one platform', () => {
  it('is told from what was recorded, ignoring changes that cover both', () => {
    const kick = mergeHistory({
      kick: [claim('a', iso(29, 9))],
      twitch: [{ kind: 'app', id: 'u', at: iso(28, 9), event: 'updated', version: '2.0.0' }]
    })
    expect(onlyPlatform(kick)).toBe('kick')
    expect(onlyPlatform(rows)).toBeUndefined()
    expect(onlyPlatform([])).toBeUndefined()
  })
})

describe('splitByDay', () => {
  it('shares a session across midnight by the time in each day', () => {
    expect(splitByDay(at(28, 23), at(29, 1), 120)).toEqual([
      { day: at(28, 0), minutes: 60 },
      { day: at(29, 0), minutes: 60 }
    ])
  })

  it('keeps a session inside one day whole', () => {
    expect(splitByDay(at(29, 2), at(29, 3), 60)).toEqual([{ day: at(29, 0), minutes: 60 }])
  })
})

describe('totals', () => {
  it('counts the range and platform, partly claimed campaigns as missed', () => {
    expect(totalsOf(rows, watched, '7d', 'both', NOW)).toEqual({
      drops: 2,
      minutes: 300,
      completed: 1,
      missed: 2
    })
    expect(totalsOf(rows, watched, '30d', 'twitch', NOW)).toEqual({
      drops: 1,
      minutes: 180,
      completed: 1,
      missed: 1
    })
  })
})

describe('bars', () => {
  it('are days, with a session across midnight in both', () => {
    const bars = barsOf('7d', watched, undefined, NOW)
    expect(bars).toHaveLength(7)
    expect(bars[5]!.minutes).toEqual({ twitch: 60, kick: 0 })
    expect(bars[6]!.minutes).toEqual({ twitch: 60, kick: 180 })
  })

  it('are weeks ending today for 90 days, the first one cut at the start', () => {
    const bars = barsOf('90d', watched, undefined, NOW)
    expect(bars).toHaveLength(13)
    expect(bars.at(-1)!.from).toBe(at(23, 0))
    expect(bars[0]!.from).toBe(new Date(2026, 9, 1).getTime())
  })

  it('are months since the history started for all time', () => {
    const bars = barsOf('all', watched, new Date(2026, 9, 14).getTime(), NOW)
    expect(bars.map((b) => new Date(b.from).getMonth())).toEqual([9, 10, 11])
    expect(bars[2]!.minutes).toEqual({ twitch: 180, kick: 180 })
  })
})

describe('time per game', () => {
  it('adds up both platforms under one game, most first', () => {
    expect(timePerGame(watched, '30d', 'both', NOW)).toEqual([
      { game: 'rust', minutes: { twitch: 120, kick: 180 } },
      { game: 'Apex', minutes: { twitch: 60, kick: 0 } }
    ])
  })
})

describe('the list', () => {
  const items = rows.map((row) => ({ row }))
  const all = { range: '30d', choice: 'both', kind: 'all', text: '', now: NOW } as const
  const textOf = ({ row }: (typeof items)[number]): string => row.id

  it('groups by day, newest first, counting each day’s drops', () => {
    const days = daysOf(items, all, textOf)
    expect(days.map((d) => [d.start, d.drops])).toEqual([
      [at(29, 0), 2],
      [at(28, 0), 0],
      [at(20, 0), 0]
    ])
  })

  it('leaves the app’s own events out when one platform is picked', () => {
    const ids = daysOf(items, { ...all, choice: 'kick' }, textOf).flatMap((d) =>
      d.items.map((i) => i.row.id)
    )
    expect(ids).toEqual(['b', 'w3', 'gone'])
  })

  it('narrows by kind and search', () => {
    const missed = daysOf(items, { ...all, kind: 'missed' }, textOf)
    expect(missed.flatMap((d) => d.items.map((i) => i.row.id)).sort()).toEqual(['gone', 'part'])
    expect(daysOf(items, { ...all, text: 'w2' }, textOf)).toHaveLength(1)
  })

  it('takes the first entries across days', () => {
    const taken = takeDays(daysOf(items, all, textOf), 4)
    expect(taken.reduce((sum, d) => sum + d.items.length, 0)).toBe(4)
  })
})
