// Games found on the platforms for a search, each once, with the platforms that have it.
import { useQueryClient } from '@tanstack/react-query'
import { gameKey, type GameSearchResult } from '@tdc/ipc-contract'
import { MIN_SEARCH, useBothSearch } from '../data'
import type { Platform } from '../platform'

export interface FoundGame {
  key: string
  name: string
  boxArtUrl?: string
  platforms: Platform[]
}

export function mergeResults(
  results: Partial<Record<Platform, readonly GameSearchResult[]>>
): FoundGame[] {
  const found = new Map<string, FoundGame>()
  for (const platform of ['twitch', 'kick'] as const) {
    for (const { name, boxArtUrl } of results[platform] ?? []) {
      const key = gameKey(name)
      const game = found.get(key) ?? { key, name, platforms: [] }
      if (!game.platforms.includes(platform)) game.platforms.push(platform)
      if (boxArtUrl) game.boxArtUrl ??= boxArtUrl
      found.set(key, game)
    }
  }
  return [...found.values()]
}

export function usePlatformSearch(query: string): {
  found: FoundGame[]
  asked: boolean
  searching: boolean
  failed: Platform[]
  /** Asks again the platforms that couldn't be searched. */
  retry: () => void
} {
  const queryClient = useQueryClient()
  const { results, searching, failed } = useBothSearch(query)
  return {
    found: mergeResults(results),
    asked: query.trim().length >= MIN_SEARCH,
    searching,
    failed,
    retry: () => {
      for (const platform of failed) {
        void queryClient.refetchQueries({ queryKey: ['games:search', platform], type: 'active' })
      }
    }
  }
}
