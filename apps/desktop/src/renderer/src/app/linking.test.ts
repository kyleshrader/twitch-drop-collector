import type { CampaignView, MinerView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { linkOf, neverLink, owed } from './linking'
import type { Lists } from './lists'
import { platformState } from './sources'

const lists: Lists = { groups: [], exclude: [], added: [], skipOn: [], neverLink: [], sorted: [] }
const NOW = Date.parse('2026-12-30T12:00:00Z')

const campaign = (game: string, more: Partial<CampaignView> = {}): CampaignView => ({
  id: game,
  name: game,
  game,
  gameId: game,
  state: 'active',
  linked: true,
  startsAt: '2026-12-20T00:00:00Z',
  endsAt: '2026-12-31T00:00:00Z',
  allowListed: false,
  allowedChannels: [],
  badgesEmotes: false,
  drops: [],
  ...more
})
const miner = (campaigns: CampaignView[]): MinerView => ({
  status: 'idle',
  wanted: [],
  channels: [],
  campaigns
})
const drop = (more = {}) => ({
  id: 'd',
  name: 'd',
  minutes: 60,
  requiredMinutes: 60,
  claimed: false,
  awaitsConnection: true,
  rewards: [],
  startsAt: '2026-12-20T00:00:00Z',
  endsAt: '2026-12-31T00:00:00Z',
  ...more
})

describe('linking', () => {
  const sources = [
    platformState(
      'twitch',
      undefined,
      miner([
        campaign('Rust'),
        campaign('Apex', { linked: false, linkUrl: 'https://a.example' }),
        campaign('Dota 2', { linkUnknown: true })
      ])
    )
  ]

  it('says what is known about a game’s account', () => {
    const state = (game: string) => linkOf(sources, lists, game, 'twitch').state
    expect(['Rust', 'APEX', 'Dota 2', 'Hunt'].map(state)).toEqual([
      'linked',
      'not-linked',
      'unknown',
      'unknown'
    ])
    expect(linkOf(sources, lists, 'Apex', 'twitch').url).toBe('https://a.example')
    const never = neverLink(lists, 'Apex', 'twitch', true)
    expect(linkOf(sources, never, 'apex', 'twitch').state).toBe('never')
    expect(neverLink(never, 'APEX', 'twitch', false).neverLink).toEqual([])
    expect(neverLink(lists, 'Apex', 'twitch', false)).toBe(lists)
  })

  it('lists finished drops waiting for a link, until a day after the end', () => {
    const view = miner([
      campaign('Late', { linked: false, drops: [drop()] }),
      campaign('Soon', {
        linked: false,
        claimUntil: '2026-12-30T18:00:00Z',
        drops: [drop(), drop({ id: 'e', awaitsConnection: false })]
      }),
      campaign('Gone', { linked: false, claimUntil: '2026-12-30T11:00:00Z', drops: [drop()] }),
      campaign('Fine', { drops: [drop()] })
    ])
    expect(owed(view, NOW).map((o) => [o.campaign.game, o.drops.length, o.claimUntil])).toEqual([
      ['Soon', 1, '2026-12-30T18:00:00Z'],
      ['Late', 1, '2027-01-01T00:00:00.000Z']
    ])
  })
})
