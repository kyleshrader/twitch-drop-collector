// State that main pushes: loaded once over IPC, then kept current by main → renderer events.
import { useQuery, type QueryClient } from '@tanstack/react-query'
import type {
  ApiIssuesView,
  AuthStateView,
  EventChannel,
  EventPayload,
  MinerView,
  SettingsView,
  UpdateView
} from '@tdc/ipc-contract'
import { invoke } from './ipc'
import type { Platform } from './next/platform'

export const MINER_KEY = ['miner'] as const
export const AUTH_KEY = ['auth'] as const
export const KICK_MINER_KEY = ['kick', 'miner'] as const
export const KICK_AUTH_KEY = ['kick', 'auth'] as const
export const UPDATES_KEY = ['updates'] as const
export const API_ISSUES_KEY = ['apiIssues'] as const

const LIVE: { [E in EventChannel]: readonly string[] } = {
  'miner:state': MINER_KEY,
  'auth:state': AUTH_KEY,
  'kick:state': KICK_MINER_KEY,
  'kick:auth': KICK_AUTH_KEY,
  'updates:state': UPDATES_KEY,
  'apiIssues:state': API_ISSUES_KEY
}

/**
 * Keeps the cached state current for the window's whole life. Subscribing per screen would miss
 * whatever changes while that screen isn't shown (the data never goes stale to be loaded again).
 */
export function followLiveState(queryClient: QueryClient): () => void {
  const offs = (Object.keys(LIVE) as EventChannel[]).map((event) =>
    window.api.on(event, (payload) => queryClient.setQueryData(LIVE[event], payload))
  )
  return () => offs.forEach((off) => off())
}

function useLive<E extends EventChannel>(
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

/** Signs that Twitch changed its API (the Twitch API page). */
export const useApiIssues = (): ApiIssuesView | undefined =>
  useLive('apiIssues:state', () => invoke('apiIssues:getState'))

/** Settings aren't pushed by main; the settings screen updates this cache when it saves. */
export const SETTINGS_KEY = ['settings'] as const

export const useSettings = (): SettingsView | undefined =>
  useQuery({ queryKey: SETTINGS_KEY, queryFn: () => invoke('settings:get') }).data
