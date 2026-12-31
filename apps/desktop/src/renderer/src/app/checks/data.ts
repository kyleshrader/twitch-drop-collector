// Each platform's checks: main records them, and pushes the problems as they change.
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { ApiCheckResult, ApiHealthView, ApiIssuesView, SettingsView } from '@tdc/ipc-contract'
import { useEffect } from 'react'
import { invoke } from '../../ipc'
import { API_ISSUES_KEY, useApiIssues } from '../../live'
import type { Platform } from '../platform'

const KICK_ISSUES_KEY = ['kickIssues'] as const

/** The Twitch and Kick problems, newest first. */
export function useChecks(platform: Platform): ApiIssuesView | undefined {
  const twitch = useApiIssues()
  const queryClient = useQueryClient()
  const kick = useQuery({
    queryKey: KICK_ISSUES_KEY,
    queryFn: () => invoke('kickIssues:getState'),
    staleTime: Number.POSITIVE_INFINITY
  }).data
  useEffect(
    () =>
      window.api.on('kickIssues:state', (view) => queryClient.setQueryData(KICK_ISSUES_KEY, view)),
    [queryClient]
  )
  // Pushes missed while nothing listened.
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: KICK_ISSUES_KEY })
  }, [queryClient])
  return platform === 'kick' ? kick : twitch
}

const putIssues = (queryClient: QueryClient, platform: Platform, view: ApiIssuesView): void => {
  queryClient.setQueryData(platform === 'kick' ? KICK_ISSUES_KEY : API_ISSUES_KEY, view)
}

export function useCheckActions(platform: Platform): {
  dismiss: (id: string) => Promise<void>
  report: (id: string) => Promise<void>
  check: (endpoint: string) => Promise<ApiCheckResult>
} {
  const queryClient = useQueryClient()
  const channels = platform === 'kick' ? ('kickIssues' as const) : ('apiIssues' as const)
  return {
    dismiss: async (id) =>
      putIssues(queryClient, platform, await invoke(`${channels}:dismiss`, { id })),
    report: async (id) => void (await invoke(`${channels}:report`, { id })),
    check: async (endpoint) => {
      const result = await invoke(`${channels}:check`, { endpoint })
      putIssues(queryClient, platform, result.issues)
      return result
    }
  }
}

export function useCheckHealth(platform: Platform): ApiHealthView | undefined {
  return useQuery({
    queryKey: ['checkHealth', platform],
    queryFn: () => invoke(platform === 'kick' ? 'kickIssues:health' : 'apiIssues:health'),
    refetchInterval: 15_000
  }).data
}

/** The requests that can be tested, by name. */
export function useCheckCalls(platform: Platform): readonly string[] {
  const calls = useQuery({
    queryKey: ['checkCalls', platform],
    queryFn: () => invoke(platform === 'kick' ? 'kickIssues:calls' : 'apiIssues:calls'),
    refetchInterval: 15_000
  }).data
  return calls ?? []
}

export const platformPaused = (settings: SettingsView, platform: Platform): boolean =>
  (platform === 'kick' ? settings.kickQueue : settings.queue).paused
