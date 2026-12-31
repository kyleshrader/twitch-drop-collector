import { describe, expect, it } from 'vitest'
import type { Lists } from './lists'
import { markSorted, newGames, unsorted, type CampaignRecord } from './new-games'

const lists: Lists = {
  groups: [{ id: 'a', name: 'Must have', games: ['Apex'] }],
  exclude: [],
  added: [],
  skipOn: [],
  neverLink: [],
  sorted: []
}
const NOW = Date.parse('2026-12-30T12:00:00Z')

const record = (
  game: string,
  seen: string | undefined,
  more: Partial<CampaignRecord> = {}
): CampaignRecord => ({
  platform: 'twitch',
  id: `${game}-${seen}`,
  name: game,
  game,
  gameId: game,
  state: 'active',
  linked: true,
  startsAt: '2026-12-20T00:00:00Z',
  endsAt: '2027-01-05T00:00:00Z',
  allowListed: false,
  allowedChannels: [],
  badgesEmotes: false,
  drops: [],
  ...(seen ? { firstSeenAt: seen } : {}),
  ...more
})

describe('new games', () => {
  const records = [
    record('Rust', '2026-12-28T00:00:00Z'),
    record('rust', '2026-12-29T00:00:00Z', { platform: 'kick' }),
    record('Apex', '2026-12-30T00:00:00Z'),
    // First seen long ago: a second platform doesn't make it new again.
    record('Hunt', '2026-11-01T00:00:00Z', { archived: true }),
    record('Hunt', '2026-12-29T00:00:00Z', { platform: 'kick' }),
    record('Old', undefined)
  ]

  it('are those whose first campaign came in the last 7 days, newest first', () => {
    const games = newGames(records, lists, NOW)
    expect(games.map((g) => [g.game, g.sorted])).toEqual([
      ['Apex', true],
      ['Rust', false]
    ])
    expect(games[1]).toMatchObject({
      since: '2026-12-28T00:00:00.000Z',
      platforms: ['twitch', 'kick']
    })
  })

  it('leave those to sort once a place is chosen, Not set included', () => {
    const chosen = markSorted(lists, ['RUST'], '2026-12-30T11:00:00Z')
    expect(unsorted(records, chosen, NOW)).toEqual([])
    expect(newGames(records, chosen, NOW)[1]?.sortedAt).toBe('2026-12-30T11:00:00Z')
  })
})
