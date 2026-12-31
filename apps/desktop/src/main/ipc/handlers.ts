import type { App, Shell } from 'electron'
import type { z } from 'zod'
import type { SettingsService } from '@tdc/config'
import type { AuthService, KickAuth } from '@tdc/core'
import type {
  ApiCheckResult,
  ApiHealthView,
  ApiIssuesView,
  AppInfo,
  AuthStateView,
  CampaignView,
  ChannelView,
  CollectedDropView,
  GameSearchResult,
  GamePlatforms,
  ItemView,
  HistoryView,
  MinerView,
  MiniPlayerView,
  NetworkTestInput,
  NetworkTestResult,
  SaveItemSheetInput,
  SettingsView,
  ShowInput,
  SteamMatch,
  SteamView,
  UpdateView
} from '@tdc/ipc-contract'
import type { ApiHealth } from '../api-issues/api-health'
import type { ApiIssueLog } from '../api-issues/api-issues'
import { demoIssue } from '../api-issues/demo'
import { reportUrl } from '../api-issues/report'
import type { ApiCallOutcome } from '../miner/runtime'
import { isSafeExternalUrl } from '../policy'
import type { MiniPlayer } from '../shell/mini-player'
import type { QuitGuard } from '../shell/quit-guard'
import type { SteamLookup } from '../steam/lookup'
import type { GamePlatformsService } from '../steam/game-platforms'
import type { SteamConnect } from '../steam/connect'
import type { SteamLibrary } from '../steam/steam-library'
import type { Updater } from '../updates/updater'
import type { InvokeHandlers } from './router'

export function createInvokeHandlers(deps: {
  app: Pick<App, 'getName' | 'getVersion' | 'quit'>
  shell: Pick<Shell, 'openExternal' | 'openPath'>
  platform: string
  logsFolder: string
  settings: Pick<SettingsService, 'get' | 'update' | 'remember'>
  auth: Pick<AuthService, 'state' | 'signIn' | 'cancelSignIn' | 'signOut'>
  miner: {
    view(): MinerView
    reload(): void
    selectChannel(channelId: string | undefined, campaignId?: string): void | Promise<void>
    checkLink(game: string): void
    retryClaim(dropId: string): Promise<{ claimed: boolean; reason?: string }>
    campaignChannels(campaignId: string): Promise<ChannelView[]>
    searchGames(query: string): Promise<GameSearchResult[]>
    apiCalls(): string[]
    checkApi(only?: string): Promise<ApiCallOutcome[]>
    history(): HistoryView
    pastCampaigns(): CampaignView[]
    collected(): CollectedDropView[]
  }
  kick: {
    auth: Pick<KickAuth, 'state' | 'signIn' | 'cancelSignIn' | 'signOut'>
    /** Kick was opened: load its campaigns, if that hasn't happened yet. */
    open(): void
    view(): MinerView
    reload(): void
    selectChannel(channelId: string | undefined, campaignId?: string): void | Promise<void>
    checkLink(game: string): void
    retryClaim(dropId: string): Promise<{ claimed: boolean; reason?: string }>
    campaignChannels(campaignId: string): Promise<ChannelView[]>
    searchGames(query: string): Promise<GameSearchResult[]>
    history(): HistoryView
    pastCampaigns(): CampaignView[]
    collected(): CollectedDropView[]
  }
  steam: Pick<SteamLibrary, 'view'>
  steamConnect: Pick<SteamConnect, 'connect' | 'checkAgain' | 'cancel' | 'disconnect'>
  gamePlatforms: Pick<GamePlatformsService, 'find'>
  itemViews: {
    list(): ItemView[]
    saveSheet(input: SaveItemSheetInput): Promise<boolean>
  }
  miniPlayer: Pick<MiniPlayer, 'view' | 'toggle' | 'close' | 'change' | 'resize' | 'drag'>
  /** Shows the main window (opening it if needed) on what was asked for. */
  openFullWindow: (show: ShowInput) => void
  /** The answer to the quit question. */
  quitGuard: Pick<QuitGuard, 'answer'>
  networkTest: (input: z.output<typeof NetworkTestInput>) => Promise<NetworkTestResult>
  /** Brings a platform's open sign-in window to the front. */
  signInWindows: { twitch(): boolean; kick(): boolean }
  kickIssues: {
    log: Pick<ApiIssueLog, 'view' | 'get' | 'dismiss'>
    health: Pick<ApiHealth, 'view'>
    calls: { names(): string[]; run(only?: string): Promise<ApiCallOutcome[]> }
    redact: (value: unknown) => unknown
  }
  steamLookup: Pick<SteamLookup, 'find'>
  apiIssues: Pick<ApiIssueLog, 'view' | 'get' | 'dismiss' | 'report'>
  apiHealth: Pick<ApiHealth, 'view'>
  /** Redacts what Test calls show (api-issues/redact.ts). */
  redact: (value: unknown) => unknown
  updates: Pick<
    Updater,
    'view' | 'check' | 'download' | 'cancelDownload' | 'install' | 'dismiss' | 'skip'
  >
}): InvokeHandlers {
  const { app, shell, platform, settings, auth, miner, kick, updates, apiIssues } = deps
  const { miniPlayer } = deps
  return {
    'app:getInfo': (): AppInfo => ({ name: app.getName(), version: app.getVersion(), platform }),
    'app:quit': (): { quitting: true } => {
      // After the reply has gone out.
      setImmediate(() => app.quit())
      return { quitting: true }
    },
    // A fixed folder chosen by main; the renderer can't name a path.
    'app:openLogsFolder': async (): Promise<{ opened: boolean }> => ({
      opened: (await shell.openPath(deps.logsFolder)) === ''
    }),
    'shell:openExternal': async ({ url }): Promise<{ opened: boolean }> => {
      // The schema already requires https; this keeps main's own rule authoritative.
      if (!isSafeExternalUrl(url)) return { opened: false }
      await shell.openExternal(url)
      return { opened: true }
    },
    // The transport and config schemas are the same shape (checked by settings-contract.test.ts).
    'settings:get': (): SettingsView => settings.get(),
    'settings:update': (patch): Promise<SettingsView> => settings.update(patch),
    // AuthState carries no token, and the output schema strips anything it doesn't declare.
    'auth:getState': (): AuthStateView => auth.state(),
    'auth:signIn': ({ method }): { started: true } => {
      void auth.signIn(method)
      return { started: true }
    },
    'auth:cancelSignIn': (): AuthStateView => {
      auth.cancelSignIn()
      return auth.state()
    },
    'auth:signOut': async (): Promise<AuthStateView> => {
      await auth.signOut()
      return auth.state()
    },
    'miner:getState': (): MinerView => miner.view(),
    'miner:reload': (): { queued: true } => {
      miner.reload()
      return { queued: true }
    },
    'miner:selectChannel': async ({ channelId, campaignId }): Promise<{ queued: true }> => {
      await miner.selectChannel(channelId, campaignId)
      return { queued: true }
    },
    'miner:checkLink': ({ game }): { queued: true } => {
      miner.checkLink(game)
      return { queued: true }
    },
    'miner:retryClaim': ({ dropId }): Promise<{ claimed: boolean; reason?: string }> =>
      miner.retryClaim(dropId),
    'miner:campaignChannels': ({ campaignId }): Promise<ChannelView[]> =>
      miner.campaignChannels(campaignId),
    'games:search': ({ query }): Promise<GameSearchResult[]> => miner.searchGames(query),
    'apiIssues:getState': (): ApiIssuesView => apiIssues.view(),
    'apiIssues:health': (): ApiHealthView => deps.apiHealth.view(),
    'apiIssues:dismiss': ({ id }): ApiIssuesView => {
      apiIssues.dismiss(id)
      return apiIssues.view()
    },
    // Main builds the link from its own redacted copy; the renderer only names the issue.
    'apiIssues:report': async ({ id }): Promise<{ opened: boolean }> => {
      const issue = apiIssues.get(id)
      if (!issue) return { opened: false }
      await shell.openExternal(reportUrl(issue, { version: app.getVersion(), platform }))
      return { opened: true }
    },
    'apiIssues:check': async ({ endpoint }): Promise<ApiCheckResult> => {
      const outcomes = await miner.checkApi(endpoint)
      return {
        results: outcomes.map(({ response, ...outcome }) => ({
          ...outcome,
          ...(outcome.error ? { error: String(deps.redact(outcome.error)) } : {}),
          ...(response !== undefined ? { response: deps.redact(response) } : {})
        })),
        issues: apiIssues.view()
      }
    },
    'apiIssues:calls': (): string[] => miner.apiCalls(),
    'apiIssues:demo': (): ApiIssuesView => {
      apiIssues.report(demoIssue())
      return apiIssues.view()
    },
    'itemViews:get': (): ItemView[] => deps.itemViews.list(),
    'itemViews:saveSheet': async (input): Promise<{ saved: boolean }> => ({
      saved: await deps.itemViews.saveSheet(input)
    }),
    'history:get': (): HistoryView => miner.history(),
    'library:pastCampaigns': (): CampaignView[] => miner.pastCampaigns(),
    'library:collected': (): CollectedDropView[] => miner.collected(),
    'kick:getAuth': (): AuthStateView => kick.auth.state(),
    'kick:signIn': (): { started: true } => {
      void kick.auth.signIn()
      return { started: true }
    },
    'kick:cancelSignIn': (): AuthStateView => {
      kick.auth.cancelSignIn()
      return kick.auth.state()
    },
    'kick:signOut': async (): Promise<AuthStateView> => {
      await kick.auth.signOut()
      return kick.auth.state()
    },
    'kick:open': (): { opened: true } => {
      kick.open()
      return { opened: true }
    },
    'kick:getState': (): MinerView => kick.view(),
    'kick:selectChannel': async ({ channelId, campaignId }): Promise<{ queued: true }> => {
      await kick.selectChannel(channelId, campaignId)
      return { queued: true }
    },
    'kick:reload': (): { queued: true } => {
      kick.reload()
      return { queued: true }
    },
    'kick:checkLink': ({ game }): { queued: true } => {
      kick.checkLink(game)
      return { queued: true }
    },
    'kick:retryClaim': ({ dropId }): Promise<{ claimed: boolean; reason?: string }> =>
      kick.retryClaim(dropId),
    'kick:campaignChannels': ({ campaignId }): Promise<ChannelView[]> =>
      kick.campaignChannels(campaignId),
    'kick:searchGames': ({ query }): Promise<GameSearchResult[]> => kick.searchGames(query),
    'kick:history': (): HistoryView => kick.history(),
    'kick:pastCampaigns': (): CampaignView[] => kick.pastCampaigns(),
    'kick:collected': (): CollectedDropView[] => kick.collected(),
    'steam:get': (): SteamView => deps.steam.view(),
    'steam:platforms': ({ games }): Promise<GamePlatforms[]> => deps.gamePlatforms.find(games),
    'steam:disconnect': (): Promise<SteamView> => deps.steamConnect.disconnect(),
    // These return once under way; progress arrives as steam:state events.
    'steam:connect': async (): Promise<SteamView> => {
      await deps.steamConnect.connect()
      return deps.steam.view()
    },
    'steam:checkAgain': async (): Promise<SteamView> => {
      await deps.steamConnect.checkAgain()
      return deps.steam.view()
    },
    'steam:cancel': (): SteamView => {
      deps.steamConnect.cancel()
      return deps.steam.view()
    },
    'updates:getState': (): UpdateView => updates.view(),
    'updates:check': (): Promise<UpdateView> => updates.check({ manual: true }),
    // Returns once the download starts; progress and the ready state arrive as events.
    'updates:download': (): UpdateView => {
      void updates.download()
      return updates.view()
    },
    'updates:install': (): { installing: boolean } => ({ installing: updates.install() }),
    'updates:dismiss': (): UpdateView => updates.dismiss(),
    'updates:skip': (): Promise<UpdateView> => updates.skip(),
    'updates:notesSeen': (): Promise<SettingsView> =>
      settings.remember({ notesSeen: updates.view().currentVersion }),
    'miniPlayer:getState': (): MiniPlayerView => miniPlayer.view(),
    'miniPlayer:toggle': (): MiniPlayerView => miniPlayer.toggle(),
    'miniPlayer:close': (): { closing: true } => {
      // After the reply has gone out.
      setImmediate(() => miniPlayer.close())
      return { closing: true }
    },
    'miniPlayer:change': (patch): MiniPlayerView => miniPlayer.change(patch),
    'miniPlayer:resize': ({ height }): { resized: boolean } => ({
      resized: miniPlayer.resize(height)
    }),
    'miniPlayer:drag': ({ dragging }): { dragging: boolean } => ({
      dragging: miniPlayer.drag(dragging)
    }),
    'miniPlayer:openFullWindow': (show): { opened: true } => {
      deps.openFullWindow(show)
      return { opened: true }
    },
    'app:quitAnswer': (answer): { quitting: boolean } => ({
      quitting: deps.quitGuard.answer(answer)
    }),
    'network:test': (input): Promise<NetworkTestResult> => deps.networkTest(input),
    'auth:showSignIn': (): { shown: boolean } => ({ shown: deps.signInWindows.twitch() }),
    'kick:showSignIn': (): { shown: boolean } => ({ shown: deps.signInWindows.kick() }),
    'steam:lookup': ({ games }): Promise<SteamMatch[]> => deps.steamLookup.find(games),
    'updates:cancelDownload': (): UpdateView => updates.cancelDownload(),
    'kickIssues:getState': (): ApiIssuesView => deps.kickIssues.log.view(),
    'kickIssues:health': (): ApiHealthView => deps.kickIssues.health.view(),
    'kickIssues:dismiss': ({ id }): ApiIssuesView => {
      deps.kickIssues.log.dismiss(id)
      return deps.kickIssues.log.view()
    },
    'kickIssues:report': async ({ id }): Promise<{ opened: boolean }> => {
      const issue = deps.kickIssues.log.get(id)
      if (!issue) return { opened: false }
      await shell.openExternal(reportUrl(issue, { version: app.getVersion(), platform }))
      return { opened: true }
    },
    'kickIssues:check': async ({ endpoint }): Promise<ApiCheckResult> => {
      const { calls, redact, log } = deps.kickIssues
      const outcomes = await calls.run(endpoint)
      return {
        results: outcomes.map(({ response, ...outcome }) => ({
          ...outcome,
          ...(outcome.error ? { error: String(redact(outcome.error)) } : {}),
          ...(response !== undefined ? { response: redact(response) } : {})
        })),
        issues: log.view()
      }
    },
    'kickIssues:calls': (): string[] => deps.kickIssues.calls.names()
  }
}
