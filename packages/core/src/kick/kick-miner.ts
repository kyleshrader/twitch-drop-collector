// The Kick miner. Kick pushes nothing the app can follow, so this is one loop: every couple of
// minutes it reads the account's progress, claims what's finished, checks the channel it watches
// and picks another when needed. What to watch is decided by the same rules as on Twitch.
import { KickSessionError, type KickCampaign, type KickClient, type KickViewer } from '@tdc/api'
import { createEmitter, type Clock, type Logger, type Scheduler } from '@tdc/kernel'
import {
  awaitsConnection,
  canClaimDrop,
  canEarnCampaignWithin,
  firstEarnableDrop,
  isActive,
  markClaimed,
  stillOwed,
  type EarnContext
} from '../domain/rules'
import {
  activeCampaign,
  capChannels,
  orderWantedByQueue,
  pickChannel,
  PLANNING_HORIZON_MS,
  rankChannels,
  selectWantedGames,
  type CampaignRank
} from '../domain/selection'
import { createStallGuard, reportedMinutes } from '../domain/stall'
import type {
  Campaign,
  Channel,
  ClaimFailure,
  Drop,
  Game,
  MiningPreferences,
  StalledStore
} from '../domain/types'
import { PROBLEM_AFTER_TRIES, type MinerSnapshot, type MinerStatus } from '../miner/miner'
import { hasProgress, stillToWatch, toKickCampaign, toKickChannel } from './kick-mapping'

export interface KickMinerTiming {
  /** Progress, claims and the watched channel. */
  checkEveryMs: number
  /** Looking for a live channel, while there's nothing to watch. */
  idleEveryMs: number
  campaignsEveryMs: number
  channelsEveryMs: number
  /** Watching this long without progress: the channel doesn't count; try another. */
  stalledAfterMs: number
  /** How long such a channel is left alone. */
  skipChannelMs: number
  /** After a refused claim: soon once, then less often. */
  claimAgainSoonMs: number
  claimAgainAfterMs: number
  /** After a failed check. */
  retryAfterMs: number
}
export const KICK_TIMING: KickMinerTiming = {
  checkEveryMs: 2 * 60_000,
  idleEveryMs: 5 * 60_000,
  campaignsEveryMs: 30 * 60_000,
  channelsEveryMs: 10 * 60_000,
  stalledAfterMs: 12 * 60_000,
  skipChannelMs: 30 * 60_000,
  claimAgainSoonMs: 5 * 60_000,
  claimAgainAfterMs: 30 * 60_000,
  retryAfterMs: 60_000
}
/** Live channels are read this many pages deep to find ones on a campaign's list. */
const ALLOW_LIST_PAGES = 5

/**
 * `browse`: only the public campaign list. `paused`: the account’s progress too, to read only.
 * `mine`: watching and claims too.
 */
export type KickMode = 'browse' | 'paused' | 'mine'

export interface KickMiner {
  /** Starts, or changes mode. */
  start(mode: KickMode): void
  stop(): Promise<void>
  /** Read everything again now. */
  reload(): void
  /** Pick again with the current settings. */
  refreshGames(): void
  selectChannel(channelId: string | undefined): void
  /** Reads progress (and whether accounts are linked) now; resolves once that round is done. */
  checkNow(): Promise<void>
  /** Tries a finished drop's claim again, as the user asked. */
  retryClaim(dropId: string): Promise<{ claimed: boolean; reason?: string }>
  snapshot(): MinerSnapshot
  campaigns(): readonly Campaign[]
  channels(): readonly Channel[]
  /** When the campaigns were last read successfully. */
  syncedAt(): Date | undefined
  onChange(listener: () => void): () => void
}

export function createKickMiner(deps: {
  client: KickClient
  viewer: KickViewer
  preferences: () => MiningPreferences
  /** The Up next queue's ranking of these campaigns. */
  queueRank: (campaigns: readonly Campaign[]) => CampaignRank
  clock: Clock
  scheduler: Scheduler
  logger: Logger
  onClaim: (claimed: { campaign: Campaign; drop: Drop }) => void
  /** Kick no longer accepts the session. */
  onSessionEnded: () => void
  timing?: Partial<KickMinerTiming>
  /** False while there's no connection, so failures then aren't counted. */
  online?: () => boolean
  stalled?: StalledStore
}): KickMiner {
  const { client, viewer, clock, scheduler, logger } = deps
  const timing = { ...KICK_TIMING, ...deps.timing }
  const events = createEmitter<{ change: undefined }>({
    onListenerError: (error) => logger.error('Kick miner listener failed', { error })
  })

  let mode: KickMode | undefined
  let running: AbortController | undefined
  let loop: Promise<void> = Promise.resolve()
  let wake = new AbortController()

  let status: MinerStatus = 'stopped'
  let message: string | undefined
  let listed: readonly KickCampaign[] = []
  let campaigns: readonly Campaign[] = []
  let channels: readonly Channel[] = []
  let wanted: readonly Game[] = []
  let watching: Channel | undefined
  let selectedId: string | undefined
  let campaignsAt = Number.NEGATIVE_INFINITY
  let syncedAt: Date | undefined
  let channelsAt = Number.NEGATIVE_INFINITY
  /** What the channel list was made for: it's read again when this changes. */
  let channelsFor = ''
  /** Watched minutes when they last changed, and when that was. */
  let progress = { minutes: 0, at: 0 }
  const skipped = new Map<string, number>()
  const claimAfter = new Map<string, number>()
  const stall = createStallGuard()
  /**
   * Campaigns that watching didn't progress, with the minutes Kick had reported then. Forgotten
   * once Kick says they're linked, or reports more after all.
   */
  const stalled = new Map<string, number>(
    (deps.stalled?.load() ?? []).map((entry) => {
      const [id, minutes] = entry.split('\n')
      return [id!, Number(minutes ?? 0)]
    })
  )
  const saveStalled = (): void =>
    deps.stalled?.save([...stalled].map(([id, minutes]) => `${id}\n${minutes}`))
  const failures = new Map<string, ClaimFailure>()
  let failedTries = 0
  let failingSince: Date | undefined
  let problem: MinerSnapshot['problem']
  const waiting: (() => void)[] = []
  /** The campaign being watched since the last check, and the viewer's interruptions by then. */
  let looked: { id: string; at: number; interruptions: number } | undefined
  /** Kick's last answer about progress was whole, so a campaign missing from it has none. */
  let progressComplete = false
  /** The last round found nothing to watch. */
  let idle = false

  const time = (): number => clock.now().getTime()
  const ctx = (): EarnContext => ({ now: clock.now(), preferences: deps.preferences() })
  const setStatus = (next: MinerStatus, why?: string): void => {
    status = next
    message = why
    events.emit('change', undefined)
  }
  const interrupt = (): void => {
    wake.abort()
    wake = new AbortController()
  }

  const withFailures = (c: Campaign): Campaign => ({
    ...c,
    drops: c.drops.map((d) => {
      if (d.claimed) failures.delete(d.id)
      const { claimFailed: _, ...drop } = d
      void _
      const failed = failures.get(d.id)
      return failed ? { ...drop, claimFailed: failed } : drop
    })
  })

  /** Campaigns Kick stopped listing that still have a finished drop to claim. */
  const retained = (
    before: readonly Campaign[],
    now: readonly Campaign[],
    progressById: ReadonlyMap<string, { user_app_connected?: boolean | null }>
  ): Campaign[] => {
    const ids = new Set(now.map((c) => c.id))
    return before
      .filter((c) => !ids.has(c.id) && stillOwed(c, clock.now()))
      .map((c) => {
        const linked =
          progressById.get(c.id)?.user_app_connected === true ||
          now.some((o) => o.game.id === c.game.id && o.linked && !o.linkUnknown)
        const { linkUnknown, ...rest } = c
        return {
          ...rest,
          status: 'EXPIRED' as const,
          linked: linked || c.linked,
          ...(linkUnknown && !linked ? { linkUnknown } : {})
        }
      })
  }

  const loadCampaigns = async (signal: AbortSignal): Promise<void> => {
    if (time() - campaignsAt >= timing.campaignsEveryMs) {
      listed = await client.campaigns(signal)
      campaignsAt = time()
      logger.info('Kick campaigns loaded', { listed: listed.length })
    }
    const own = mode === 'browse' ? { list: [], complete: false } : await client.progress(signal)
    signal.throwIfAborted()
    progressComplete = own.complete
    const byId = new Map(own.list.map((p) => [p.id, p]))
    const before = campaigns
    // Kick keeps listing ended campaigns; only the ones the account took part in matter here.
    // An answer without a campaign that's still owed a claim says nothing against what was seen:
    // the list is read less often than progress, and may still name one Kick has dropped.
    const owed = new Map(
      mode === 'browse' ? [] : before.filter((c) => stillOwed(c, clock.now())).map((c) => [c.id, c])
    )
    campaigns = listed
      .map((c) => {
        const fresh = toKickCampaign(c, byId.get(c.id), clock.now())
        const kept = byId.has(c.id) ? undefined : owed.get(c.id)
        return kept ? { ...kept, status: fresh.status } : fresh
      })
      .filter((c) => c.status !== 'EXPIRED' || hasProgress(byId.get(c.id)) || owed.has(c.id))
      .map((c) => {
        const had = stalled.get(c.id)
        if (had !== undefined && ((c.linked && !c.linkUnknown) || reportedMinutes(c) > had)) {
          stalled.delete(c.id)
          saveStalled()
        }
        return stalled.has(c.id) ? { ...c, stalled: true } : c
      })
    campaigns = [...campaigns, ...retained(before, campaigns, byId)].map(withFailures)
    syncedAt = clock.now()
  }

  /** Claims one finished drop. */
  const claimDrop = async (
    campaign: Campaign,
    drop: Drop,
    signal: AbortSignal
  ): Promise<boolean> => {
    const rewardId = drop.benefits[0]!.id
    const show = (): void => {
      campaigns = campaigns.map(withFailures)
      events.emit('change', undefined)
    }
    try {
      await client.claim(
        {
          campaignId: campaign.id,
          rewardId,
          ...(drop.claimId && drop.claimId !== rewardId ? { claimId: drop.claimId } : {})
        },
        signal
      )
    } catch (error) {
      if (signal.aborted || error instanceof KickSessionError) throw error
      const again = failures.has(drop.id) ? timing.claimAgainAfterMs : timing.claimAgainSoonMs
      claimAfter.set(drop.id, time() + again)
      failures.set(drop.id, { at: clock.now(), reason: 'Kick didn’t accept the claim' })
      logger.warn('Kick refused a claim', { drop: drop.name, error: String(error) })
      show()
      return false
    }
    failures.delete(drop.id)
    campaigns = campaigns.map((c) => (c.id === campaign.id ? markClaimed(c, drop.id) : c))
    show()
    logger.info('Claimed a Kick drop', { game: campaign.game.name, drop: drop.name })
    deps.onClaim({ campaign, drop })
    return true
  }

  const claimFinished = async (signal: AbortSignal): Promise<void> => {
    for (const campaign of campaigns) {
      for (const drop of campaign.drops) {
        if (!canClaimDrop(drop, campaign, clock.now())) continue
        if ((claimAfter.get(drop.id) ?? 0) > time()) continue
        // Paused or stopped since this check began: nothing more is claimed.
        signal.throwIfAborted()
        await claimDrop(campaign, drop, signal)
      }
    }
  }

  const loadChannels = async (open: readonly Campaign[], signal: AbortSignal): Promise<void> => {
    const cutoff = new Date(time() + PLANNING_HORIZON_MS)
    const relevant = open.filter(
      (c) => wanted.some((g) => g.id === c.game.id) && canEarnCampaignWithin(c, ctx(), cutoff)
    )
    const key = relevant.map((c) => c.id).join()
    const every = idle ? timing.idleEveryMs : timing.channelsEveryMs
    if (key === channelsFor && time() - channelsAt < every) return
    const found = new Map<string, Channel>()
    for (const game of wanted) {
      const own = relevant.filter((c) => c.game.id === game.id)
      if (own.length === 0) continue
      const allowed = new Set(own.flatMap((c) => c.allowedChannels.map((a) => a.id)))
      const anyChannel = own.some((c) => c.allowedChannels.length === 0)
      const live = await client.liveChannels(
        game.id,
        {
          pages: allowed.size > 0 ? ALLOW_LIST_PAGES : 1,
          enough: (list) => list.some((c) => allowed.has(c.id))
        },
        signal
      )
      for (const c of live) {
        if (anyChannel || allowed.has(c.id)) found.set(c.id, toKickChannel(c, allowed.has(c.id)))
      }
    }
    channels = capChannels(rankChannels([...found.values()], wanted))
    channelsAt = time()
    channelsFor = key
    logger.info('Kick channels loaded', { live: channels.length })
  }

  /** The minutes watched so far, over everything: it only has to move. */
  const watchedMinutes = (): number => campaigns.reduce((sum, c) => sum + reportedMinutes(c), 0)

  const skipStalled = (): void => {
    const minutes = watchedMinutes()
    if (!watching || !viewer.connected() || minutes !== progress.minutes) {
      progress = { minutes, at: time() }
    } else if (time() - progress.at >= timing.stalledAfterMs) {
      logger.warn('No progress on this channel; trying another', { channel: watching.login })
      skipped.set(watching.id, time() + timing.skipChannelMs)
      progress = { minutes, at: time() }
    }
  }

  /**
   * Gives up on a campaign that Kick hasn't counted any watching for, when it's unlinked or may be.
   * Runs after a successful progress read; time with a lost connection isn't counted.
   */
  const leaveStalled = (): void => {
    const campaign = campaigns.find((c) => c.id === looked?.id)
    if (!looked || !campaign || !progressComplete) return
    if (!viewer.connected() || viewer.interruptions() !== looked.interruptions) return
    // A long gap isn't watching.
    const ms = Math.min(time() - looked.at, 2 * timing.checkEveryMs)
    if (!stall.watched(campaign, ms)) return
    stall.forget(campaign.id)
    stalled.set(campaign.id, reportedMinutes(campaign))
    saveStalled()
    campaigns = campaigns.map((c) => (c.id === campaign.id ? { ...c, stalled: true } : c))
    logger.warn('No progress on a campaign that may not be linked; leaving it for this run', {
      game: campaign.game.name,
      campaign: campaign.name
    })
    // Channels it made look stalled are fine for other campaigns.
    skipped.clear()
    progress = { minutes: watchedMinutes(), at: time() }
  }

  /** Picks a channel and starts watching it, trying the next when it turns out to be offline. */
  const chooseChannel = async (open: readonly Campaign[], signal: AbortSignal): Promise<void> => {
    const rank = deps.queueRank(open)
    for (;;) {
      const usable = channels.filter((c) => (skipped.get(c.id) ?? 0) <= time())
      const current = usable.find((c) => c.id === watching?.id)
      const selected = usable.find((c) => c.id === selectedId)
      const { channel } = pickChannel({
        channels: usable,
        ...(current ? { watching: current } : {}),
        ...(selected ? { selected } : {}),
        campaigns: open,
        wanted,
        ctx: ctx(),
        rank
      })
      if (!channel) {
        watching = undefined
        viewer.watch(undefined)
        return setStatus(
          'idle',
          wanted.length === 0 ? 'No campaigns to mine right now' : 'No channel to watch right now'
        )
      }
      const { live, livestreamId } = await client.channel(channel.login, signal)
      signal.throwIfAborted()
      if (live && livestreamId && live.category?.id === channel.stream?.game?.id) {
        const fresh = toKickChannel(live, channel.aclBased)
        channels = channels.map((c) => (c.id === channel.id ? fresh : c))
        if (watching?.id !== fresh.id) progress = { minutes: watchedMinutes(), at: time() }
        watching = fresh
        viewer.watch({ slug: fresh.login, channelId: fresh.id, livestreamId })
        return setStatus('watching')
      }
      channels = channels.filter((c) => c.id !== channel.id)
    }
  }

  const succeeded = (): void => {
    failedTries = 0
    failingSince = undefined
    problem = undefined
  }

  /**
   * Nothing is being watched, and no campaign waits for a claim or a link, so there's nothing to
   * ask the account about.
   */
  const canSkipProgress = (): boolean =>
    idle &&
    time() - campaignsAt < timing.campaignsEveryMs &&
    !campaigns.some(
      (c) =>
        c.stalled ||
        c.drops.some((d) => canClaimDrop(d, c, clock.now()) || awaitsConnection(d, c, clock.now()))
    )

  const check = async (signal: AbortSignal, asked: boolean): Promise<void> => {
    if (listed.length === 0 && !problem) setStatus('loading')
    if (asked || !canSkipProgress()) await loadCampaigns(signal)
    if (mode !== 'mine') return setStatus('stopped')
    await claimFinished(signal)
    leaveStalled()
    skipStalled()
    const open = stillToWatch(campaigns)
    wanted = orderWantedByQueue(
      selectWantedGames(open, deps.preferences(), clock.now()),
      open,
      deps.queueRank(open)
    )
    await loadChannels(open, signal)
    signal.throwIfAborted()
    await chooseChannel(open, signal)
    const campaign = watching
      ? activeCampaign(watching, open, wanted, ctx(), deps.queueRank(open))
      : undefined
    idle = !watching
    looked = campaign
      ? { id: campaign.id, at: time(), interruptions: viewer.interruptions() }
      : undefined
  }

  const run = async (signal: AbortSignal): Promise<void> => {
    while (!signal.aborted) {
      const { signal: woken } = wake
      const asked = waiting.splice(0)
      let wait = mode === 'mine' ? timing.checkEveryMs : timing.campaignsEveryMs
      try {
        await check(signal, asked.length > 0)
        succeeded()
        if (mode === 'mine' && idle) wait = timing.idleEveryMs
        events.emit('change', undefined)
      } catch (error) {
        if (signal.aborted) return asked.forEach((done) => done())
        if (error instanceof KickSessionError) {
          asked.forEach((done) => done())
          deps.onSessionEnded()
          return
        }
        // What was watched meanwhile isn't known to have gone uncounted.
        looked = undefined
        logger.warn('Checking Kick failed', { error: String(error) })
        const why = error instanceof Error ? error.message : String(error)
        if (deps.online?.() !== false) {
          failingSince ??= clock.now()
          failedTries++
        }
        if (failedTries >= PROBLEM_AFTER_TRIES) {
          problem = { since: failingSince!, message: why }
          setStatus('error', why)
        }
        wait = timing.retryAfterMs
      }
      asked.forEach((done) => done())
      await scheduler.sleep(wait, AbortSignal.any([signal, woken])).catch(() => undefined)
    }
  }

  const halt = (): void => {
    running?.abort()
    running = undefined
    mode = undefined
    watching = undefined
    looked = undefined
    idle = false
    viewer.watch(undefined)
    succeeded()
    waiting.splice(0).forEach((done) => done())
  }

  return {
    start(next) {
      if (mode === next) return
      halt()
      mode = next
      const own = new AbortController()
      running = own
      loop = loop.then(() => run(own.signal))
    },
    async stop() {
      halt()
      setStatus('stopped')
      await Promise.all([loop, viewer.stop()])
    },
    reload() {
      campaignsAt = Number.NEGATIVE_INFINITY
      channelsAt = Number.NEGATIVE_INFINITY
      interrupt()
    },
    refreshGames: interrupt,
    selectChannel(channelId) {
      selectedId = channelId
      interrupt()
    },
    checkNow() {
      if (!running) return Promise.resolve()
      return new Promise<void>((done) => {
        waiting.push(done)
        interrupt()
      })
    },
    async retryClaim(dropId) {
      const campaign = campaigns.find((c) => c.drops.some((d) => d.id === dropId))
      const drop = campaign?.drops.find((d) => d.id === dropId)
      if (!campaign || !drop) return { claimed: false, reason: 'That drop isn’t there any more' }
      if (drop.claimed) return { claimed: true }
      if (!running || mode === 'browse') return { claimed: false, reason: 'Sign in to Kick first' }
      if (!canClaimDrop(drop, campaign, clock.now())) {
        return {
          claimed: false,
          reason: campaign.linked ? 'It can’t be claimed any more' : 'Link your game account first'
        }
      }
      claimAfter.delete(dropId)
      const claimed = await claimDrop(campaign, drop, running.signal).catch((error: unknown) => {
        logger.warn('Claiming on Kick failed', { error: String(error) })
        return false
      })
      const reason = failures.get(dropId)?.reason
      return claimed ? { claimed } : { claimed, ...(reason ? { reason } : {}) }
    },
    campaigns: () => campaigns,
    channels: () => channels,
    syncedAt: () => syncedAt,
    snapshot() {
      const open = stillToWatch(campaigns)
      const context = ctx()
      const campaign = watching
        ? activeCampaign(watching, open, wanted, context, deps.queueRank(open))
        : undefined
      const drop = campaign ? firstEarnableDrop(campaign, context, watching) : undefined
      return {
        status,
        ...(message ? { message } : {}),
        ...(watching ? { watching } : {}),
        ...(campaign && isActive(campaign, context.now)
          ? { active: { campaign, ...(drop ? { drop } : {}) } }
          : {}),
        wanted,
        ...(selectedId ? { selectedId } : {}),
        ...(problem ? { problem } : {})
      }
    },
    onChange: (listener) => events.on('change', listener)
  }
}
