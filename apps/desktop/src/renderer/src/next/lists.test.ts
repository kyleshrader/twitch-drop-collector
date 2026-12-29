import { describe, expect, it } from 'vitest'
import {
  collectedOn,
  collectOn,
  EXCLUDED,
  NOT_SET,
  placeOf,
  putGame,
  putGroup,
  ranksOf,
  removeGroup,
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
  onlyOn: []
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

it('a game can be collected on one platform only', () => {
  const kickOnly = collectOn(lists, 'Rust', 'kick')
  expect(collectedOn(kickOnly, 'rust')).toBe('kick')
  expect(collectOn(kickOnly, 'Rust', 'both').onlyOn).toEqual([])
})
