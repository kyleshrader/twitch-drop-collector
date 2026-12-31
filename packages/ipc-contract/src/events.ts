// Main → renderer push events, defined once with their payload schemas. Main validates each
// payload before sending; the preload only forwards events in this list.
import { z } from 'zod'
import { ApiIssuesView } from './api-issues'
import { QuitQuestion, ShowInput } from './app-window'
import { AuthStateView } from './auth'
import { ItemViewList } from './item-views'
import { MinerView } from './miner'
import { MiniPlayerView } from './mini-player'
import { SettingsView } from './settings'
import { SteamView } from './steam'
import { UpdateView } from './updates'

export const eventChannels = {
  'auth:state': AuthStateView,
  'miner:state': MinerView,
  'kick:auth': AuthStateView,
  'kick:state': MinerView,
  'itemViews:changed': ItemViewList,
  'steam:state': SteamView,
  'updates:state': UpdateView,
  'apiIssues:state': ApiIssuesView,
  'kickIssues:state': ApiIssuesView,
  /** Every settings change, so the app's windows agree. */
  'settings:state': SettingsView,
  'miniPlayer:state': MiniPlayerView,
  /** The main window should show this page. */
  'app:show': ShowInput,
  /** Quit was asked for while collecting: ask, then app:quitAnswer. */
  'app:askQuit': QuitQuestion
} as const satisfies Record<string, z.ZodType>

export type EventChannel = keyof typeof eventChannels
export type EventPayload<E extends EventChannel> = z.output<(typeof eventChannels)[E]>

export function isEventChannel(value: unknown): value is EventChannel {
  return typeof value === 'string' && Object.hasOwn(eventChannels, value)
}
