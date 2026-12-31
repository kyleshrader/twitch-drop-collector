// IPC contract shared by main, preload and renderer. Depends only on zod (dependency rule 7).
export {
  AppInfo,
  OpenExternalInput,
  invokeChannels,
  isInvokeChannel,
  type InvokeArgs,
  type InvokeChannel,
  type InvokeInput,
  type InvokeOutput
} from './channels'
export {
  ApiCallResult,
  ApiCheckInput,
  ApiCheckResult,
  ApiCheckView,
  ApiHealthView,
  ApiIssueSeverity,
  ApiIssuesView,
  ApiIssueView,
  DismissApiIssueInput,
  ReportApiIssueInput
} from './api-issues'
export {
  HistoryClaimView,
  HistoryEndedView,
  HistoryEntryView,
  HistoryNewView,
  HistoryView,
  HistoryWatchView,
  HistoryAppView,
  HistoryLinkedView,
  HistoryListView,
  HistoryNewGameView,
  HistoryStartedView,
  type HistoryKind
} from './history'
export { AuthStateView, SignInMethod } from './auth'
export {
  NetworkTestInput,
  NetworkTestResult,
  QuitAnswerInput,
  QuitQuestion,
  ShowInput
} from './app-window'
export {
  ITEM_SHEETS,
  ItemView,
  ItemViewList,
  MAX_CLIP_SECONDS,
  MAX_SHEET_BYTES,
  SaveItemSheetInput,
  type ItemSheetKind
} from './item-views'
export {
  MiniPlayerChangeInput,
  MiniPlayerDragInput,
  MiniPlayerHeightInput,
  MiniPlayerView
} from './mini-player'
export { gameKey, GameSearchResult, SearchGamesInput } from './games'
export { eventChannels, isEventChannel, type EventChannel, type EventPayload } from './events'
export { IMAGE_ORIGIN, IMAGE_SCHEME, imageSrc, VIDEO_ORIGIN, VIDEO_SCHEME } from './images'
export {
  CampaignChannelsInput,
  CampaignView,
  ChannelView,
  CheckLinkInput,
  LinkCheckView,
  RetryClaimInput,
  RetryClaimResult,
  CollectedDropView,
  DropView,
  KnownGameView,
  MinerView,
  QueueEntryView,
  QueuePieceView,
  QueueView,
  SelectChannelInput
} from './miner'
export { SettingsPatchInput, SettingsView } from './settings'
export { UpdateNotes, UpdateStatus, UpdateView } from './updates'
export {
  IpcError,
  type IpcErrorCode,
  type IpcFailure,
  type IpcResult,
  type PreloadApi
} from './result'
export {
  GamePlatforms,
  MAX_PLATFORM_LOOKUPS,
  MAX_STEAM_GAMES,
  SteamAccount,
  SteamConnecting,
  steamCoverUrl,
  SteamGame,
  steamGameName,
  SteamLookupInput,
  SteamMatch,
  SteamPlatformsInput,
  SteamSaved,
  SteamView
} from './steam'
