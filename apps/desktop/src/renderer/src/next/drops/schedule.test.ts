import type { CampaignView, DropView, MinerView, QueueEntryView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import type { Source } from './shelves'
import { dropsWithin, lanesOf, marksOf, ticksOf } from './schedule'

const NOW = new Date(2026, 11, 29, 16, 20).getTime()
const inMinutes = (m: number): string => new Date(NOW + m * 60_000).toISOString()

const drop = (name: string, requiredMinutes: number, minutes = 0): DropView => ({
  id: name,
  name,
  minutes,
  requiredMinutes,
  claimed: false,
  awaitsConnection: false,
  rewards: [],
  startsAt: inMinutes(-60),
  endsAt: inMinutes(9999)
})
const campaign = (id: string, game: string, drops: DropView[], ends = 9999): CampaignView => ({
  id,
  name: id,
  game,
  gameId: game,
  state: 'active',
  linked: true,
  startsAt: inMinutes(-60),
  endsAt: inMinutes(ends),
  allowListed: false,
  allowedChannels: [],
  badgesEmotes: false,
  drops
})
const entry = (
  campaignId: string,
  start: number,
  finish: number,
  more: Partial<QueueEntryView> = {}
): QueueEntryView => ({
  campaignId,
  needMinutes: finish - start,
  startsInMinutes: start,
  finishesInMinutes: finish,
  isNew: false,
  mined: true,
  progressesWith: [],
  ...more
})
const source = (campaigns: CampaignView[], entries: QueueEntryView[], currentNeed = 0): Source => ({
  platform: 'twitch',
  signedIn: true,
  miner: {
    status: 'watching',
    wanted: [],
    channels: [],
    campaigns,
    ...(currentNeed ? { active: { campaignId: campaigns[0]!.id, campaign: '', game: '' } } : {}),
    queue: {
      order: [],
      currentNeedMinutes: currentNeed,
      excluded: [],
      pieces: entries.map((e) => ({
        key: e.campaignId,
        game: '',
        list: 'priority',
        split: false,
        focus: false,
        entries: [e]
      }))
    }
  } satisfies MinerView
})
const blocks = (s: Source): ReturnType<typeof lanesOf>[number]['blocks'] =>
  lanesOf([s], NOW)[0]!.blocks

describe('Up next timeline', () => {
  it('starts with what is being collected, then the queue in order', () => {
    const s = source(
      [
        campaign('now', 'Rust', [drop('a', 60, 40), drop('b', 120, 40)]),
        campaign('next', 'Palia', [drop('c', 30)])
      ],
      [entry('next', 80, 110)],
      80
    )
    expect(blocks(s).map((b) => [b.name, b.start, b.end, b.current])).toEqual([
      ['Rust', 0, 80, true],
      ['Palia', 80, 110, false]
    ])
    expect(blocks(s).map((b) => b.drops)).toEqual([
      [
        { name: 'a', at: 20 },
        { name: 'b', at: 80 }
      ],
      [{ name: 'c', at: 110 }]
    ])
    expect(dropsWithin(lanesOf([s], NOW), 100)).toBe(2)
  })

  it('puts drops that follow each other in turn', () => {
    const s = source([campaign('x', 'Rust', [drop('a', 60), drop('b', 60)])], [entry('x', 0, 120)])
    expect(blocks(s)[0]!.drops.map((d) => d.at)).toEqual([60, 120])
  })

  it('joins campaigns of one game, and ones that finish along the way', () => {
    const s = source(
      ['r1', 'r2', 'p', 'r3'].map((id) => campaign(id, id === 'p' ? 'Palia' : 'Rust', [])),
      [
        entry('r1', 0, 60),
        entry('r2', 60, 90),
        entry('p', 90, 120),
        entry('r3', 120, 120, { needMinutes: 60 })
      ]
    )
    expect(blocks(s).map((b) => [b.name, b.campaigns.map((c) => c.id), b.end])).toEqual([
      ['Rust', ['r1', 'r2', 'r3'], 120],
      ['Palia', ['p'], 120]
    ])
  })

  it('says how much too soon a campaign ends, without the drops it will miss', () => {
    const s = source(
      [campaign('x', 'Rust', [drop('a', 60), drop('b', 120)], 95)],
      [entry('x', 0, 120, { warning: { savedAtTop: false } })]
    )
    expect(blocks(s)[0]).toMatchObject({ late: { at: 95, by: 25 }, drops: [{ name: 'a' }] })
  })

  it('does not call the last few minutes too soon', () => {
    const s = source([campaign('x', 'Rust', [drop('a', 60)], 58)], [], 60)
    expect(blocks(s)[0]!.late).toBeUndefined()
    expect(blocks(s)[0]!.drops).toHaveLength(1)
  })

  it('leaves out games that are not collected', () => {
    const s = source(
      [campaign('x', 'Rust', [])],
      [{ campaignId: 'x', needMinutes: 60, isNew: false, mined: false, progressesWith: [] }]
    )
    expect(blocks(s)).toEqual([])
  })

  it('joins marks too close to tell apart', () => {
    const s = source(
      [campaign('x', 'Rust', [drop('a', 60), drop('b', 62), drop('c', 120)])],
      [entry('x', 0, 120)]
    )
    expect(marksOf(lanesOf([s], NOW)[0]!, 480).map((m) => m.names)).toEqual([['a', 'b'], ['c']])
  })

  it('puts the hours and days where the clock has them', () => {
    // Tomorrow would sit against "Now", so the week starts at the 31st.
    const hours = (range: '8h' | '24h'): number[] =>
      ticksOf(range, NOW).map((at) => new Date(at).getHours())
    expect(hours('8h')).toEqual([17, 18, 19, 20, 21, 22, 23, 0])
    expect(hours('24h')).toEqual([18, 21, 0, 3, 6, 9, 12, 15])
    expect(ticksOf('week', NOW).map((at) => new Date(at).getDate())).toEqual([31, 1, 2, 3, 4, 5])
  })
})
