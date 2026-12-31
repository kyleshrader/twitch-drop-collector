// The miner: keeps the inventory current, picks the best channel, watches it, follows live
// events and claims drops. A port of upstream's main loop (docs/port-plan.md §3), restructured:
// the miner's own actions run one at a time through a queue, every decision is a pure rule from
// ../domain, and the services do the I/O.
import {
  checkShape,
  gql,
  pubsubTopics,
  type ApiMonitor,
  GqlError,
  type GqlClient,
  type RealtimeSource
} from '@tdc/api'
import { AbortError, createEmitter, type Clock, type Logger, type Scheduler } from '@tdc/kernel'
import type { ChannelService } from '../channels/channel-service'
import {
  canEarnCampaign,
  canEarnDrop,
  firstEarnableDrop,
  isUnlinked,
  type EarnContext
} from '../domain/rules'
import {
  activeCampaign,
  canWatch,
  maintenanceTriggers,
  orderWantedByQueue,
  pickChannel,
  selectWantedGames,
  shouldSwitch,
  type CampaignRank
} from '../domain/selection'
import { createStallGuard, UNLINKED_STALL_MS } from '../domain/stall'
import type { Campaign, Channel, Drop, Game, MiningPreferences, Stream } from '../domain/types'
import type { InventoryService } from '../inventory/inventory-service'
import type { WatchService } from '../watch/watch-service'
import { DropEvent, NotificationEvent, REWARD_NOTIFICATION_TYPES, StreamStateEvent } from './events'

export type MinerStatus = 'stopped' | 'loading' | 'idle' | 'watching' | 'error'

export interface MinerSnapshot {
  status: MinerStatus
  /** Why the miner is idle or in error. */
  message?: string
  watching?: Channel
  /** What watching is progressing right now. */
  active?: { campaign: Campaign; drop?: Drop }
  wanted: readonly Game[]
  /** The channel the user picked, while the pick stands (it's followed only when watchable). */
  selectedId?: string
  /** While the campaigns load for the first time: how many are in. */
  loading?: { loaded: number; total: number }
  /** Several tries in a row failed while there's a connection; still tried every so often. */
  problem?: { since: Date; message: string }
}

/** Failed tries in a row before it's a problem, so a short hiccup doesn't show. */
export const PROBLEM_AFTER_TRIES = 3

export interface ClaimNotice {
  gameName: string
  dropName: string
  rewards: string[]
}

export interface Miner {
  start(): void
  stop(): Promise<void>
  /** Full reload: inventory, claims, games, channels. */
  reload(): void
  /** Re-pick games and channels with the current campaigns (e.g. after settings change). */
  refreshGames(): void
  /** Watch this channel while it's watchable (undefined: let the miner choose). */
  selectChannel(channelId: string | undefined): void
  snapshot(): MinerSnapshot
  onChange(listener: (snapshot: MinerSnapshot) => void): () => void
}

export interface MinerTiming {
  /** Stream-up events arrive before the stream is really up (upstream: 120s). */
  streamUpDelayMs: number
  /** After a claim, Twitch needs a moment before the next drop can start. */
  claimSettleMs: number
  claimPollMs: number
  claimPolls: number
  /** After a failed claim: watching goes on this long before asking Twitch again. */
  claimAgainAfterMs: number
  /** Without progress for this long, ask Twitch, then estimate. */
  progressStaleMs: number
  /** Full reload interval (upstream: hourly). */
  reloadEveryMs: number
  /** Wait before retrying a failed reload. */
  retryAfterMs: number
  /** How often channels are looked at again while none of them counts. */
  idleCheckMs: number
}

export const DEFAULT_TIMING: MinerTiming = {
  streamUpDelayMs: 120_000,
  claimSettleMs: 4_000,
  claimPollMs: 2_000,
  claimPolls: 8,
  claimAgainAfterMs: 5 * 60_000,
  progressStaleMs: 60_000,
  reloadEveryMs: 60 * 60 * 1000,
  retryAfterMs: 60 * 1000,
  idleCheckMs: 60 * 1000
}

export function createMiner(deps: {
  inventory: InventoryService
  channels: ChannelService
  watch: WatchService
  realtime: RealtimeSource
  gql: GqlClient
  userId: () => string
  preferences: () => MiningPreferences
  /** The Up next queue's ranking, when the queue drives mining (undefined: classic rules). */
  queueRank?: () => CampaignRank | undefined
  clock: Clock
  scheduler: Scheduler
  logger: Logger
  onClaim?: (notice: ClaimNotice) => void
  timing?: Partial<MinerTiming>
  /** Told about PubSub messages that suggest Twitch changed them. */
  monitor?: ApiMonitor
  /** False while there's no connection, so failures then aren't counted. */
  online?: () => boolean
  /** Twitch answered 401: the session needs checking. */
  onSessionRejected?: () => void
}): Miner {
  const { inventory, channels, watch, realtime, clock, scheduler, logger } = deps
  const timing = { ...DEFAULT_TIMING, ...deps.timing }
  const events = createEmitter<{ change: MinerSnapshot }>({
    onListenerError: (error) => logger.error('Miner listener failed', { error })
  })

  let status: MinerStatus = 'stopped'
  let message: string | undefined
  let wanted: readonly Game[] = []
  let selectedId: string | undefined
  let lastProgressAt = 0
  const stall = createStallGuard()
  /** The campaign seen being watched at the last progress check, and when. */
  let looked: { id: string; at: number } | undefined
  let running: AbortController | undefined
  let maintenance: AbortController | undefined
  let hourly: AbortController | undefined
  let idleCheck: AbortController | undefined
  let failures = 0
  let failingSince: Date | undefined
  let problem: MinerSnapshot['problem']
  let loading: MinerSnapshot['loading']
  /** Campaigns are in since this start: later reloads happen quietly. */
  let loadedOnce = false
  const pendingOnline = new Map<string, AbortController>()
  /** Drops whose failed claim is looked at again in a while. */
  const pendingClaims = new Set<string>()
  const channelTopics = new Map<string, () => void>()
  const unsubscribeUser: (() => void)[] = []

  const ctx = (): EarnContext => ({ now: clock.now(), preferences: deps.preferences() })
  const rank = (): CampaignRank | undefined => deps.queueRank?.()
  const watching = (): Channel | undefined => {
    const current = watch.watching()
    return current ? (channels.get(current.id) ?? current) : undefined
  }

  const snapshot = (): MinerSnapshot => {
    const channel = watching()
    const context = ctx()
    const campaign = channel
      ? activeCampaign(channel, inventory.campaigns(), wanted, context, rank())
      : undefined
    const drop = campaign ? firstEarnableDrop(campaign, context, channel) : undefined
    return {
      status,
      ...(message ? { message } : {}),
      ...(channel ? { watching: channel } : {}),
      ...(campaign ? { active: { campaign, ...(drop ? { drop } : {}) } } : {}),
      wanted,
      ...(selectedId ? { selectedId } : {}),
      ...(loading ? { loading } : {}),
      ...(problem ? { problem } : {})
    }
  }
  const publish = (): void => events.emit('change', snapshot())
  const setStatus = (next: MinerStatus, why?: string): void => {
    status = next
    message = why
    publish()
  }

  // The miner's own actions run one at a time, in order.
  let queue: Promise<void> = Promise.resolve()
  const enqueue = (name: string, task: () => Promise<void>): void => {
    queue = queue.then(async () => {
      if (!running) return
      try {
        await task()
      } catch (error) {
        if (error instanceof AbortError || !running) return
        logger.error(`Miner task failed: ${name}`, { error })
        failed(error)
      }
    })
  }

  const succeeded = (): void => {
    failures = 0
    failingSince = undefined
    problem = undefined
  }

  const failed = (error: unknown): void => {
    if (error instanceof GqlError && error.message.endsWith('HTTP 401')) deps.onSessionRejected?.()
    const why = error instanceof Error ? error.message : String(error)
    loading = undefined
    if (deps.online?.() !== false) {
      failingSince ??= clock.now()
      failures++
    }
    if (failures >= PROBLEM_AFTER_TRIES) {
      problem = { since: failingSince!, message: why }
      setStatus('error', why)
    } else {
      publish()
    }
    scheduleRetry()
  }

  /** Sleeps unless the miner stops (or `extra` aborts). False when cut short. */
  const sleep = async (ms: number, extra?: AbortSignal): Promise<boolean> => {
    if (!running) return false
    const signal = extra ? AbortSignal.any([running.signal, extra]) : running.signal
    try {
      await scheduler.sleep(ms, signal)
      return true
    } catch {
      return false
    }
  }

  // ---- choosing what to watch ---------------------------------------------------------------

  const switchChannel = (): void => {
    const current = watching()
    const selected = selectedId ? channels.get(selectedId) : undefined
    const pick = pickChannel({
      channels: channels.channels(),
      ...(current ? { watching: current } : {}),
      ...(selected ? { selected } : {}),
      campaigns: inventory.campaigns(),
      wanted,
      ctx: ctx(),
      ...(rank() ? { rank: rank()! } : {})
    })
    if (pick.channel) {
      if (pick.channel.id !== current?.id) lastProgressAt = clock.now().getTime()
      watch.watch(pick.channel)
      idleCheck?.abort()
      idleCheck = undefined
      setStatus('watching')
    } else {
      watch.watch(undefined)
      setStatus(
        'idle',
        wanted.length === 0 ? 'No campaigns to mine right now' : 'No channel to watch right now'
      )
      if (wanted.length > 0) checkAgainSoon()
    }
  }

  /** A channel going live in a directory sends nothing, so idle channels are looked at again. */
  const checkAgainSoon = (): void => {
    if (idleCheck) return
    const control = new AbortController()
    idleCheck = control
    void sleep(timing.idleCheckMs, control.signal).then((due) => {
      if (idleCheck === control) idleCheck = undefined
      if (due) enqueue('idle check', gamesUpdate)
    })
  }

  const syncChannelTopics = (): void => {
    const desired = new Map<string, string>()
    for (const c of channels.channels()) {
      desired.set(pubsubTopics.channelStreamState(c.id), c.id)
      desired.set(pubsubTopics.channelSettingsUpdate(c.id), c.id)
    }
    for (const [topic, off] of channelTopics) {
      if (!desired.has(topic)) {
        off()
        channelTopics.delete(topic)
      }
    }
    for (const [topic, channelId] of desired) {
      if (channelTopics.has(topic)) continue
      const handler = topic.startsWith('video-playback-by-id.')
        ? (payload: unknown) => onStreamState(channelId, payload)
        : () => checkOnlineLater(channelId)
      channelTopics.set(topic, realtime.subscribe(topic, handler))
    }
  }

  const scheduleMaintenance = (): void => {
    maintenance?.abort()
    const control = new AbortController()
    maintenance = control
    const now = clock.now().getTime()
    // Campaign or drop windows opening or closing within the hour: re-pick channels then.
    for (const at of maintenanceTriggers(inventory.campaigns(), ctx())) {
      void sleep(at.getTime() - now, control.signal).then((due) => {
        if (due) enqueue('maintenance', gamesUpdate)
      })
    }
  }

  const scheduleReload = (): void => {
    hourly?.abort()
    const control = new AbortController()
    hourly = control
    void sleep(timing.reloadEveryMs, control.signal).then((due) => {
      if (due) enqueue('hourly reload', reloadTask)
    })
  }

  const scheduleRetry = (): void => {
    maintenance?.abort()
    const control = new AbortController()
    maintenance = control
    void sleep(timing.retryAfterMs, control.signal).then((due) => {
      if (due) enqueue('retry reload', reloadTask)
    })
  }

  const gamesUpdate = async (): Promise<void> => {
    // Stopping cuts a task off between its steps: a paused miner asks and picks nothing more.
    const signal = running?.signal
    if (!signal) return
    const campaigns = inventory.campaigns()
    wanted = selectWantedGames(campaigns, deps.preferences(), clock.now())
    const queueRank = rank()
    if (queueRank) wanted = orderWantedByQueue(wanted, campaigns, queueRank)
    await channels.refresh({ campaigns, wanted, ctx: ctx() }, signal)
    if (signal.aborted) return
    syncChannelTopics()
    succeeded()
    switchChannel()
    scheduleMaintenance()
  }

  const reloadTask = async (): Promise<void> => {
    const signal = running?.signal
    if (!signal) return
    // While failing, the tries stay quiet: the view keeps saying what it said.
    if (!loadedOnce && !problem) setStatus('loading')
    await inventory.refresh(signal, (loaded, total) => {
      if (loadedOnce || total === 0) return
      loading = { loaded, total }
      publish()
    })
    if (signal.aborted) return
    loading = undefined
    loadedOnce = true
    scheduleReload()
    for (const drop of await inventory.claimAll(signal)) announceClaim(drop.id)
    if (signal.aborted) return
    recheckFailedClaims()
    await gamesUpdate()
  }

  // ---- live events ---------------------------------------------------------------------------

  /** A channel's stream changed (from `before` to `after`): switch if it matters. */
  const channelUpdated = (channelId: string): void => {
    const channel = channels.get(channelId)
    const current = watching()
    if (!channel) return
    const campaigns = inventory.campaigns()
    if (current?.id === channelId && !canWatch(channel, campaigns, wanted, ctx())) {
      logger.info('Watched channel no longer qualifies; switching', { channel: channel.login })
      switchChannel()
    } else if (shouldSwitch(channel, current, campaigns, wanted, ctx(), rank())) {
      switchChannel()
    } else {
      publish()
    }
  }

  /** Stream-up and settings changes are confirmed after a delay, as upstream. */
  const checkOnlineLater = (channelId: string): void => {
    if (pendingOnline.has(channelId)) return
    const control = new AbortController()
    pendingOnline.set(channelId, control)
    void sleep(timing.streamUpDelayMs, control.signal).then((due) => {
      pendingOnline.delete(channelId)
      if (!due) return
      enqueue('stream check', async () => {
        await channels.updateStream(channelId, running?.signal)
        channelUpdated(channelId)
      })
    })
  }

  const onStreamState = (channelId: string, payload: unknown): void => {
    const parsed = checkShape(
      deps.monitor,
      'pubsub',
      'video-playback-by-id',
      StreamStateEvent,
      payload
    )
    if (!parsed.success) return
    const { type, viewers } = parsed.data
    if (type === 'viewcount') {
      if (!channels.get(channelId)?.stream) checkOnlineLater(channelId)
      else if (viewers !== undefined) channels.setViewers(channelId, viewers)
    } else if (type === 'stream-down') {
      pendingOnline.get(channelId)?.abort()
      pendingOnline.delete(channelId)
      const before: Stream | undefined = channels.setOffline(channelId)
      if (before) channelUpdated(channelId)
    } else if (type === 'stream-up') {
      checkOnlineLater(channelId)
    }
  }

  const announceClaim = (dropId: string): void => {
    const found = inventory.find(dropId)
    if (!found) return
    deps.onClaim?.({
      gameName: found.campaign.game.name,
      dropName: found.drop.name,
      rewards: found.drop.benefits.map((b) => b.name)
    })
  }

  /**
   * A claim that failed: Twitch may have counted it after all, or need a little longer. Watching
   * goes on for a few minutes, then the drop's status is read again and, still unclaimed, claimed
   * once more. If that fails too, the miner moves on; the user can still try again.
   */
  const recheckFailedClaims = (): void => {
    const waiting = inventory
      .campaigns()
      .flatMap((c) => c.drops.filter((d) => d.claimFailed && !d.claimFailed.final && !d.claimed))
    for (const { id } of waiting) {
      if (pendingClaims.has(id)) continue
      pendingClaims.add(id)
      void sleep(timing.claimAgainAfterMs).then((due) => {
        pendingClaims.delete(id)
        if (due) enqueue('claim again', () => claimAgain(id))
      })
    }
  }

  const claimAgain = async (dropId: string): Promise<void> => {
    const signal = running?.signal
    if (!signal || inventory.find(dropId)?.drop.claimed) return
    await inventory.refresh(signal)
    if (signal.aborted) return
    const found = inventory.find(dropId)
    if (found && !found.drop.claimed) {
      const { claimed } = await inventory.retryClaim(dropId, signal)
      if (signal.aborted) return
      if (claimed) announceClaim(dropId)
      else {
        inventory.stopWaitingForClaim(dropId)
        logger.warn('Still couldn’t claim a drop; moving on', { drop: found.drop.name })
      }
    }
    await gamesUpdate()
  }

  const claimFlow = async (dropId: string, claimId: string): Promise<void> => {
    inventory.setClaimId(dropId, claimId)
    if (await inventory.claim(dropId, running?.signal)) announceClaim(dropId)
    recheckFailedClaims()
    // The next drop can start once Twitch moves the session off the claimed drop.
    if (!(await sleep(timing.claimSettleMs))) return
    const channel = watching()
    if (channel) {
      for (let i = 0; i < timing.claimPolls; i++) {
        const { currentUser } = await deps.gql.request(
          gql.CurrentDrop,
          { channelId: channel.id },
          running?.signal
        )
        const session = currentUser.dropCurrentSession
        if (!session || session.dropID !== dropId) break
        if (!(await sleep(timing.claimPollMs))) return
      }
    }
    const campaign = inventory.find(dropId)?.campaign
    if (channel && campaign && canEarnCampaign(campaign, ctx(), channel)) {
      lastProgressAt = clock.now().getTime()
      watch.restart()
      publish()
    } else {
      await reloadTask()
    }
  }

  const onDropEvent = (payload: unknown): void => {
    // Only the event types we use are checked: Twitch sends others we have no use for.
    const type = (payload as { type?: unknown } | null)?.type
    if (type !== 'drop-progress' && type !== 'drop-claim') return
    const parsed = checkShape(deps.monitor, 'pubsub', 'user-drop-events', DropEvent, payload)
    if (!parsed.success) return
    const event = parsed.data
    if (event.type === 'drop-claim') {
      enqueue('claim', () => claimFlow(event.data.drop_id, event.data.drop_instance_id))
      return
    }
    const found = inventory.find(event.data.drop_id)
    const channel = watching()
    if (
      found &&
      canEarnDrop(found.drop, found.campaign, clock.now()) &&
      canEarnCampaign(found.campaign, ctx(), channel)
    ) {
      inventory.updateDropMinutes(event.data.drop_id, event.data.current_progress_min)
      lastProgressAt = clock.now().getTime()
      logger.debug('Progress from Twitch', {
        drop: found.drop.name,
        minutes: event.data.current_progress_min
      })
      publish()
    }
  }

  const onNotification = (payload: unknown): void => {
    const parsed = checkShape(
      deps.monitor,
      'pubsub',
      'onsite-notifications',
      NotificationEvent,
      payload
    )
    const notification = parsed.success ? parsed.data.data?.notification : undefined
    if (parsed.data?.type !== 'create-notification' || !notification) return
    if (!REWARD_NOTIFICATION_TYPES.has(notification.type)) return
    enqueue('reward notification', async () => {
      await deps.gql
        .request(gql.DeleteNotification, { notificationId: notification.id }, running?.signal)
        .catch((error: unknown) => logger.warn('Could not dismiss a notification', { error }))
      await reloadTask()
    })
  }

  /** Counts the watching since the last check towards the stall guard. */
  const countStall = (channel: Channel): void => {
    const now = clock.now().getTime()
    const campaign = activeCampaign(channel, inventory.campaigns(), wanted, ctx(), rank())
    if (!campaign) {
      looked = undefined
      return
    }
    // A long gap isn't watching.
    const ms = looked?.id === campaign.id ? Math.min(now - looked.at, timing.progressStaleMs) : 0
    looked = { id: campaign.id, at: now }
    if (stall.watched(campaign, ms)) enqueue('stall check', () => confirmStall(campaign.id))
  }

  /**
   * Twitch may count watching without saying so live, so the inventory is read before giving an
   * unlinked campaign up.
   */
  const confirmStall = async (campaignId: string): Promise<void> => {
    const signal = running?.signal
    if (!signal) return
    await inventory.refresh(signal)
    if (signal.aborted) return
    const campaign = inventory.campaigns().find((c) => c.id === campaignId)
    if (campaign && !campaign.stalled && stall.watched(campaign, 0)) {
      stall.forget(campaignId)
      inventory.markStalled(campaignId)
      logger.warn('No progress on an unlinked campaign; leaving it for this run', {
        game: campaign.game.name,
        campaign: campaign.name
      })
    }
    await gamesUpdate()
  }

  /** ~15s after each watch: if Twitch has gone quiet, ask it, else estimate a minute. */
  const onProgressCheck = (channel: Channel): void => {
    countStall(channel)
    if (clock.now().getTime() - lastProgressAt < timing.progressStaleMs) return
    enqueue('progress check', async () => {
      const { currentUser } = await deps.gql.request(
        gql.CurrentDrop,
        { channelId: channel.id },
        running?.signal
      )
      const session = currentUser.dropCurrentSession
      const found = session?.dropID ? inventory.find(session.dropID) : undefined
      if (session && found && canEarnCampaign(found.campaign, ctx(), channel)) {
        inventory.updateDropMinutes(session.dropID, session.currentMinutesWatched)
        lastProgressAt = clock.now().getTime()
        logger.debug('Progress from the current-drop query', {
          drop: found.drop.name,
          minutes: session.currentMinutesWatched
        })
        publish()
        return
      }
      const campaign = activeCampaign(channel, inventory.campaigns(), wanted, ctx(), rank())
      if (!campaign) return
      const { reachedCap } = inventory.bumpEstimatedMinutes(campaign.id, ctx(), channel)
      lastProgressAt = clock.now().getTime()
      logger.debug('No progress from Twitch; estimated a minute', { campaign: campaign.name })
      // The estimates running out is the same silence the stall guard waits for.
      if (reachedCap && isUnlinked(campaign) && stall.watched(campaign, UNLINKED_STALL_MS)) {
        await confirmStall(campaign.id)
      } else if (reachedCap) {
        logger.warn('Twitch stopped reporting progress for too long; switching', {
          channel: channel.login
        })
        switchChannel()
      } else {
        publish()
      }
    })
  }

  // ---- lifecycle -----------------------------------------------------------------------------

  return {
    start() {
      if (running) return
      running = new AbortController()
      succeeded()
      loadedOnce = false
      const userId = deps.userId()
      unsubscribeUser.push(
        realtime.subscribe(pubsubTopics.userDrops(userId), onDropEvent),
        realtime.subscribe(pubsubTopics.userNotifications(userId), onNotification),
        watch.onProgressCheck(onProgressCheck),
        watch.onTick((tick) => {
          if (tick.ok) return
          looked = undefined // a failed watch doesn't count
          enqueue('watch failed', async () => {
            await channels.updateStream(tick.channel.id, running?.signal)
            channelUpdated(tick.channel.id)
          })
        })
      )
      realtime.start()
      watch.start()
      enqueue('reload', reloadTask)
    },

    async stop() {
      if (!running) return
      running.abort()
      running = undefined
      looked = undefined
      maintenance?.abort()
      hourly?.abort()
      idleCheck?.abort()
      idleCheck = undefined
      loading = undefined
      succeeded()
      for (const control of pendingOnline.values()) control.abort()
      pendingOnline.clear()
      for (const off of [...unsubscribeUser.splice(0), ...channelTopics.values()]) off()
      channelTopics.clear()
      watch.watch(undefined)
      await Promise.all([watch.stop(), realtime.stop(), queue])
      setStatus('stopped')
    },

    reload: () => enqueue('reload', reloadTask),
    refreshGames: () => enqueue('games update', gamesUpdate),
    selectChannel(channelId) {
      selectedId = channelId
      publish()
      enqueue('select channel', async () => {
        switchChannel()
        const picked = channelId ? channels.get(channelId) : undefined
        if (picked && watching()?.id !== picked.id) {
          logger.info('The picked channel would progress nothing; not switching', {
            channel: picked.login
          })
        }
      })
    },
    snapshot,
    onChange: (listener) => events.on('change', listener)
  }
}
