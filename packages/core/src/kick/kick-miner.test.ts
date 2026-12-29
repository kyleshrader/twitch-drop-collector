import {
  KickError,
  KickSessionError,
  type KickCampaign,
  type KickClient,
  type KickLiveChannel,
  type KickProgress,
  type KickViewerTarget
} from '@tdc/api'
import { DEFAULT_SETTINGS } from '@tdc/config'
import { createManualTime } from '@tdc/kernel/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NOW } from '../domain/builders.test-support'
import { buildQueue, queueOptions } from '../queue/queue'
import { testLogger } from '../test-support/fake-gql'
import { toKickCampaign } from './kick-mapping'
import { createKickMiner, KICK_TIMING, type KickMiner } from './kick-miner'

const day = (n: number): string => new Date(NOW.getTime() + n * 86_400_000).toISOString()

const kickCampaign = (over: Partial<KickCampaign> = {}): KickCampaign => ({
  id: 'C1',
  name: 'Rustmas',
  status: 'active',
  starts_at: day(-1),
  ends_at: day(5),
  connect_url: 'https://link.test',
  category: { id: '13', name: 'Rust', slug: 'rust', image_url: null },
  channels: [],
  organization: null,
  rewards: [
    { id: 'R1', name: 'Knife', image_url: 'k.png', required_units: 60, in_app_reward_type: 'none' },
    { id: 'R2', name: 'Bed', image_url: 'b.png', required_units: 120, in_app_reward_type: 'none' }
  ],
  ...over
})
const live = (id: string, viewers = 10): KickLiveChannel => ({
  id,
  slug: `chan${id}`,
  name: `Chan${id}`,
  title: '',
  viewers,
  category: { id: '13', name: 'Rust', slug: 'rust' }
})

let miner: KickMiner | undefined
afterEach(async () => {
  await miner?.stop()
  miner = undefined
})

function setup(options: { campaigns?: KickCampaign[]; channels?: KickLiveChannel[] } = {}) {
  const time = createManualTime(NOW.getTime())
  const state = {
    campaigns: options.campaigns ?? [kickCampaign()],
    channels: options.channels ?? [live('1', 50), live('2', 20)],
    progress: [] as KickProgress[],
    offline: new Set<string>()
  }
  const client = {
    campaigns: vi.fn(async () => state.campaigns),
    liveChannels: vi.fn(async () => state.channels),
    channel: vi.fn(async (slug: string) => {
      const found = state.channels.find((c) => c.slug === slug)!
      return state.offline.has(found.id)
        ? { id: found.id }
        : { id: found.id, livestreamId: `L${found.id}`, live: found }
    }),
    watchInterval: vi.fn(async () => 120),
    user: vi.fn(async () => ({ id: '1', username: 'me' })),
    progress: vi.fn(async () => state.progress),
    claim: vi.fn(async () => {}),
    viewerToken: vi.fn(async () => 'token')
  } satisfies KickClient
  const watched: (KickViewerTarget | undefined)[] = []
  const onClaim = vi.fn()
  const onSessionEnded = vi.fn()
  const mining = { ...DEFAULT_SETTINGS.kickMining, priority: ['Rust'] }
  miner = createKickMiner({
    client,
    viewer: {
      watch: (target) => void watched.push(target),
      connected: () => true,
      stop: async () => {}
    },
    preferences: () => mining,
    queueRank: (campaigns) =>
      buildQueue({
        campaigns,
        preferences: mining,
        options: queueOptions(DEFAULT_SETTINGS.kickQueue),
        ctx: { now: time.clock.now(), preferences: mining }
      }).rank,
    clock: time.clock,
    scheduler: time.scheduler,
    logger: testLogger(),
    onClaim,
    onSessionEnded
  })
  const nextCheck = (): Promise<void> => time.advance(KICK_TIMING.checkEveryMs)
  return { miner, client, state, watched, onClaim, onSessionEnded, nextCheck, time }
}
const status = (m: KickMiner, expected: string) =>
  vi.waitFor(() => expect(m.snapshot().status).toBe(expected))

describe('Kick campaigns', () => {
  it('count watched minutes for every reward, and mark finished ones as claimable', () => {
    const c = toKickCampaign(
      kickCampaign(),
      {
        id: 'C1',
        progress_units: 70,
        user_app_connected: false,
        rewards: [
          { id: 'R1', progress: 1, claimed: false, claim_id: 'X' },
          { id: 'R2', progress: 0.5, claimed: false }
        ]
      },
      NOW
    )
    expect(c.linked).toBe(false)
    expect(c.linkUnknown).toBeUndefined()
    expect(c.drops.map((d) => [d.id, d.realMinutes, d.claimId])).toEqual([
      ['C1:R1', 60, 'X'],
      ['C1:R2', 70, undefined]
    ])
  })

  it('count as linked, but unknown, until Kick says', () => {
    expect(toKickCampaign(kickCampaign(), undefined, NOW)).toMatchObject({
      linked: true,
      linkUnknown: true
    })
  })
})

describe('Kick miner', () => {
  it('browsing reads only the public campaigns', async () => {
    const { miner, client } = setup()
    miner.start('browse')
    await status(miner, 'stopped')
    await vi.waitFor(() => expect(miner.campaigns()).toHaveLength(1))
    expect(client.progress).not.toHaveBeenCalled()
    expect(client.liveChannels).not.toHaveBeenCalled()
  })

  it('leaves out ended campaigns the account took no part in', async () => {
    const ended = { status: 'expired', ends_at: day(-1) }
    const { miner, state } = setup({
      campaigns: [
        kickCampaign(),
        kickCampaign({ id: 'C2', ...ended }),
        kickCampaign({ id: 'C3', ...ended })
      ]
    })
    state.progress = [{ id: 'C3', progress_units: 30 }]
    miner.start('mine')
    await status(miner, 'watching')
    expect(miner.campaigns().map((c) => c.id)).toEqual(['C1', 'C3'])
  })

  it('watches the live channel with the most viewers', async () => {
    const { miner, watched } = setup()
    miner.start('mine')
    await status(miner, 'watching')
    expect(watched.at(-1)).toEqual({ slug: 'chan1', channelId: '1', livestreamId: 'L1' })
    expect(miner.snapshot().active?.drop?.name).toBe('Knife')
  })

  it('only watches channels on a campaign’s list', async () => {
    const { miner, watched } = setup({
      campaigns: [kickCampaign({ channels: [{ id: '2', slug: 'chan2' }] })]
    })
    miner.start('mine')
    await status(miner, 'watching')
    expect(watched.at(-1)?.slug).toBe('chan2')
  })

  it('moves on when the channel goes offline', async () => {
    const { miner, state, watched, nextCheck } = setup()
    miner.start('mine')
    await status(miner, 'watching')
    state.offline.add('1')
    await nextCheck()
    await vi.waitFor(() => expect(watched.at(-1)?.slug).toBe('chan2'))
  })

  it('claims a finished drop once and goes on with the next', async () => {
    const { miner, state, client, onClaim } = setup()
    state.progress = [
      {
        id: 'C1',
        progress_units: 60,
        user_app_connected: true,
        rewards: [{ id: 'R1', progress: 1 }]
      }
    ]
    miner.start('mine')
    await status(miner, 'watching')
    expect(client.claim).toHaveBeenCalledExactlyOnceWith(
      { campaignId: 'C1', rewardId: 'R1' },
      expect.anything()
    )
    expect(onClaim).toHaveBeenCalledOnce()
    expect(miner.snapshot().active?.drop?.name).toBe('Bed')
  })

  it('does not claim or watch for an account that is not linked', async () => {
    const { miner, state, client } = setup()
    state.progress = [
      {
        id: 'C1',
        progress_units: 60,
        user_app_connected: false,
        rewards: [{ id: 'R1', progress: 1 }]
      }
    ]
    miner.start('mine')
    await status(miner, 'idle')
    expect(client.claim).not.toHaveBeenCalled()
  })

  it('waits before asking again for a claim Kick refused', async () => {
    const { miner, state, client, nextCheck } = setup()
    state.progress = [
      {
        id: 'C1',
        progress_units: 60,
        user_app_connected: true,
        rewards: [{ id: 'R1', progress: 1 }]
      }
    ]
    client.claim.mockRejectedValue(new KickError('Kick answered 400', 400))
    miner.start('mine')
    await status(miner, 'watching')
    await nextCheck()
    await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(2))
    expect(client.claim).toHaveBeenCalledOnce()
  })

  it('leaves a channel that brings no progress', async () => {
    const { miner, watched, nextCheck, client } = setup()
    miner.start('mine')
    await status(miner, 'watching')
    for (let i = 1; i <= 6; i++) {
      await nextCheck()
      await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(i + 1))
    }
    await vi.waitFor(() => expect(watched.at(-1)?.slug).toBe('chan2'))
  })

  it('follows the user’s pick, and reports an ended session', async () => {
    const { miner, watched, client, nextCheck, onSessionEnded } = setup()
    miner.start('mine')
    await status(miner, 'watching')
    miner.selectChannel('2')
    await vi.waitFor(() => expect(watched.at(-1)?.slug).toBe('chan2'))
    client.progress.mockRejectedValue(new KickSessionError())
    await nextCheck()
    await vi.waitFor(() => expect(onSessionEnded).toHaveBeenCalledOnce())
  })
})
