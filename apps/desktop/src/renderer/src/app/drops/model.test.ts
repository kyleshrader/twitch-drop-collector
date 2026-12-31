import { describe, expect, it } from 'vitest'
import {
  dropsOf,
  groupByGame,
  leftOutOf,
  linkGroupsOf,
  rowsOf,
  slotStart,
  ticksOf,
  toLinkCount,
  type Row,
  type Side
} from './model'

const drop = (id: string, requiredMinutes: number, minutes = 0, claimed = false) => ({
  id,
  requiredMinutes,
  minutes,
  claimed
})
const campaign = (id: string, game: string, drops = [drop(`${id}1`, 60)]) =>
  ({ id, game, drops }) as never

const side = (platform: 'twitch' | 'kick', starts: [string, string, number][]): Side => ({
  platform,
  paused: false,
  miner: {
    campaigns: starts.map(([id, game]) => campaign(id, game)),
    queue: {
      pieces: [
        {
          entries: starts.map(([id, , at]) => ({
            campaignId: id,
            mined: true,
            needMinutes: 60,
            startsInMinutes: at,
            finishesInMinutes: at + 60
          }))
        }
      ]
    }
  } as never
})

const ids = (rows: Row[]): string[] => rows.map((r) => r.campaign.id)

describe('drops page', () => {
  it('counts a campaign’s drops together, never adding their minutes up', () => {
    const c = campaign('c', 'Rust', [
      drop('c', 180, 80),
      drop('a', 60, 60, true),
      drop('b', 120, 80)
    ])
    // 80 watched, 100 left, starting in 30.
    expect(dropsOf(c, 30, 130).map((d) => [d.drop.id, d.watched, d.needed, d.due])).toEqual([
      ['a', 60, 60, 0],
      ['b', 20, 60, 70],
      ['c', 0, 60, 130]
    ])
  })

  it('merges the platforms by start, and can keep a game’s campaigns together', () => {
    const rows = rowsOf([
      side('twitch', [
        ['a', 'Rust', 10],
        ['b', 'Palia', 70]
      ]),
      side('kick', [['c', 'Rust', 90]])
    ])
    expect(ids(rows)).toEqual(['a', 'b', 'c'])
    expect(ids(groupByGame(rows))).toEqual(['a', 'c', 'b'])
  })

  it('marks each hour after now, up to the edge', () => {
    const now = new Date(2026, 11, 29, 14, 6).getTime()
    const hours = ticksOf(0, now, 240, 800).map((t) => new Date(t).getHours())
    expect(hours).toEqual([15, 16, 17])
  })
})

const NOW = Date.parse('2026-12-29T14:00:00Z')
const lists = { groups: [], exclude: ['Palia'], added: [], skipOn: [], neverLink: [], sorted: [] }

const game = (id: string, name: string, drops: object[], extra: object = {}) => ({
  id,
  game: name,
  name: id,
  state: 'active',
  linked: false,
  badgesEmotes: false,
  startsAt: '2026-12-28T00:00:00Z',
  endsAt: '2027-01-05T00:00:00Z',
  drops,
  ...extra
})
const entry = (campaignId: string, extra: object) => ({
  campaignId,
  needMinutes: 60,
  progressesWith: [],
  mined: false,
  ...extra
})

const links: Side = {
  platform: 'twitch',
  paused: false,
  miner: {
    status: 'watching',
    campaigns: [
      game(
        'owed',
        'Hunt',
        [{ id: 'd', requiredMinutes: 60, minutes: 60, awaitsConnection: true }],
        { state: 'expired', claimUntil: '2026-12-30T00:00:00Z' }
      ),
      game('stuck', 'Arknights', [drop('s', 60)]),
      game('next', 'League', [drop('n', 60)]),
      game('out', 'Palia', [drop('p', 60)]),
      game('skipped', 'Warframe', [drop('w', 60)], { linked: true })
    ],
    queue: {
      pieces: [
        {
          entries: [
            entry('stuck', { notMined: 'noProgress' }),
            entry('next', { mined: true, startsInMinutes: 30 }),
            entry('skipped', { notMined: 'skipped' })
          ]
        }
      ],
      excluded: [{ entries: [entry('out', {})] }]
    }
  } as never
}

describe('linking and what’s left out', () => {
  it('sorts each game that isn’t linked into its group', () => {
    const groups = linkGroupsOf([links], lists, NOW)
    expect(groups.claims.map((e) => [e.game, e.until])).toEqual([
      ['Hunt', Date.parse('2026-12-30T00:00:00Z')]
    ])
    expect(groups.stuck.map((e) => e.game)).toEqual(['Arknights'])
    expect(groups.next.map((e) => [e.game, e.start])).toEqual([['League', 30]])
    expect(groups.skip.map((e) => [e.game, e.reason])).toEqual([['Palia', 'excluded']])
    // What can still be asked about: not the earned ones, nor those left out.
    expect(toLinkCount(groups)).toBe(2)
  })

  it('gives each left out campaign its reason', () => {
    expect(leftOutOf([links], lists).map((l) => [l.campaign.id, l.reason])).toEqual([
      ['skipped', 'skipped'],
      ['out', 'excluded']
    ])
  })

  it('says when a dragged row would start where it is held', () => {
    const rows = [
      { start: 0, entry: { needMinutes: 60, finishesInMinutes: 60 } },
      { start: 60, entry: { needMinutes: 30, finishesInMinutes: 90 } }
    ] as never
    expect(slotStart(rows, 10, 0)).toBe(10)
    expect(slotStart(rows, 10, 2)).toBeGreaterThan(10)
  })
})
