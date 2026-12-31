import { useQuery } from '@tanstack/react-query'
import type { SteamMatch } from '@tdc/ipc-contract'
import { invoke } from '../../ipc'
import { matchOf } from './look-up'

export function useSteamMatch(game: string, enabled = true): SteamMatch | undefined {
  return useQuery({
    queryKey: ['steam:lookup', game],
    queryFn: () => matchOf(game, (games) => invoke('steam:lookup', { games })),
    enabled,
    // Main keeps a result for 30 days; one window needn't ask again.
    staleTime: Number.POSITIVE_INFINITY,
    retry: false
  }).data
}
