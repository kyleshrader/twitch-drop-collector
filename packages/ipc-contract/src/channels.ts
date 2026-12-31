// Every renderer → main request channel, defined once with its input and output schemas.
// Main validates input before calling a handler and validates output before replying.
import { z } from 'zod'
import {
  ApiCheckInput,
  ApiCheckResult,
  ApiHealthView,
  ApiIssuesView,
  DismissApiIssueInput,
  ReportApiIssueInput
} from './api-issues'
import { NetworkTestInput, NetworkTestResult, QuitAnswerInput, ShowInput } from './app-window'
import { AuthStateView, SignInMethod } from './auth'
import { GameSearchResult, SearchGamesInput } from './games'
import { HistoryView } from './history'
import { ItemViewList, SaveItemSheetInput } from './item-views'
import {
  MiniPlayerChangeInput,
  MiniPlayerDragInput,
  MiniPlayerHeightInput,
  MiniPlayerView
} from './mini-player'
import {
  CampaignChannelsInput,
  CampaignView,
  ChannelView,
  CheckLinkInput,
  CollectedDropView,
  MinerView,
  RetryClaimInput,
  RetryClaimResult,
  SelectChannelInput
} from './miner'
import { SettingsPatchInput, SettingsView } from './settings'
import {
  GamePlatforms,
  SteamLookupInput,
  SteamMatch,
  SteamPlatformsInput,
  SteamView
} from './steam'
import { UpdateView } from './updates'

export const AppInfo = z.object({
  name: z.string(),
  version: z.string(),
  platform: z.string()
})
export type AppInfo = z.infer<typeof AppInfo>

export const OpenExternalInput = z.object({
  url: z.url({ protocol: /^https$/ })
})
export type OpenExternalInput = z.infer<typeof OpenExternalInput>

export const invokeChannels = {
  'app:getInfo': { input: z.undefined(), output: AppInfo },
  /** Opens the folder with the log files (and crash dumps, when on) in the file manager. */
  'app:openLogsFolder': { input: z.undefined(), output: z.object({ opened: z.boolean() }) },
  /** Quits the app, as the tray menu’s Quit does. */
  'app:quit': { input: z.undefined(), output: z.object({ quitting: z.literal(true) }) },
  /** The answer to app:askQuit. */
  'app:quitAnswer': { input: QuitAnswerInput, output: z.object({ quitting: z.boolean() }) },
  /** Tries both sites with these settings, without saving them. */
  'network:test': { input: NetworkTestInput, output: NetworkTestResult },
  'shell:openExternal': { input: OpenExternalInput, output: z.object({ opened: z.boolean() }) },
  'settings:get': { input: z.undefined(), output: SettingsView },
  'settings:update': { input: SettingsPatchInput, output: SettingsView },
  'auth:getState': { input: z.undefined(), output: AuthStateView },
  /** Starts signing in; progress shows up in auth:getState. */
  'auth:signIn': {
    input: z.object({ method: SignInMethod }),
    output: z.object({ started: z.literal(true) })
  },
  'auth:cancelSignIn': { input: z.undefined(), output: AuthStateView },
  /** Brings the sign-in window to the front. */
  'auth:showSignIn': { input: z.undefined(), output: z.object({ shown: z.boolean() }) },
  'auth:signOut': { input: z.undefined(), output: AuthStateView },
  'miner:getState': { input: z.undefined(), output: MinerView },
  'miner:reload': { input: z.undefined(), output: z.object({ queued: z.literal(true) }) },
  /** Watch this channel while it's watchable; no channelId lets the miner choose. */
  'miner:selectChannel': {
    input: SelectChannelInput,
    output: z.object({ queued: z.literal(true) })
  },
  /** The user pressed Link account: look for the link (MinerView.linkChecks). */
  'miner:checkLink': { input: CheckLinkInput, output: z.object({ queued: z.literal(true) }) },
  'miner:retryClaim': { input: RetryClaimInput, output: RetryClaimResult },
  'miner:campaignChannels': { input: CampaignChannelsInput, output: z.array(ChannelView) },
  /** Twitch games whose name matches, best match first. Empty while signed out. */
  'games:search': { input: SearchGamesInput, output: z.array(GameSearchResult) },
  'apiIssues:getState': { input: z.undefined(), output: ApiIssuesView },
  /** How Twitch has been answering: requests per day and likely outages, for 30 days. */
  'apiIssues:health': { input: z.undefined(), output: ApiHealthView },
  /** Hides an issue (or all of them) until it happens again a day or more later. */
  'apiIssues:dismiss': { input: DismissApiIssueInput, output: ApiIssuesView },
  /** Opens a new GitHub issue in the browser, filled in with the redacted details. */
  'apiIssues:report': { input: ReportApiIssueInput, output: z.object({ opened: z.boolean() }) },
  /** Runs the read-only Twitch requests now; mismatches are recorded as issues. */
  'apiIssues:check': { input: ApiCheckInput, output: ApiCheckResult },
  /** The read-only requests Test calls can run (empty while signed out). */
  'apiIssues:calls': { input: z.undefined(), output: z.array(z.string()) },
  /** Records a made-up mismatch, as Twitch changing a response would, to try the page. */
  'apiIssues:demo': { input: z.undefined(), output: ApiIssuesView },
  /** Campaigns Twitch no longer lists, as last saved (newest first), for the Library. */
  'library:pastCampaigns': { input: z.undefined(), output: z.array(CampaignView) },
  /** Every claimed drop, for the Library's gallery. */
  'library:collected': { input: z.undefined(), output: z.array(CollectedDropView) },
  /** The turning clip and sheets for each drop picture that has them. */
  'itemViews:get': { input: z.undefined(), output: ItemViewList },
  /** A sheet the renderer made from a saved clip, for main to keep. */
  'itemViews:saveSheet': { input: SaveItemSheetInput, output: z.object({ saved: z.boolean() }) },
  /** The History page's timeline, from the local database. */
  'history:get': { input: z.undefined(), output: HistoryView },
  /** Kick, beside Twitch: the same views, from its own session, miner and database. */
  'kick:getAuth': { input: z.undefined(), output: AuthStateView },
  'kick:signIn': { input: z.undefined(), output: z.object({ started: z.literal(true) }) },
  'kick:cancelSignIn': { input: z.undefined(), output: AuthStateView },
  'kick:showSignIn': { input: z.undefined(), output: z.object({ shown: z.boolean() }) },
  'kick:signOut': { input: z.undefined(), output: AuthStateView },
  /** The user opened Kick: loads its public campaigns. Nothing contacts Kick before that. */
  'kick:open': { input: z.undefined(), output: z.object({ opened: z.literal(true) }) },
  'kick:getState': { input: z.undefined(), output: MinerView },
  'kick:selectChannel': {
    input: SelectChannelInput,
    output: z.object({ queued: z.literal(true) })
  },
  'kick:reload': { input: z.undefined(), output: z.object({ queued: z.literal(true) }) },
  'kick:checkLink': { input: CheckLinkInput, output: z.object({ queued: z.literal(true) }) },
  'kick:retryClaim': { input: RetryClaimInput, output: RetryClaimResult },
  'kick:campaignChannels': { input: CampaignChannelsInput, output: z.array(ChannelView) },
  /** Kick checks: the same as apiIssues, for Kick's requests. */
  'kickIssues:getState': { input: z.undefined(), output: ApiIssuesView },
  'kickIssues:health': { input: z.undefined(), output: ApiHealthView },
  'kickIssues:dismiss': { input: DismissApiIssueInput, output: ApiIssuesView },
  'kickIssues:report': { input: ReportApiIssueInput, output: z.object({ opened: z.boolean() }) },
  'kickIssues:check': { input: ApiCheckInput, output: ApiCheckResult },
  'kickIssues:calls': { input: z.undefined(), output: z.array(z.string()) },
  /** Kick categories whose name matches, best match first. Works signed out. */
  'kick:searchGames': { input: SearchGamesInput, output: z.array(GameSearchResult) },
  'kick:pastCampaigns': { input: z.undefined(), output: z.array(CampaignView) },
  'kick:collected': { input: z.undefined(), output: z.array(CollectedDropView) },
  'kick:history': { input: z.undefined(), output: HistoryView },
  /** The saved Steam account and its games. */
  'steam:get': { input: z.undefined(), output: SteamView },
  /** Which platforms have a category for each game. */
  'steam:platforms': { input: SteamPlatformsInput, output: z.array(GamePlatforms) },
  /** Looks games up on Steam's store by name (kept for 30 days). */
  'steam:lookup': { input: SteamLookupInput, output: z.array(SteamMatch) },
  /** Forgets the account and its games; games already in the library stay. */
  'steam:disconnect': { input: z.undefined(), output: SteamView },
  /** Signs in to Steam in the user's browser; progress shows up in steam:get's `connecting`. */
  'steam:connect': { input: z.undefined(), output: SteamView },
  /** Reads the games again after they were made public, signing in again if that's needed. */
  'steam:checkAgain': { input: z.undefined(), output: SteamView },
  'steam:cancel': { input: z.undefined(), output: SteamView },
  'updates:getState': { input: z.undefined(), output: UpdateView },
  /** Checks now, whatever the update mode; offers a skipped version too. */
  'updates:check': { input: z.undefined(), output: UpdateView },
  /** Downloads the available version; progress shows up in updates:getState. */
  'updates:download': { input: z.undefined(), output: UpdateView },
  'updates:cancelDownload': { input: z.undefined(), output: UpdateView },
  /** Quits and installs the downloaded version, then starts it again. */
  'updates:install': { input: z.undefined(), output: z.object({ installing: z.boolean() }) },
  /** Later: hides the offer for this version until the app starts again. */
  'updates:dismiss': { input: z.undefined(), output: UpdateView },
  /** Skip this version: automatic checks stop offering it (saved in settings). */
  'updates:skip': { input: z.undefined(), output: UpdateView },
  /** The update notes for this version were shown; they don't open by themselves again. */
  'updates:notesSeen': { input: z.undefined(), output: SettingsView },
  'miniPlayer:getState': { input: z.undefined(), output: MiniPlayerView },
  /** Opens the mini player, or closes it when it's open. */
  'miniPlayer:toggle': { input: z.undefined(), output: MiniPlayerView },
  'miniPlayer:close': { input: z.undefined(), output: z.object({ closing: z.literal(true) }) },
  /** Its size (standard or smallest) and keep on top. */
  'miniPlayer:change': { input: MiniPlayerChangeInput, output: MiniPlayerView },
  'miniPlayer:resize': {
    input: MiniPlayerHeightInput,
    output: z.object({ resized: z.boolean() })
  },
  'miniPlayer:drag': { input: MiniPlayerDragInput, output: z.object({ dragging: z.boolean() }) },
  /** Shows the main window, on this page. */
  'miniPlayer:openFullWindow': {
    input: ShowInput,
    output: z.object({ opened: z.literal(true) })
  }
} as const satisfies Record<string, { input: z.ZodType; output: z.ZodType }>

export type InvokeChannel = keyof typeof invokeChannels
export type InvokeInput<C extends InvokeChannel> = z.input<(typeof invokeChannels)[C]['input']>
export type InvokeOutput<C extends InvokeChannel> = z.output<(typeof invokeChannels)[C]['output']>

/** Channels without input take no argument: invoke('app:getInfo'). */
export type InvokeArgs<C extends InvokeChannel> =
  InvokeInput<C> extends undefined ? [] : [input: InvokeInput<C>]

export function isInvokeChannel(value: unknown): value is InvokeChannel {
  return typeof value === 'string' && Object.hasOwn(invokeChannels, value)
}
