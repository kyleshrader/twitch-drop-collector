import { describe, expect, it } from 'vitest'
import {
  EXCLUDED,
  isCollectedOn,
  LIST_LIMIT,
  NOT_SET,
  placeOf,
  putGame,
  putGames,
  putGroup,
  ranksOf,
  removeGroup,
  restoreGames,
  restoreGroup,
  setCollectedOn,
  stepGame,
  stepGroup,
  type Lists
} from './lists'

const lists: Lists = {
  groups: [
    { id: 'a', name: 'Must have', games: ['Rust', 'Apex', 'Dota 2'] },
    { id: 'b', name: 'Trying out', games: ['Hunt'] },
    { id: 'c', name: 'MMOs', games: [] }
  ],
  exclude: ['Palia'],
  added: [],
  skipOn: [],
  neverLink: [],
  sorted: []
}
const games = (l: Lists | undefined): string[][] | undefined => l?.groups.map((g) => g.games)

describe('games in groups', () => {
  it('says where a game is, whatever the spelling, and its number across groups', () => {
    expect(placeOf(lists, 'RUST')).toBe('a')
    expect(placeOf(lists, 'Palia')).toBe(EXCLUDED)
    expect(placeOf(lists, 'Albion')).toBe(NOT_SET)
    expect([...ranksOf(lists).values()]).toEqual([1, 2, 3, 4])
  })

  it('moves a game between groups, to a place in one, and out of them', () => {
    expect(games(putGame(lists, 'Hunt', 'a', 'Apex'))).toEqual([
      ['Rust', 'Hunt', 'Apex', 'Dota 2'],
      [],
      []
    ])
    expect(putGame(lists, 'Rust', EXCLUDED).exclude).toEqual(['Palia', 'Rust'])
    expect(putGame(lists, 'Palia', 'c')).toMatchObject({ exclude: [] })
    expect(games(putGame(lists, 'Hunt', NOT_SET))?.[1]).toEqual([])
    expect(putGame(lists, 'Rust', 'a', 'Rust')).toBe(lists)
  })

  it('steps through a group and on into the next one', () => {
    expect(games(stepGame(lists, 'Apex', -1))?.[0]).toEqual(['Apex', 'Rust', 'Dota 2'])
    expect(games(stepGame(lists, 'Rust', 1))?.[0]).toEqual(['Apex', 'Rust', 'Dota 2'])
    expect(games(stepGame(lists, 'Apex', 1))?.[0]).toEqual(['Rust', 'Dota 2', 'Apex'])
    expect(games(stepGame(lists, 'Dota 2', 1))).toEqual([['Rust', 'Apex'], ['Dota 2', 'Hunt'], []])
    expect(games(stepGame(lists, 'Hunt', -1))?.[0]).toEqual(['Rust', 'Apex', 'Dota 2', 'Hunt'])
    expect(stepGame(lists, 'Rust', -1)).toBeUndefined()
    expect(stepGame(lists, 'Albion', 1)).toBeUndefined()
  })
})

describe('groups', () => {
  const ids = (l: Lists | undefined): string[] | undefined => l?.groups.map((g) => g.id)
  it('moves and removes them', () => {
    expect(ids(putGroup(lists, 'c', 'a'))).toEqual(['c', 'a', 'b'])
    expect(ids(putGroup(lists, 'a', undefined))).toEqual(['b', 'c', 'a'])
    expect(ids(stepGroup(lists, 'a', 1))).toEqual(['b', 'a', 'c'])
    expect(ids(stepGroup(lists, 'c', -1))).toEqual(['a', 'c', 'b'])
    expect(stepGroup(lists, 'c', 1)).toBeUndefined()
    expect(placeOf(removeGroup(lists, 'b'), 'Hunt')).toBe(NOT_SET)
  })
})

it('turns each platform on and off for a game, both included, without moving it', () => {
  const on = (l: Lists): boolean[] => [
    isCollectedOn(l, 'RUST', 'twitch'),
    isCollectedOn(l, 'RUST', 'kick')
  ]
  const kickOnly = setCollectedOn(lists, 'Rust', 'twitch', false)
  expect(on(kickOnly)).toEqual([false, true])
  const neither = setCollectedOn(kickOnly, 'rust', 'kick', false)
  expect(on(neither)).toEqual([false, false])
  expect(placeOf(neither, 'Rust')).toBe('a')
  expect(neither.groups).toEqual(lists.groups)
  expect(on(setCollectedOn(neither, 'RUST', 'twitch', true))).toEqual([true, false])
  expect(isCollectedOn(neither, 'Apex', 'kick')).toBe(true)
  // Nothing to change: the same lists, so nothing is saved.
  expect(setCollectedOn(kickOnly, 'RUST', 'twitch', false)).toBe(kickOnly)
  expect(setCollectedOn(lists, 'Rust', 'kick', true)).toBe(lists)
})

describe('games without a group', () => {
  it('stay in `added` until they’re put somewhere', () => {
    const unset = putGame(lists, 'Rust', NOT_SET)
    expect(unset.added).toEqual(['Rust'])
    expect(putGame(unset, 'RUST', NOT_SET).added).toEqual(['RUST'])
    expect(putGame(unset, 'Rust', 'a').added).toEqual([])
    expect(putGame(unset, 'Rust', EXCLUDED).added).toEqual([])
  })

  it('include a removed group’s games', () => {
    const removed = removeGroup({ ...lists, added: ['Hunt'] }, 'a')
    expect(removed.added).toEqual(['Rust', 'Apex', 'Dota 2', 'Hunt'])
  })
})

describe('many games at once', () => {
  const many = (n: number, of = 'Game'): string[] =>
    Array.from({ length: n }, (_, i) => `${of} ${i}`)

  it('go into a group in order, leaving where they were', () => {
    const put = putGames(lists, ['Palia', 'Hunt', 'New', 'new'], 'a')
    expect(games(put)).toEqual([['Rust', 'Apex', 'Dota 2', 'Palia', 'Hunt', 'New'], [], []])
    expect(put.exclude).toEqual([])
  })

  it('make the group last when it isn’t there yet', () => {
    const put = putGames(lists, ['Rust'], 'steam', 'My Steam Games')
    expect(put.groups.at(-1)).toEqual({ id: 'steam', name: 'My Steam Games', games: ['Rust'] })
    expect(put.groups[0]?.games).toEqual(['Apex', 'Dota 2'])
    expect(putGames(lists, ['Rust'], 'gone')).toBe(lists)
  })

  it('go into `added` for Not set', () => {
    const put = putGames(lists, ['Rust', 'Palia', 'New'], NOT_SET)
    expect(put.added).toEqual(['Rust', 'Palia', 'New'])
    expect(placeOf(put, 'Rust')).toBe(NOT_SET)
    expect(put.exclude).toEqual([])
  })

  it('stop at the limit, keeping the first and moving no others', () => {
    for (const place of ['a', NOT_SET]) {
      const put = putGames(lists, [...many(20_000), 'Hunt'], place)
      const target = place === NOT_SET ? put.added : put.groups[0]!.games
      expect(target).toHaveLength(LIST_LIMIT)
      expect(target).toContain('Game 0')
      expect(target).not.toContain('Game 5000')
      expect(placeOf(put, 'Hunt')).toBe('b')
    }
  })

  it('don’t lose anyone from a full place', () => {
    const full = { ...lists, added: many(LIST_LIMIT, 'Old') }
    expect(putGames(full, ['Rust'], NOT_SET)).toBe(full)
    expect(putGames(full, ['Old 1', 'Rust'], NOT_SET).added).toEqual(full.added)
  })
})

describe('choosing a place', () => {
  const at = '2026-12-30T12:00:00.000Z'

  it('marks the game sorted, also when it’s left in Not set', () => {
    expect(putGame(lists, 'Albion', NOT_SET, undefined, at).sorted).toEqual([
      { game: 'Albion', at }
    ])
    const twice = putGames(putGame(lists, 'Rust', 'b', undefined, at), ['rust'], 'c', '', at)
    expect(twice.sorted).toEqual([{ game: 'rust', at }])
  })

  it('can be undone without undoing what changed since', () => {
    const moved = putGame(lists, 'Apex', EXCLUDED, undefined, at)
    const meanwhile = putGame(moved, 'Hunt', 'c', undefined, at)
    const undone = restoreGames(meanwhile, lists, ['Apex'])
    expect(games(undone)).toEqual([['Rust', 'Apex', 'Dota 2'], [], ['Hunt']])
    expect(undone.exclude).toEqual(['Palia'])
    expect(undone.sorted).toEqual([{ game: 'Hunt', at }])
  })

  it('puts a deleted group back with its games in order', () => {
    const before = { ...lists, added: ['Albion'] }
    const removed = removeGroup(before, 'a')
    expect(removed.added).toEqual(['Rust', 'Apex', 'Dota 2', 'Albion'])
    expect(restoreGroup(removed, before, 'a')).toEqual(before)
  })
})
