import { describe, expect, it } from 'vitest'
import { EXCLUDED, NOT_SET, placeOf, setCollectedOn, isCollectedOn, type Lists } from '../lists'
import type { PlatformCampaign } from '../platform'
import {
  dropGame,
  dropGroup,
  gamesOf,
  nudge,
  runningNotSet,
  searchPicks,
  sectionsOf
} from './model'

const NOW = Date.parse('2026-12-29T14:00:00Z')

const campaign = (
  id: string,
  game: string,
  platform: 'twitch' | 'kick',
  days: number,
  state: 'active' | 'expired' = 'active'
): PlatformCampaign => ({
  id,
  platform,
  name: id,
  game,
  gameId: `g-${game}`,
  state,
  linked: true,
  startsAt: new Date(NOW - 86_400_000).toISOString(),
  endsAt: new Date(NOW + days * 86_400_000).toISOString(),
  allowListed: false,
  allowedChannels: [],
  badgesEmotes: false,
  drops: []
})

const lists: Lists = {
  groups: [
    { id: 'a', name: 'Must have', games: ['Rust', 'Apex'] },
    { id: 'b', name: 'Later', games: ['Hunt'] }
  ],
  exclude: ['Roblox'],
  added: [],
  skipOn: []
}

const games = gamesOf(
  [
    campaign('1', 'Rust', 'twitch', 3),
    campaign('2', 'Rust', 'kick', 1),
    campaign('old', 'Rust', 'twitch', -5, 'expired'),
    campaign('3', 'Anno', 'kick', 6),
    campaign('4', 'Wow', 'twitch', 2),
    campaign('5', 'Caliber', 'twitch', -2, 'expired')
  ],
  ['Rust', 'Apex', 'Hunt', 'Roblox'],
  { games: {}, seen: { twitch: { 'g-Rust': 6 } } },
  NOW
)

describe('games', () => {
  it('counts campaigns by platform and finds the soonest end of the running ones', () => {
    const rust = games.get('rust')!
    expect(rust.seen).toEqual({ twitch: 6, kick: 1 })
    expect(rust.running).toEqual({ twitch: true, kick: true })
    expect(rust.endsAt).toBe(NOW + 86_400_000)
    expect(games.get('caliber')!.endsAt).toBeUndefined()
  })

  it('puts the unranked ones in Not set by name', () => {
    const sections = sectionsOf(lists, games)
    expect(sections.map((s) => s.id)).toEqual(['a', 'b', NOT_SET, EXCLUDED])
    expect(sections[2]!.games.map((g) => g.name)).toEqual(['Anno', 'Caliber', 'Wow'])
  })

  it('offers what runs now outside the groups, soonest to end first', () => {
    expect(runningNotSet(lists, games).map((p) => [p.game.name, p.on])).toEqual([
      ['Wow', ['twitch']],
      ['Anno', ['kick']]
    ])
  })

  it('searches the app’s games and the platforms’, without the ranked and excluded', () => {
    const picks = searchPicks(
      lists,
      games,
      { twitch: [{ id: '9', name: 'Anno Mutationem' }], kick: [{ id: '8', name: 'ANNO' }] },
      'anno'
    )
    expect(picks.map((p) => [p.game.name, p.on])).toEqual([
      ['Anno', ['kick']],
      ['Anno Mutationem', ['twitch']]
    ])
    expect(searchPicks(lists, games, {}, 'ru')).toEqual([])
  })
})

describe('moves', () => {
  it('drops a game at a place in a group', () => {
    const [first] = sectionsOf(lists, games)
    expect(dropGame(lists, 'Hunt', first!, 1).groups[0]!.games).toEqual(['Rust', 'Hunt', 'Apex'])
    expect(dropGame(lists, 'Rust', first!, 2).groups[0]!.games).toEqual(['Apex', 'Rust'])
    expect(dropGame(lists, 'Rust', first!, 1)).toEqual(lists)
  })

  it('drops a group after one below it and before one above', () => {
    expect(dropGroup(lists, 'a', 'b').groups.map((g) => g.id)).toEqual(['b', 'a'])
    expect(dropGroup(lists, 'b', 'a').groups.map((g) => g.id)).toEqual(['b', 'a'])
  })

  it('steps by keyboard through the groups, Not set and Excluded', () => {
    const down = nudge(lists, 'Hunt', 1)!
    expect(placeOf(down, 'Hunt')).toBe(NOT_SET)
    expect(placeOf(nudge(down, 'Hunt', 1)!, 'Hunt')).toBe(EXCLUDED)
    expect(placeOf(nudge(down, 'Hunt', -1)!, 'Hunt')).toBe('b')
    expect(nudge(lists, 'Rust', -1)).toBeUndefined()
    expect(nudge(lists, 'Roblox', 1)).toBeUndefined()
  })

  it('switches either platform off, both too, and keeps the game’s place', () => {
    const off = setCollectedOn(lists, 'Rust', 'kick', false)
    const both = setCollectedOn(off, 'Rust', 'twitch', false)
    expect(isCollectedOn(both, 'Rust', 'kick')).toBe(false)
    expect(isCollectedOn(both, 'Rust', 'twitch')).toBe(false)
    expect(placeOf(both, 'Rust')).toBe('a')
  })
})
