// Kick beside Twitch: its own session, miner, settings sections and database, giving the renderer
// the same views. Nothing contacts Kick until the user opens it or has a saved Kick session.
import {
  createKickClient,
  createKickViewer,
  systemScheduler,
  type HttpClient,
  type KickClient,
  type KickEndpoints,
  type WebSocketLike
} from '@tdc/api'
import type { Settings, SettingsService } from '@tdc/config'
import {
  buildQueue,
  createKickAuth,
  createKickMiner,
  hasBadgeOrEmote,
  queueOptions,
  stillToWatch,
  type Campaign,
  type ClaimNotice,
  type Connectivity,
  type KickAuth,
  type KickMinerTiming,
  type KickMode,
  type LoginWindow,
  type Queue,
  type SessionStore
} from '@tdc/core'
import type {
  CampaignView,
  CollectedDropView,
  GameSearchResult,
  HistoryView,
  MinerView
} from '@tdc/ipc-contract'
import { gameKey, systemClock, type Logger } from '@tdc/kernel'
import type { Storage } from '@tdc/storage'
import { buildHistory } from '../history/history'
import { accountFacts } from '../miner/account-facts'
import { collectedDrops } from '../miner/collected'
import { listChanges } from '../miner/list-changes'
import { pastCampaigns, snapshotOf } from '../miner/past-campaigns'
import { pruneQueueMoves } from '../miner/prune-moves'
import { campaignView, queueView, toMinerView, type ViewHistory } from '../miner/views'

const WATCH_TICK_MS = 60_000
const SNAPSHOT_EVERY_MS = 10 * 60_000
const MAX_HISTORY_CLAIMS = 5000
const MAX_COLLECTED = 100_000
/** Enough that a game Twitch's search finds too is among them, so it's marked as on both. */
const SEARCH_RESULTS = 200

export interface KickRuntime {
  auth: KickAuth
  /** Restores a saved session, if there is one. */
  start(): Promise<void>
  /** The user opened Kick: load the public campaigns even while signed out. */
  open(): void
  view(): MinerView
  onChange(listener: () => void): () => void
  reload(): void
  selectChannel(channelId: string | undefined): void
  searchGames(query: string): Promise<GameSearchResult[]>
  /** Whether Kick has a category by this name. No sign-in needed. */
  hasGame(name: string, signal?: AbortSignal): Promise<boolean>
  history(): HistoryView
  pastCampaigns(): CampaignView[]
  collected(): CollectedDropView[]
  stop(): Promise<void>
}

export function createKickRuntime(deps: {
  http: HttpClient
  endpoints: KickEndpoints
  connect: (url: string) => WebSocketLike
  store: SessionStore
  loginWindow: (client: KickClient) => LoginWindow
  settings: SettingsService
  storage: Storage
  connectivity: Connectivity
  onClaim: (notice: ClaimNotice) => void
  timing?: Partial<KickMinerTiming>
  logger: Logger
}): KickRuntime {
  const { endpoints, settings, storage, connectivity, logger } = deps
  const clock = systemClock
  const scheduler = systemScheduler
  const listeners = new Set<() => void>()
  const changed = (): void => listeners.forEach((listener) => listener())

  const client: KickClient = createKickClient({
    http: deps.http,
    endpoints,
    token: () => auth.token()
  })
  const auth: KickAuth = createKickAuth({
    user: (signal) => client.user(signal),
    store: deps.store,
    loginWindow: deps.loginWindow(client),
    logger: logger.child('auth')
  })

  /**
   * Kick's mining options, with the listed games as Kick spells them: the lists use Twitch's
   * spelling, and the miner matches names exactly.
   */
  const mining = (): Settings['kickMining'] => {
    const { kickMining } = settings.get()
    const spelled = new Map(miner.campaigns().map((c) => [gameKey(c.game.name), c.game.name]))
    const local = (game: string): string => spelled.get(gameKey(game)) ?? game
    return {
      ...kickMining,
      priority: kickMining.priority.map(local),
      exclude: kickMining.exclude.map(local)
    }
  }

  const queueOf = (campaigns: readonly Campaign[], current?: Campaign): Queue => {
    const { kickQueue } = settings.get()
    const kickMining = mining()
    return buildQueue({
      campaigns,
      preferences: kickMining,
      options: queueOptions(kickQueue),
      ctx: { now: clock.now(), preferences: kickMining },
      ...(current ? { current } : {})
    })
  }

  const miner = createKickMiner({
    client,
    viewer: createKickViewer({
      client,
      endpoints,
      connect: deps.connect,
      scheduler,
      logger: logger.child('viewer')
    }),
    preferences: mining,
    queueRank: (campaigns) => queueOf(campaigns).rank,
    clock,
    scheduler,
    logger: logger.child('miner'),
    onClaim: ({ campaign, drop }) => {
      const rewards = drop.benefits.map((b) => b.name)
      const imageUrl = drop.benefits[0]?.imageUrl
      storage.claims.record({
        dropId: drop.id,
        campaignId: campaign.id,
        gameName: campaign.game.name,
        dropName: drop.name,
        rewards,
        claimedAt: clock.now(),
        ...(imageUrl ? { imageUrl } : {})
      })
      history = undefined
      deps.onClaim({ gameName: campaign.game.name, dropName: drop.name, rewards })
    },
    onSessionEnded: () => void auth.expire(),
    ...(deps.timing ? { timing: deps.timing } : {})
  })

  // ---- the local record, for History and the Library ------------------------------------------
  let history: ViewHistory | undefined
  const historyNow = (): ViewHistory =>
    (history ??= {
      claimedAt: storage.claims.claimTimes(),
      firstSeen: storage.seen.firstSeen(),
      seenByGame: storage.seen.countByGame()
    })
  /** What was last recorded: campaigns, links and claims. Progress alone doesn't count. */
  let recorded = ''
  let snapshotAt = 0
  const record = (): void => {
    const list = miner.campaigns()
    pruneQueueMoves('kickQueue', list, { settings, storage, now: clock.now(), logger })
    // Signed out, nothing says which campaigns were earned or missed.
    if (auth.state().status !== 'signedIn' || list.length === 0) return
    const now = clock.now()
    const key = JSON.stringify(
      list.map((c) => [c.id, c.linked, c.drops.filter((d) => d.claimed).length])
    )
    try {
      if (key !== recorded) {
        storage.seen.record(
          list.map((c) => ({ id: c.id, gameId: c.game.id, gameName: c.game.name, name: c.name })),
          now
        )
        const { enableBadgesEmotes } = settings.get().kickMining
        storage.seen.updateStandings(
          list.map((c) => ({
            id: c.id,
            startsAt: c.startsAt,
            endsAt: c.endsAt,
            dropsTotal: c.drops.length,
            dropsClaimed: c.drops.filter((d) => d.claimed).length,
            earnable: hasBadgeOrEmote(c) ? enableBadgesEmotes : c.linked
          })),
          now
        )
        history = undefined
      }
      if (key !== recorded || now.getTime() - snapshotAt >= SNAPSHOT_EVERY_MS) {
        storage.snapshots.save(
          list.map((c) => snapshotOf(campaignView(c, now, historyNow()))),
          now
        )
        snapshotAt = now.getTime()
      }
      recorded = key
    } catch (error) {
      logger.warn('Saving the Kick history failed', { error })
    }
  }
  const recordEvent = (kind: string, data: Record<string, unknown> = {}): void => {
    try {
      storage.events.record(kind, data, clock.now())
    } catch (error) {
      logger.warn('Saving the Kick history failed', { error, kind })
    }
  }
  /** Counts `spanMs` of watching, while something is watched. */
  const countWatching = (spanMs: number): void => {
    const { watching, active } = miner.snapshot()
    const game = active?.campaign.game.name ?? watching?.stream?.game?.name
    if (!watching || !game) return
    try {
      storage.watched.count(
        {
          channelLogin: watching.login,
          channelName: watching.displayName ?? watching.login,
          gameName: game,
          ...(active ? { campaignId: active.campaign.id, campaignName: active.campaign.name } : {})
        },
        clock.now(),
        spanMs,
        3 * WATCH_TICK_MS
      )
    } catch (error) {
      logger.warn('Saving what was watched on Kick failed', { error })
    }
  }
  let countedAt = 0
  const watchTimer = setInterval(() => {
    countedAt = clock.now().getTime()
    countWatching(WATCH_TICK_MS)
  }, WATCH_TICK_MS)
  watchTimer.unref?.()
  /** When the channel being watched was picked. */
  let watched: { id: string; since: number } | undefined
  const offWatched = miner.onChange(() => {
    const { watching } = miner.snapshot()
    if (watching?.id !== watched?.id) {
      watched = watching ? { id: watching.id, since: clock.now().getTime() } : undefined
    }
  })
  /**
   * The part of a minute not yet counted, when the user pauses: so the saved history names the
   * campaign that was being collected.
   */
  const countBeforePause = (): void => {
    if (!watched) return
    const spanMs = clock.now().getTime() - Math.max(countedAt, watched.since)
    if (spanMs > 0) countWatching(Math.min(spanMs, WATCH_TICK_MS))
  }

  // ---- when it runs ---------------------------------------------------------------------------
  let opened = false
  let mode: KickMode | undefined
  const follow = (): void => {
    const { status } = auth.state()
    const online = connectivity.state() === 'online'
    const next: KickMode | undefined =
      !online || status === 'restoring' || status === 'signingIn'
        ? undefined
        : status === 'signedIn'
          ? settings.get().kickQueue.paused
            ? 'paused'
            : 'mine'
          : opened
            ? 'browse'
            : undefined
    if (next !== mode) {
      mode = next
      if (next) miner.start(next)
      else void miner.stop()
    }
    changed()
  }

  const offs = [
    offWatched,
    auth.onChange(follow),
    connectivity.onChange(follow),
    miner.onChange(() => {
      record()
      changed()
    }),
    settings.subscribe((next, previous) => {
      const before = [previous.kickMining, { ...previous.kickQueue, paused: false }]
      const after = [next.kickMining, { ...next.kickQueue, paused: false }]
      if (next.kickQueue.paused !== previous.kickQueue.paused) {
        recordEvent(next.kickQueue.paused ? 'paused' : 'resumed')
        if (next.kickQueue.paused) countBeforePause()
        follow()
      }
      if (JSON.stringify(before) === JSON.stringify(after)) return
      for (const change of listChanges(next.kickMining, previous.kickMining)) {
        recordEvent('list', change)
      }
      if (mode === 'mine') miner.refreshGames()
      changed()
    })
  ]

  const pausedBecause = (): string | undefined => {
    if (connectivity.state() === 'offline') {
      return 'Offline: mining resumes when the connection is back'
    }
    if (connectivity.state() === 'asleep') return 'The computer is asleep'
    if (auth.state().status === 'signedIn' && settings.get().kickQueue.paused) return 'Paused'
    return undefined
  }

  return {
    auth,
    start: () => auth.start(),
    open() {
      if (opened) return
      opened = true
      follow()
    },
    view() {
      const snapshot = miner.snapshot()
      const campaigns = miner.campaigns()
      const { kickQueue } = settings.get()
      const base = toMinerView(
        snapshot,
        campaigns,
        miner.channels(),
        { now: clock.now(), preferences: mining() },
        historyNow()
      )
      const avatarUrl = auth.avatarUrl()
      const syncedAt = miner.syncedAt()
      const message = pausedBecause()
      return {
        ...base,
        ...(message ? { status: 'paused' as const, message } : {}),
        ...(kickQueue.paused ? { userPaused: true } : {}),
        ...(avatarUrl ? { avatarUrl } : {}),
        ...(syncedAt ? { lastSyncAt: syncedAt.toISOString() } : {}),
        ...accountFacts(storage, clock.now()),
        queue: queueView(queueOf(stillToWatch(campaigns), snapshot.active?.campaign))
      }
    },
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    reload: () => miner.reload(),
    selectChannel: (channelId) => miner.selectChannel(channelId),
    async searchGames(query) {
      const found = await client.searchCategories(query, SEARCH_RESULTS)
      return found.map(({ id, name, slug, imageUrl }) => ({
        id,
        name,
        ...(imageUrl ? { boxArtUrl: imageUrl } : {}),
        ...(slug ? { slug } : {})
      }))
    },
    hasGame: (name, signal) => client.hasCategory(name, signal),
    history: () =>
      buildHistory({
        claims: storage.claims.recent(MAX_HISTORY_CLAIMS),
        seen: storage.seen.all(),
        sessions: storage.watched.since(new Date(0)),
        events: storage.events.all(),
        now: clock.now()
      }),
    pastCampaigns: () =>
      pastCampaigns(storage.snapshots.all(), new Set(miner.campaigns().map((c) => c.id))),
    collected() {
      const current = miner.campaigns()
      return collectedDrops({
        claims: storage.claims.recent(MAX_COLLECTED),
        campaigns: [
          ...current.map((c) => campaignView(c, clock.now(), historyNow())),
          ...pastCampaigns(storage.snapshots.all(), new Set(current.map((c) => c.id)))
        ],
        names: new Map(storage.seen.all().map((s) => [s.id, s.name]))
      })
    },
    async stop() {
      clearInterval(watchTimer)
      offs.forEach((off) => off())
      await miner.stop()
    }
  }
}
