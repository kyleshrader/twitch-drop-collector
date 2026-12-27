import type { CollectedDropView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { groupItems, itemsOf, searchItems } from './gallery-items'

const NOW = new Date(2026, 11, 27, 12).getTime()
const daysAgo = (days: number): string => new Date(NOW - days * 24 * 3_600_000).toISOString()
let nextId = 0
const drop = (over: Partial<CollectedDropView> = {}): CollectedDropView => ({
  id: `d${++nextId}`,
  name: 'Drop',
  rewards: ['Drops Token'],
  game: 'Albion Online',
  imageUrl: 'token.png',
  claimedAt: daysAgo(0),
  ...over
})

describe('gallery items', () => {
  it('makes repeats of an item one tile, newest claim first', () => {
    const items = itemsOf([
      drop({ claimedAt: daysAgo(5) }),
      drop({ rewards: ['Chest'], claimedAt: daysAgo(3) }),
      drop({ claimedAt: daysAgo(1) }),
      drop({ claimedAt: undefined })
    ])
    expect(items.map((i) => [i.name, i.claims.length])).toEqual([
      ['Drops Token', 3],
      ['Chest', 1]
    ])
    expect(items[0]!.claims.map((c) => c.claimedAt)).toEqual([daysAgo(1), daysAgo(5), undefined])
  })

  it('keeps the same name apart for another game or picture', () => {
    const reward = { rewards: ['2 Hour Reward'] }
    expect(
      itemsOf([
        drop(reward),
        drop({ ...reward, imageUrl: 'other.png' }),
        drop({ ...reward, game: 'Eternal Return' })
      ])
    ).toHaveLength(3)
  })

  it('gives a claim without a picture the only one its name has, but never guesses', () => {
    const plain = drop({ imageUrl: undefined })
    expect(itemsOf([drop(), plain])).toMatchObject([{ imageUrl: 'token.png' }])
    const several = itemsOf([drop(), drop({ imageUrl: 'other.png' }), plain])
    expect(several.map((i) => i.imageUrl).sort()).toEqual(['other.png', 'token.png', undefined])
  })

  it('names a drop without rewards after the drop', () => {
    expect(itemsOf([drop({ rewards: [], name: 'Watch 1 hour' })])[0]!.name).toBe('Watch 1 hour')
  })

  it('searches names, games and campaigns', () => {
    const items = itemsOf([
      drop({ rewards: ['Snowy MP5'], game: 'Rust', campaign: 'Rustmas 2026' }),
      drop()
    ])
    const found = (q: string): string[] => searchItems(items, q).map((i) => i.name)
    expect(found('mp5')).toEqual(['Snowy MP5'])
    expect(found('rustmas')).toEqual(['Snowy MP5'])
    expect(found('albion')).toEqual(['Drops Token'])
    expect(found(' ')).toHaveLength(2)
    expect(found('nothing')).toEqual([])
  })

  it('groups by when they were claimed, or by game', () => {
    const items = itemsOf([
      drop({ rewards: ['New'] }),
      drop({ rewards: ['Old'], game: 'Rust', claimedAt: daysAgo(90) }),
      drop({ rewards: ['Unknown'], claimedAt: undefined })
    ])
    expect(
      groupItems(items, 'newest', NOW).map((g) => [
        g.by === 'date' ? g.bucket : g.game,
        g.items.map((i) => i.name)
      ])
    ).toEqual([
      ['today', ['New']],
      ['older', ['Old', 'Unknown']]
    ])
    expect(
      groupItems(items, 'game', NOW).map((g) => (g.by === 'game' ? g.game : g.bucket))
    ).toEqual(['Albion Online', 'Rust'])
  })
})
