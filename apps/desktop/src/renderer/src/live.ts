// State that main pushes: loaded once over IPC, then kept current by main → renderer events.
import { useQuery, type QueryClient } from '@tanstack/react-query'
import type {
  ApiIssuesView,
  AuthStateView,
  EventChannel,
  EventPayload,
  ItemView,
  MinerView,
  MiniPlayerView,
  SettingsView,
  SteamView,
  UpdateView
} from '@tdc/ipc-contract'
import { invoke } from './ipc'
import type { Platform } from './app/platform'

export const MINER_KEY = ['miner'] as const
export const AUTH_KEY = ['auth'] as const
export const KICK_MINER_KEY = ['kick', 'miner'] as const
export const KICK_AUTH_KEY = ['kick', 'auth'] as const
export const ITEM_VIEWS_KEY = ['itemViews'] as const
export const UPDATES_KEY = ['updates'] as const
export const API_ISSUES_KEY = ['apiIssues'] as const
export const SETTINGS_KEY = ['settings'] as const
export const MINI_PLAYER_KEY = ['miniPlayer'] as const
export const STEAM_KEY = ['steam'] as const
/** Marks this window's own settings saves while they're on their way. */
export const SAVING_SETTINGS_KEY = ['settings', 'save'] as const

/** A settings change that arrived while this window was saving its own. */
const held = new WeakMap<QueryClient, SettingsView>()

/**
 * Settings pushed by main. While this window has a save on its way, showing one could undo what it
 * already shows, so it waits for settingsSaved.
 */
export function settingsPushed(queryClient: QueryClient, settings: SettingsView): void {
  if (queryClient.isMutating({ mutationKey: SAVING_SETTINGS_KEY })) {
    held.set(queryClient, settings)
  } else queryClient.setQueryData(SETTINGS_KEY, settings)
}

/** Call as each save settles: after the last one, the latest pushed settings are shown. */
export function settingsSaved(queryClient: QueryClient): void {
  // The one settling still counts.
  if (queryClient.isMutating({ mutationKey: SAVING_SETTINGS_KEY }) > 1) return
  const latest = held.get(queryClient)
  held.delete(queryClient)
  if (latest) queryClient.setQueryData(SETTINGS_KEY, latest)
}

/** Events that are simply the latest state of something. */
// Kick's checks are followed by the Checks page itself (checks/data.ts).
type StateEvent = Exclude<
  EventChannel,
  'settings:state' | 'app:show' | 'app:askQuit' | 'kickIssues:state'
>

const LIVE: { [E in StateEvent]: readonly string[] } = {
  'miner:state': MINER_KEY,
  'auth:state': AUTH_KEY,
  'kick:state': KICK_MINER_KEY,
  'kick:auth': KICK_AUTH_KEY,
  'itemViews:changed': ITEM_VIEWS_KEY,
  'updates:state': UPDATES_KEY,
  'apiIssues:state': API_ISSUES_KEY,
  'miniPlayer:state': MINI_PLAYER_KEY,
  'steam:state': STEAM_KEY
}

/**
 * Keeps the cached state current for the window's whole life. Subscribing per screen would miss
 * whatever changes while that screen isn't shown (the data never goes stale to be loaded again).
 */
export function followLiveState(queryClient: QueryClient): () => void {
  const offs = (Object.keys(LIVE) as StateEvent[]).map((event) =>
    window.api.on(event, (payload) => queryClient.setQueryData(LIVE[event], payload))
  )
  offs.push(window.api.on('settings:state', (settings) => settingsPushed(queryClient, settings)))
  return () => offs.forEach((off) => off())
}

function useLive<E extends StateEvent>(
  event: E,
  load: () => Promise<EventPayload<E>>
): EventPayload<E> | undefined {
  return useQuery({ queryKey: LIVE[event], queryFn: load, staleTime: Number.POSITIVE_INFINITY })
    .data
}

/** A platform's miner. */
export function useMiner(platform: Platform): MinerView | undefined {
  const twitch = useLive('miner:state', () => invoke('miner:getState'))
  const kick = useLive('kick:state', () => invoke('kick:getState'))
  return platform === 'kick' ? kick : twitch
}

export function useAuthState(platform: Platform): AuthStateView | undefined {
  const twitch = useLive('auth:state', () => invoke('auth:getState'))
  const kick = useLive('kick:auth', () => invoke('kick:getAuth'))
  return platform === 'kick' ? kick : twitch
}

export const useUpdates = (): UpdateView | undefined =>
  useLive('updates:state', () => invoke('updates:getState'))

/** The turning clip and sheets for a drop's picture, if it has them. */
export function useItemView(url: string | undefined): ItemView | undefined {
  return useQuery({
    queryKey: ITEM_VIEWS_KEY,
    queryFn: () => invoke('itemViews:get'),
    staleTime: Number.POSITIVE_INFINITY,
    select: (list) => list.find((v) => v.imageUrl === url)
  }).data
}

export const useItemViews = (): readonly ItemView[] | undefined =>
  useLive('itemViews:changed', () => invoke('itemViews:get'))

/** Signs that Twitch changed its API (the Twitch API page). */
export const useApiIssues = (): ApiIssuesView | undefined =>
  useLive('apiIssues:state', () => invoke('apiIssues:getState'))

export const useMiniPlayer = (): MiniPlayerView | undefined =>
  useLive('miniPlayer:state', () => invoke('miniPlayer:getState'))

/** The connected Steam account and its games. */
export const useSteam = (): SteamView | undefined =>
  useLive('steam:state', () => invoke('steam:get'))

export const useSettings = (): SettingsView | undefined =>
  useQuery({ queryKey: SETTINGS_KEY, queryFn: () => invoke('settings:get') }).data
