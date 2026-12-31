import { describe, expect, it } from 'vitest'
import { newGames, wontFinish } from './notices'

const NOW = Date.parse('2026-12-29T14:00:00Z')
const miner = {
  campaigns: [
    {
      id: 'c',
      name: 'Cozy Harvest',
      game: 'Palia',
      state: 'upcoming',
      startsAt: '2027-01-02T09:00:00Z',
      endsAt: '2026-12-29T19:00:00Z'
    }
  ],
  queue: {
    pieces: [
      {
        entries: [
          {
            campaignId: 'c',
            needMinutes: 180,
            startsInMinutes: 161,
            warning: { savedAtTop: true, moveAbove: { campaignId: 'o', game: 'Overwatch' } }
          }
        ]
      }
    ]
  }
} as never
const lists = { groups: [], exclude: [], added: [], skipOn: [] }
const DAY = 86_400_000
const ago = (days: number): string => new Date(NOW - days * DAY).toISOString()
const campaign = (game: string, id: string, days: number) => ({
  id,
  name: `${game} ${id}`,
  game,
  state: 'active',
  startsAt: ago(days),
  firstSeenAt: ago(days)
})
const record = (platform: 'twitch' | 'kick', campaigns: unknown[]) => ({
  platform,
  miner: { campaigns } as never,
  history: { startedAt: ago(30), runningAtStart: 1, entries: [] }
})

describe('notifications', () => {
  it('says how long after it starts a late campaign ends', () => {
    expect(wontFinish('kick', miner, NOW)).toMatchObject([
      { game: 'Palia', endsAfterStart: 139, moveAbove: { game: 'Overwatch' } }
    ])
  })

  it('lists a game found this week once, with both platforms, until it has a group', () => {
    const records = [
      record('twitch', [campaign('Palia', 'a', 3)]),
      record('kick', [campaign('Palia', 'b', 1)])
    ]
    expect(newGames(records, lists, NOW)).toMatchObject([
      { game: 'Palia', platforms: ['twitch', 'kick'], campaign: 'Palia a' }
    ])
    expect(newGames(records, { ...lists, exclude: ['palia'] }, NOW)).toEqual([])
  })

  it('leaves out games from the first day of use, and ones older than a week', () => {
    const records = [
      record('twitch', [campaign('Rust', 'a', 30), campaign('Eve', 'b', 8)]),
      // Seen on Kick this week, but on Twitch since the first day.
      record('kick', [campaign('Rust', 'c', 1)])
    ]
    expect(newGames(records, lists, NOW)).toEqual([])
  })
})
