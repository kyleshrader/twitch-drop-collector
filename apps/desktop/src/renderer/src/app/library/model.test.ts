import { describe, expect, it } from 'vitest'
import type { PlatformCampaign } from '../platform'
import type { LibraryGame } from './library'
import { rowsOf, sectionsOf, type RowSources } from './model'

const NOW = Date.parse('2026-12-29T14:00:00Z')
const later = (hours: number): string => new Date(NOW + hours * 3_600_000).toISOString()

const campaign = (game: string, hours: number, more: Partial<PlatformCampaign> = {}) =>
  ({
    platform: 'twitch',
    id: game,
    name: `${game} drops`,
    game,
    state: 'active',
    linked: true,
    badgesEmotes: false,
    startsAt: later(-48),
    endsAt: later(hours),
    drops: [],
    ...more
  }) as PlatformCampaign

const game = (name: string, campaigns: PlatformCampaign[]): LibraryGame => ({
  id: name,
  key: name.toLowerCase(),
  name,
  on: {},
  campaigns,
  seen: campaigns.length
})

const GAMES = [
  game('Rust', [campaign('Rust', 200)]),
  game('Palia', [campaign('Palia', 3, { linked: false })]),
  game('Apex', [campaign('Apex', 100)]),
  game('Skip', [campaign('Skip', 2)]),
  game('Idle', [campaign('Idle', -5, { state: 'expired' })])
]

const from: RowSources = {
  lists: {
    groups: [{ id: 'must', name: 'Must have', games: ['Rust', 'Apex'] }],
    exclude: ['Skip'],
    added: [],
    skipOn: [],
    neverLink: [],
    sorted: []
  },
  seenByGame: {},
  received: new Map([['rust', 4]]),
  watched: new Map(),
  now: NOW
}

const read = (grouping: Parameters<typeof sectionsOf>[1]) =>
  sectionsOf(rowsOf(GAMES, from), grouping, from.lists, NOW).map((s) => [
    s.key,
    s.rows.map((r) => r.name)
  ])

describe('Library headings', () => {
  it('puts the groups first, in their own order, then Not set and Excluded', () => {
    expect(read('priority')).toEqual([
      ['must', ['Rust', 'Apex']],
      ['notSet', ['Idle', 'Palia']],
      ['excluded', ['Skip']]
    ])
  })

  it('sorts by the running campaign that ends first, without the excluded games', () => {
    expect(read('ending')).toEqual([
      ['next24', ['Palia']],
      ['thisWeek', ['Apex']],
      ['later', ['Rust']],
      ['nothing', ['Idle']]
    ])
  })

  it('separates the games whose campaigns need linking', () => {
    expect(read('linked')[0]).toEqual(['notLinked', ['Palia']])
  })

  it('puts games never seen last under Recently seen', () => {
    const rows = rowsOf([...GAMES, game('Factorio', [])], from)
    const sections = sectionsOf(rows, 'seen', from.lists, NOW)
    expect(sections.at(-1)).toMatchObject({ key: 'unseen', rows: [{ name: 'Factorio' }] })
    expect(sections.map((s) => s.key)).not.toContain('earlier')
  })

  it('counts one platform only when it is chosen', () => {
    expect(rowsOf(GAMES, from, 'kick')).toEqual([])
    expect(rowsOf(GAMES, from, 'twitch')).toHaveLength(5)
  })
})
