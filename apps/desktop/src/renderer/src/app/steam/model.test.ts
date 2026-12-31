import type { GamePlatforms, SteamGame } from '@tdc/ipc-contract'
import { describe, expect, it, vi } from 'vitest'
import { gamesOf } from '../library/library'
import { EXCLUDED, NOT_SET, type Lists } from '../lists'
import { steamArt } from './art'
import {
  addToOptions,
  allTicked,
  inFilter,
  isTicked,
  searched,
  steamRows,
  tickAll,
  tickedNames,
  type Choices
} from './model'
import { askPlatforms } from './platforms'
import { strings } from './strings'

const lists: Lists = {
  groups: [{ id: 'a', name: 'Must have', games: ['Rust'] }],
  exclude: ['Palia'],
  added: ['Hunt'],
  skipOn: [],
  neverLink: [],
  sorted: []
}
const steam: SteamGame[] = [
  { appId: 1, name: 'Rust', minutes: 24600 },
  { appId: 2, name: 'Warframe™', minutes: 90 },
  { appId: 3, name: 'Palia', minutes: 45 },
  { appId: 4, name: 'Hunt', minutes: 0 }
]
const rows = steamRows(steam, {
  library: gamesOf([], { listed: ['Rust'] }),
  known: { kick: new Map([['warframe', { id: 'k1', boxArtUrl: 'https://kick/w' }]]) },
  seen: { kick: { k1: 3 } },
  lists
})
const none: Choices = new Map()

describe('the Steam games listed', () => {
  it('keeps the order, with each one’s cover, campaigns and place', () => {
    expect(rows.map((r) => [r.name, r.campaigns, r.place, r.placeName])).toEqual([
      ['Rust', 0, 'a', 'Must have'],
      ['Warframe', 3, NOT_SET, undefined],
      ['Palia', 0, EXCLUDED, 'Excluded'],
      ['Hunt', 0, NOT_SET, undefined]
    ])
    expect(rows[1]?.cover).toBe('https://kick/w')
    expect(rows[3]?.cover).toContain('/4/library_600x900.jpg')
  })

  it('ticks the games in no group, unless the user says otherwise', () => {
    expect(rows.map((r) => isTicked(r, none))).toEqual([false, true, false, true])
    expect(tickedNames(rows, none)).toEqual(['Warframe', 'Hunt'])
    expect(
      tickedNames(
        rows,
        new Map([
          [1, true],
          [2, false]
        ])
      )
    ).toEqual(['Rust', 'Hunt'])
    expect(tickedNames([...rows, rows[1]!], none)).toEqual(['Warframe', 'Hunt'])
  })

  it('leaves the games in a group or excluded out of Select all', () => {
    const off = tickAll(rows, new Map([[1, true]]), false)
    expect(tickedNames(rows, off)).toEqual([])
    const on = tickAll(rows, off, true)
    expect(tickedNames(rows, on)).toEqual(['Warframe', 'Hunt'])
    expect([allTicked(rows, off), allTicked(rows, on)]).toEqual([false, true])
    expect(allTicked([rows[0]!], none)).toBe(false)
  })

  it('filters by campaigns and searches by name', () => {
    expect(inFilter(rows, 'all')).toHaveLength(4)
    expect(inFilter(rows, 'had').map((r) => r.name)).toEqual(['Warframe'])
    expect(searched(rows, ' UN ').map((r) => r.name)).toEqual(['Hunt'])
  })

  it('offers Steam’s group until there is one, before Not set', () => {
    expect(addToOptions(lists).map((o) => o.id)).toEqual(['a', 'steam', NOT_SET])
    const made = { ...lists, groups: [{ id: 'steam', name: 'Mine', games: [] }, ...lists.groups] }
    expect(addToOptions(made).map((o) => o.name)).toEqual(['Mine', 'Must have', 'Not set'])
  })

  it('says how long each was played', () => {
    expect([0, 0.5, 45, 90, 24600].map(strings.played)).toEqual([
      'Not played',
      '1 min played',
      '45 min played',
      '1 h played',
      '410 h played'
    ])
  })

  it('has Steam’s art by name', () => {
    expect(steamArt(steam).get('warframe')).toContain('/2/')
  })
})

describe('where games are', () => {
  it('is asked 20 at a time, once a name, and again only after a failure', async () => {
    const names = Array.from({ length: 45 }, (_, i) => `Game ${i}`)
    const ask = vi.fn((games: string[]): Promise<GamePlatforms[]> => {
      if (games.includes('Game 40')) return Promise.reject(new Error('offline'))
      return Promise.resolve(games.map((game) => ({ game, twitch: true })))
    })
    const failed = new Set<string>()
    await askPlatforms(names, failed, ask)
    expect(ask.mock.calls.map(([games]) => games.length)).toEqual([20, 20, 5])
    await askPlatforms(names, failed, ask)
    expect(ask).toHaveBeenCalledTimes(3)
    // Opened again.
    await askPlatforms(names, new Set(), ask)
    expect(ask.mock.calls[3]?.[0]).toEqual(names.slice(40))
  })
})
