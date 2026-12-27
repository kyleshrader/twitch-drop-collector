import type { CampaignView, DropView } from '@tdc/ipc-contract'
import type { ClaimRecord } from '@tdc/storage'
import { describe, expect, it } from 'vitest'
import { collectedDrops } from './collected'

const claim = (over: Partial<ClaimRecord> = {}): ClaimRecord => ({
  dropId: 'd1',
  campaignId: 'c1',
  gameName: 'Rust',
  dropName: 'Snowy MP5',
  rewards: ['Snowy MP5'],
  claimedAt: new Date('2026-12-20T10:00:00Z'),
  ...over
})
const drop = (over: Partial<DropView> = {}): DropView => ({
  id: 'd1',
  name: 'Snowy MP5',
  minutes: 60,
  requiredMinutes: 60,
  claimed: true,
  awaitsConnection: false,
  rewards: ['Snowy MP5'],
  startsAt: '2026-12-18T00:00:00Z',
  endsAt: '2026-12-28T00:00:00Z',
  ...over
})
const campaign = (drops: DropView[]): CampaignView => ({
  id: 'c1',
  name: 'Rustmas',
  game: 'Rust',
  gameId: '263490',
  state: 'active',
  linked: true,
  startsAt: '2026-12-18T00:00:00Z',
  endsAt: '2026-12-28T00:00:00Z',
  allowListed: false,
  allowedChannels: [],
  badgesEmotes: false,
  drops
})

describe('collected drops', () => {
  it('takes a missing picture and the campaign’s name from its copy', () => {
    const items = collectedDrops({
      claims: [claim()],
      campaigns: [campaign([drop({ imageUrl: 'https://cdn/mp5.jpeg' })])],
      names: new Map()
    })
    expect(items).toEqual([
      {
        id: 'd1',
        name: 'Snowy MP5',
        rewards: ['Snowy MP5'],
        game: 'Rust',
        campaign: 'Rustmas',
        imageUrl: 'https://cdn/mp5.jpeg',
        claimedAt: '2026-12-20T10:00:00.000Z'
      }
    ])
  })

  it('names campaigns without a copy from the history', () => {
    const [item] = collectedDrops({
      claims: [claim()],
      campaigns: [],
      names: new Map([['c1', 'Rustmas']])
    })
    expect(item?.campaign).toBe('Rustmas')
  })

  it('adds drops claimed without a recorded time once, and leaves out unclaimed ones', () => {
    const items = collectedDrops({
      claims: [claim()],
      campaigns: [campaign([drop(), drop({ id: 'd2' }), drop({ id: 'd3', claimed: false })])],
      names: new Map()
    })
    expect(items.map((i) => [i.id, i.claimedAt !== undefined])).toEqual([
      ['d1', true],
      ['d2', false]
    ])
  })
})
