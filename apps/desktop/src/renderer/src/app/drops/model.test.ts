import { describe, expect, it } from 'vitest'
import { dropsOf, groupByGame, rowsOf, ticksOf, type Row, type Side } from './model'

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
