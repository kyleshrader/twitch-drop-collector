import { describe, expect, it } from 'vitest'
import { buckets, cellLook, planOf, shownCells, spanCells, type PlanItem } from './span'

// Tue Dec 29 2026, 2:06 PM, as the design's sample data.
const NOW = new Date(2026, 11, 29, 14, 6).getTime()
const DAY = 1440

const item = (id: string, dues: number[], more: Partial<PlanItem> = {}): PlanItem => ({
  id,
  game: id,
  campaign: `${id} drops`,
  imageUrl: undefined,
  priority: false,
  start: 0,
  end: 30 * DAY,
  dues,
  total: dues.length,
  ...more
})

describe('the cells', () => {
  it('are five parts of the day from the current one', () => {
    expect(spanCells('day', NOW).map((c) => c.name)).toEqual([
      'This afternoon',
      'Tonight',
      'Overnight',
      'Tomorrow morning',
      'Tomorrow afternoon'
    ])
    expect(spanCells('day', NOW).map((c) => c.short)).toEqual([
      'Afternoon',
      'Tonight',
      'Overnight',
      'Morning',
      'Afternoon'
    ])
    expect(spanCells('day', NOW)[0]!.long).toBe('This afternoon, until 6 PM')
    expect(spanCells('day', NOW)[1]!.long).toBe('Tonight, 6 PM to midnight')
    expect(spanCells('day', NOW)[0]!.b).toBe(234)
  })

  it('start in the evening with Tonight and end with Tomorrow evening', () => {
    const names = spanCells('day', new Date(2026, 11, 29, 19).getTime()).map((c) => c.name)
    expect(names).toEqual([
      'Tonight',
      'Overnight',
      'Tomorrow morning',
      'Tomorrow afternoon',
      'Tomorrow evening'
    ])
  })

  it('are seven days from today', () => {
    const cells = spanCells('week', NOW)
    expect(cells.map((c) => c.name)).toEqual(['Today', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'])
    expect(cells[1]!.long).toBe('Wednesday, December 30')
    expect(cells[0]!.b).toBe(594)
  })
})

describe('the walk through the queue', () => {
  const day = spanCells('day', NOW)

  it('puts each drop in the cell its due time is in', () => {
    const { cells, end } = buckets([item('a', [22, 82]), item('b', [300])], day)
    expect(cells.map((c) => c.drops)).toEqual([2, 1, 0, 0, 0])
    expect(cells[0]!.games[0]).toMatchObject({ id: 'a', got: 2, at: 82, whole: true, total: 2 })
    expect(end).toBe(300)
  })

  it('counts a campaign that ends first as late in the cell it ends in', () => {
    const { cells } = buckets([item('a', [100, 400], { end: 250 })], day)
    expect(cells[0]!.drops).toBe(1)
    expect(cells[0]!.games[0]!.whole).toBe(false)
    expect(cells[1]!.late).toMatchObject([{ id: 'a', miss: 1, of: 2 }])
  })

  it('shows a campaign running through a cell without a drop', () => {
    const { cells } = buckets([item('a', [60, 2000])], day)
    expect(cells[1]!.run?.id).toBe('a')
    expect(cells[1]!.games).toEqual([])
  })

  it('joins the cells after the queue has run out', () => {
    const { cells } = buckets([item('a', [60])], day)
    expect(shownCells(cells)).toEqual({ count: 2, ended: true })
    const full = buckets([item('a', [60, 1600])], day)
    expect(shownCells(full.cells)).toEqual({ count: 5, ended: false })
  })

  it('draws a game once, and counts those that don’t fit', () => {
    const items = [item('a', [10]), item('b', [20]), item('c', [30]), item('d', [40])]
    const [cell] = buckets([...items, item('e', [50], { game: 'a' })], day).cells
    const look = cellLook(cell!, 'day', 130, false)
    expect(look.games.map((g) => [g.game, g.got])).toEqual([
      ['a', 2],
      ['b', 1],
      ['c', 1],
      ['d', 1]
    ])
    expect(look.shown).toHaveLength(2)
    expect(look.more).toBe(2)
    expect(look.one).toBeUndefined()
  })

  it('names the only game when there is room', () => {
    const [cell] = buckets([item('a', [10])], day).cells
    expect(cellLook(cell!, 'day', 130, false).one).toMatchObject({ game: 'a' })
    expect(cellLook(cell!, 'day', 100, false).one).toBeUndefined()
  })

  it('stays one pass over 125 campaigns', () => {
    const many = Array.from({ length: 125 }, (_, i) => item(`g${i}`, [i * 70 + 60]))
    const { cells } = buckets(many, spanCells('week', NOW))
    expect(cells.reduce((n, c) => n + c.drops, 0)).toBe(125)
  })
})

describe('the plan of a platform', () => {
  const drop = (id: string, requiredMinutes: number, minutes = 0) => ({
    id,
    requiredMinutes,
    minutes,
    claimed: false,
    awaitsConnection: false
  })
  const campaign = (id: string, endsIn: number) => ({
    id,
    name: id,
    game: id,
    endsAt: new Date(NOW + endsIn * 60_000).toISOString(),
    drops: [drop(`${id}1`, 60), drop(`${id}2`, 120)]
  })
  const entry = (campaignId: string, start: number, more = {}) => ({
    campaignId,
    mined: true,
    needMinutes: 120,
    startsInMinutes: start,
    finishesInMinutes: start + 120,
    ...more
  })

  it('takes the current campaign from its lane and the rest from the queue', () => {
    const miner = {
      campaigns: [campaign('now', DAY), campaign('next', DAY), campaign('late', 200)],
      queue: {
        pieces: [
          {
            entries: [
              entry('now', 0),
              entry('next', 40),
              entry('late', 160, { warning: { savedAtTop: true } })
            ]
          }
        ]
      }
    } as never
    const lane = {
      campaign: campaign('now', DAY),
      ahead: [{ drop: drop('now2', 120, 80), due: 40 }]
    } as never
    const items = planOf(miner, lane, NOW, () => ({ imageUrl: undefined, priority: false }))
    expect(items.map((i) => [i.id, i.dues, i.total])).toEqual([
      ['now', [40], 2],
      ['next', [100, 160], 2],
      ['late', [220, 280], 2]
    ])
  })
})
