import type { CampaignView, MinerView, QueueEntryView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import type { Platform } from '../platform'
import { linesOf, shelvesOf, type Source } from './shelves'

const campaign = (id: string, game: string, more: Partial<CampaignView> = {}): CampaignView => ({
  id,
  name: id,
  game,
  gameId: game,
  state: 'active',
  linked: true,
  startsAt: '2026-12-28T00:00:00Z',
  endsAt: '2026-12-30T00:00:00Z',
  allowListed: false,
  allowedChannels: [],
  badgesEmotes: false,
  drops: [],
  ...more
})
const entry = (campaignId: string, more: Partial<QueueEntryView> = {}): QueueEntryView => ({
  campaignId,
  needMinutes: 60,
  isNew: false,
  mined: true,
  progressesWith: [],
  ...more
})
const source = (
  platform: Platform,
  campaigns: CampaignView[],
  entries: QueueEntryView[],
  more: Partial<Source> & { active?: string } = {}
): Source => ({
  platform,
  signedIn: true,
  ...more,
  miner: {
    status: 'watching',
    wanted: [],
    channels: [],
    campaigns,
    ...(more.active ? { active: { campaignId: more.active, campaign: '', game: '' } } : {}),
    queue: {
      order: campaigns.map((c) => c.id),
      currentNeedMinutes: 0,
      excluded: [],
      pieces: entries.map((e) => ({
        key: e.campaignId,
        game: campaigns.find((c) => c.id === e.campaignId)!.game,
        list: 'priority',
        split: false,
        focus: false,
        entries: [e]
      }))
    }
  } satisfies MinerView
})

const names = (games: readonly { name: string }[]): string[] => games.map((g) => g.name)

describe('Up next shelves', () => {
  const twitch = source(
    'twitch',
    [
      campaign('t1', 'ARC Raiders'),
      campaign('t2', 'Hunt'),
      campaign('t3', 'League', { state: 'upcoming' }),
      campaign('t4', 'Albion'),
      campaign('t5', 'Black Desert')
    ],
    [
      entry('t1', { startsInMinutes: 145 }),
      entry('t2', { mined: false, notMined: 'notLinked' }),
      entry('t4', { mined: false, notMined: 'priorityOnly' })
    ],
    { active: 't5' }
  )
  const kick = source(
    'kick',
    [campaign('k1', 'GTA'), campaign('k2', 'Arc Raiders')],
    [entry('k1', { startsInMinutes: 80 }), entry('k2', { startsInMinutes: 500 })]
  )
  const signedIn = (): boolean => true

  it('has one tile per game, soonest first, and what isn’t collected apart', () => {
    const shelves = shelvesOf([twitch, kick])
    expect(names(shelves.next)).toEqual(['GTA', 'ARC Raiders'])
    expect(names(shelves.notSet)).toEqual(['Albion'])
    expect(names(shelves.waiting)).toEqual(['Hunt', 'League'])
    expect(shelves.browse).toEqual([])
    expect(linesOf(shelves.next[1]!, signedIn)).toEqual([
      { platform: 'twitch', state: { kind: 'in', minutes: 145 } },
      { platform: 'kick', state: { kind: 'in', minutes: 500 } }
    ])
  })

  it('keeps the queue’s own order for one platform', () => {
    const later = source(
      'twitch',
      [campaign('a', 'A'), campaign('b', 'B')],
      [entry('a', { startsInMinutes: 90 }), entry('b', { startsInMinutes: 5 })]
    )
    expect(names(shelvesOf([later]).next)).toEqual(['A', 'B'])
  })

  it('shows a signed-out platform’s campaigns on their own shelf', () => {
    const shelves = shelvesOf([twitch, { ...kick, signedIn: false }])
    expect(names(shelves.next)).toEqual(['ARC Raiders'])
    expect(shelves.browse.map((b) => [b.platform, names(b.games)])).toEqual([
      ['kick', ['GTA', 'Arc Raiders']]
    ])
  })

  it('leaves out excluded games, and lists the current campaign with its game', () => {
    const shelves = shelvesOf([twitch], (game) => game === 'ARC Raiders')
    expect(shelves.next).toEqual([])
    const more = source(
      'twitch',
      [campaign('x', 'Rust'), campaign('y', 'Rust')],
      [entry('y', { warning: { savedAtTop: true } })],
      { active: 'x' }
    )
    const [rust] = shelvesOf([more]).next
    expect(rust?.campaigns.map((c) => [c.campaign.id, c.current])).toEqual([
      ['x', true],
      ['y', false]
    ])
    expect(linesOf(rust!, signedIn)[0]?.state).toEqual({ kind: 'wontFinish' })
  })
})
