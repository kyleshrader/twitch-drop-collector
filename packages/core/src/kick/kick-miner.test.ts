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

function setup(
  options: {
    campaigns?: KickCampaign[]
    channels?: KickLiveChannel[]
    enableUnlinked?: boolean
    enableUnfinishable?: boolean
  } = {}
) {
  const time = createManualTime(NOW.getTime())
  const state = {
    campaigns: options.campaigns ?? [kickCampaign()],
    channels: options.channels ?? [live('1', 50), live('2', 20)],
    progress: [] as KickProgress[],
    progressComplete: true,
    connected: true,
    interruptions: 0,
    offline: new Set<string>()
  }
  const client = {
    campaigns: vi.fn(async () => state.campaigns),
    liveChannels: vi.fn(async () => state.channels),
    searchCategories: vi.fn(async () => []),
    hasCategory: vi.fn(async () => false),
    channel: vi.fn(async (slug: string) => {
      const found = state.channels.find((c) => c.slug === slug)!
      return state.offline.has(found.id)
        ? { id: found.id }
        : { id: found.id, livestreamId: `L${found.id}`, live: found }
    }),
    watchInterval: vi.fn(async () => 120),
    user: vi.fn(async () => ({ id: '1', username: 'me' })),
    progress: vi.fn(async () => ({ list: state.progress, complete: state.progressComplete })),
    claim: vi.fn(async () => {}),
    viewerToken: vi.fn(async () => 'token')
  } satisfies KickClient
  const watched: (KickViewerTarget | undefined)[] = []
  const onClaim = vi.fn()
  const onSessionEnded = vi.fn()
  const mining = {
    ...DEFAULT_SETTINGS.kickMining,
    priority: ['Rust'],
    enableUnlinked: options.enableUnlinked ?? true,
    enableUnfinishable: options.enableUnfinishable ?? true
  }
  miner = createKickMiner({
    client,
    viewer: {
      watch: (target) => void watched.push(target),
      connected: () => state.connected,
      interruptions: () => state.interruptions,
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
    // Retries on the same beat as checks, so the tests can count reads.
    timing: { retryAfterMs: KICK_TIMING.checkEveryMs },
    clock: time.clock,
    scheduler: time.scheduler,
    logger: testLogger(),
    onClaim,
    onSessionEnded
  })
  const nextCheck = (): Promise<void> =>
    time.advance(
      miner?.snapshot().status === 'idle' ? KICK_TIMING.idleEveryMs : KICK_TIMING.checkEveryMs
    )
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

  it('keeps a finished drop when Kick drops the campaign from one answer before the other', async () => {
    const { miner, state, nextCheck } = setup()
    state.progress = [
      {
        id: 'C1',
        progress_units: 60,
        user_app_connected: false,
        rewards: [{ id: 'R1', progress: 1, claimed: false }]
      }
    ]
    miner.start('mine')
    await vi.waitFor(() => expect(miner.campaigns()).toHaveLength(1))
    const finished = (): number | undefined => miner.campaigns()[0]?.drops[0]?.realMinutes
    expect(finished()).toBe(60)

    // The list is still the one read earlier.
    state.progress = []
    await nextCheck()
    expect(finished()).toBe(60)
    expect(miner.campaigns()[0]?.linked).toBe(false)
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

  it('does not claim or watch for an account that is not linked, with that off', async () => {
    const { miner, state, client } = setup({ enableUnlinked: false })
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

  it('watches a campaign it can’t finish as a last resort, unless that is off', async () => {
    const [knife] = kickCampaign().rewards
    const campaigns = [
      kickCampaign({
        ends_at: new Date(NOW.getTime() + 5 * 3_600_000).toISOString(),
        rewards: [{ ...knife!, required_units: 15_000 }]
      })
    ]
    const on = setup({ campaigns })
    on.miner.start('mine')
    await status(on.miner, 'watching')
    await on.miner.stop()

    const off = setup({ campaigns, enableUnfinishable: false })
    off.miner.start('mine')
    await status(off.miner, 'idle')
    expect(off.client.liveChannels).not.toHaveBeenCalled()
  })

  const unlinked = (units: number, first = 0): KickProgress => ({
    id: 'C1',
    progress_units: units,
    user_app_connected: false,
    rewards: [{ id: 'R1', progress: first }]
  })

  it('watches for an unlinked account without ever claiming, moving past finished drops', async () => {
    const { miner, state, client } = setup()
    state.progress = [unlinked(60, 1)]
    miner.start('mine')
    await status(miner, 'watching')
    expect(miner.snapshot().active?.drop?.name).toBe('Bed')
    expect(client.claim).not.toHaveBeenCalled()
  })

  it('goes on to another campaign once all there is left is a link away', async () => {
    const { miner, state, client } = setup({
      campaigns: [
        kickCampaign(),
        kickCampaign({
          id: 'C2',
          ends_at: day(9),
          rewards: [
            {
              id: 'R9',
              name: 'Hat',
              image_url: 'h.png',
              required_units: 60,
              in_app_reward_type: 'none'
            }
          ]
        })
      ]
    })
    state.progress = [
      {
        id: 'C1',
        progress_units: 120,
        user_app_connected: false,
        rewards: [
          { id: 'R1', progress: 1 },
          { id: 'R2', progress: 1 }
        ]
      }
    ]
    miner.start('mine')
    await status(miner, 'watching')
    expect(miner.snapshot().active?.campaign.id).toBe('C2')
    expect(client.claim).not.toHaveBeenCalled()
  })

  it('leaves an unlinked campaign that 15 watched minutes don’t progress', async () => {
    const { miner, state, client, nextCheck } = setup()
    state.progress = [unlinked(10)]
    miner.start('mine')
    await status(miner, 'watching')
    const check = async (i: number): Promise<void> => {
      await nextCheck()
      await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(i + 1))
    }
    // Checks every 2 minutes: the eighth is the first past 15.
    for (let i = 1; i <= 7; i++) await check(i)
    expect(miner.campaigns()[0]!.stalled).toBeUndefined()
    await check(8)
    await status(miner, 'idle')
    expect(miner.campaigns()[0]!.stalled).toBe(true)
    // It stays left until the account is linked.
    await check(9)
    expect(miner.snapshot().status).toBe('idle')
    state.progress = [{ ...unlinked(10), user_app_connected: true }]
    await check(10)
    await status(miner, 'watching')
    expect(miner.campaigns()[0]!.stalled).toBeUndefined()
  })

  it('keeps an unlinked campaign whose minutes move', async () => {
    const { miner, state, client, nextCheck } = setup()
    state.progress = [unlinked(1)]
    miner.start('mine')
    await status(miner, 'watching')
    for (let i = 1; i <= 12; i++) {
      state.progress = [unlinked(1 + i)]
      await nextCheck()
      await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(i + 1))
    }
    expect(miner.campaigns()[0]!.stalled).toBeUndefined()
    expect(miner.snapshot().status).toBe('watching')
  })

  describe('a campaign whose link Kick hasn’t told', () => {
    const start = async (campaigns = [kickCampaign()]) => {
      const all = setup({ campaigns })
      all.miner.start('mine')
      await status(all.miner, 'watching')
      const stalled = () => all.miner.campaigns()[0]!.stalled
      let reads = 1
      const checks = async (n: number): Promise<void> => {
        for (let i = 0; i < n; i++) {
          const skips = all.miner.snapshot().status === 'idle' && !stalled()
          await all.nextCheck()
          if (skips) {
            // With nothing to watch, progress is only read along with the campaign list.
            await all.time.advance(0)
            reads = all.client.progress.mock.calls.length
            continue
          }
          reads++
          await vi.waitFor(() => expect(all.client.progress).toHaveBeenCalledTimes(reads))
        }
        await all.time.advance(0)
      }
      return { ...all, checks, stalled }
    }
    it('is left after 15 watched minutes without any progress, for the next one', async () => {
      // The next one needs longer, so it's second.
      const rewards = kickCampaign().rewards.map((r) => ({ ...r, required_units: 300 }))
      const { miner, checks, stalled } = await start([
        kickCampaign(),
        kickCampaign({ id: 'C2', ends_at: day(9), rewards })
      ])
      expect(miner.snapshot().active?.campaign.id).toBe('C1')
      await checks(7)
      expect(stalled()).toBeUndefined()
      await checks(1)
      expect(miner.campaigns()[0]).toMatchObject({ stalled: true, linked: true, linkUnknown: true })
      await vi.waitFor(() => expect(miner.snapshot().active?.campaign.id).toBe('C2'))
    })

    it('stays left for the run, until Kick reports something after all', async () => {
      const { miner, state, checks, stalled } = await start()
      await checks(8)
      expect(stalled()).toBe(true)
      await checks(3)
      expect(stalled()).toBe(true)
      expect(miner.snapshot().status).toBe('idle')
      state.progress = [unlinked(4)]
      await checks(1)
      expect(stalled()).toBeUndefined()
      await status(miner, 'watching')
    })

    it('is kept once there is any progress', async () => {
      const { state, checks, stalled } = await start()
      await checks(6)
      state.progress = [{ id: 'C1', progress_units: 1 }]
      await checks(12)
      expect(stalled()).toBeUndefined()
    })

    it('isn’t judged by failed reads, or by the time around them', async () => {
      const { client, state, checks, stalled } = await start()
      await checks(7)
      client.progress.mockRejectedValue(new KickError('Kick answered 503', 503))
      await checks(20)
      expect(stalled()).toBeUndefined()
      client.progress.mockImplementation(async () => ({ list: state.progress, complete: true }))
      // The first good read only starts the count again; 14 minutes were counted before.
      await checks(1)
      expect(stalled()).toBeUndefined()
      await checks(1)
      expect(stalled()).toBe(true)
    })

    it('isn’t judged by an answer that wasn’t whole', async () => {
      const { state, checks, stalled } = await start()
      state.progressComplete = false
      await checks(20)
      expect(stalled()).toBeUndefined()
    })

    it('isn’t judged by time with a lost connection, even one that came back', async () => {
      const { state, checks, stalled } = await start()
      state.connected = false
      await checks(10)
      state.connected = true
      for (let i = 0; i < 10; i++) {
        state.interruptions++
        await checks(1)
      }
      expect(stalled()).toBeUndefined()
    })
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
    // Five minutes later it asks once more, then not for half an hour.
    for (let i = 3; i <= 10; i++) {
      await nextCheck()
      await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(i))
    }
    expect(client.claim).toHaveBeenCalledTimes(2)
  })

  it('looks for a channel every five minutes while none is live, and asks nothing else', async () => {
    const { miner, state, client, time, watched } = setup({ channels: [] })
    miner.start('mine')
    await status(miner, 'idle')
    expect(client.liveChannels).toHaveBeenCalledTimes(1)
    await time.advance(4 * 60_000)
    expect(client.liveChannels).toHaveBeenCalledTimes(1)
    await time.advance(60_000)
    await vi.waitFor(() => expect(client.liveChannels).toHaveBeenCalledTimes(2))
    expect(client.progress).toHaveBeenCalledTimes(1)
    // Checking for a link still reads the account.
    await miner.checkNow()
    expect(client.progress).toHaveBeenCalledTimes(2)
    // A finished drop that only waits for a link: the account is read each time.
    state.progress = [{ ...unlinked(60), rewards: [{ id: 'R1', progress: 1 }] }]
    await miner.checkNow()
    await time.advance(5 * 60_000)
    await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(4))
    state.channels = [live('1')]
    miner.reload()
    await status(miner, 'watching')
    expect(watched.at(-1)?.slug).toBe('chan1')
    await time.advance(2 * 60_000)
    await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(6))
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

  it('paused reads campaigns and progress, and never watches or claims', async () => {
    const { miner, state, client, watched, nextCheck, time } = setup()
    state.progress = [
      {
        id: 'C1',
        progress_units: 60,
        user_app_connected: true,
        rewards: [{ id: 'R1', progress: 1 }]
      }
    ]
    miner.start('paused')
    await vi.waitFor(() => expect(miner.syncedAt()).toBeDefined())
    expect(miner.campaigns()).toHaveLength(1)
    await time.advance(KICK_TIMING.campaignsEveryMs)
    await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(2))
    miner.selectChannel('2')
    miner.reload()
    await nextCheck()
    expect(client.claim).not.toHaveBeenCalled()
    expect(client.channel).not.toHaveBeenCalled()
    expect(client.liveChannels).not.toHaveBeenCalled()
    expect(client.viewerToken).not.toHaveBeenCalled()
    expect(watched.filter(Boolean)).toEqual([])
  })

  it('stops watching when paused, even with a check under way', async () => {
    const { miner, state, client, watched } = setup()
    let answer = (): void => {}
    client.channel.mockImplementationOnce(
      (slug) =>
        new Promise((resolve) => {
          answer = () => resolve({ id: '1', livestreamId: 'L1', live: state.channels[0]! })
          void slug
        })
    )
    miner.start('mine')
    await vi.waitFor(() => expect(client.channel).toHaveBeenCalledOnce())
    miner.start('paused')
    answer()
    await vi.waitFor(() => expect(client.progress).toHaveBeenCalledTimes(2))
    expect(watched.filter(Boolean)).toEqual([])
  })
})
