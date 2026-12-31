// The games of both platforms with what the Library says about each.
import { useQuery } from '@tanstack/react-query'
import { gameKey, type HistoryView } from '@tdc/ipc-contract'
import { useMemo } from 'react'
import { useCollected, type PlatformDrop } from '../data'
import { CALLS, type Platform } from '../platform'
import type { PlatformState } from '../sources'
import { withClaims, type KnownGames, type LibraryGame, type SeenByGame } from './library'
import { useLibrary } from './use-library'

const REREAD_MS = 60_000

function useHistory(platform: Platform): HistoryView | undefined {
  return useQuery({
    queryKey: ['library', 'history', platform],
    queryFn: CALLS[platform].history,
    refetchInterval: REREAD_MS
  }).data
}

export interface LibraryData {
  games: LibraryGame[]
  known: KnownGames
  seenByGame: SeenByGame
  /** Every claimed drop; undefined until it's read. */
  drops: readonly PlatformDrop[] | undefined
  /** Drops received and minutes watched, by gameKey. */
  received: ReadonlyMap<string, number>
  watched: ReadonlyMap<string, number>
  /** No campaigns have arrived yet. */
  loading: boolean
}

export function useLibraryData(sources: readonly PlatformState[]): LibraryData {
  const { games: listed, known } = useLibrary(sources)
  const drops = useCollected(sources, true)
  const games = useMemo(() => withClaims(listed, drops ?? []), [listed, drops])
  const twitch = useHistory('twitch')
  const kick = useHistory('kick')
  const received = useMemo(() => {
    const counts = new Map<string, number>()
    for (const d of drops ?? []) {
      const key = gameKey(d.game)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [drops])
  const watched = useMemo(() => {
    const minutes = new Map<string, number>()
    for (const entry of [...(twitch?.entries ?? []), ...(kick?.entries ?? [])]) {
      if (entry.kind !== 'watch') continue
      const key = gameKey(entry.game)
      minutes.set(key, (minutes.get(key) ?? 0) + entry.minutes)
    }
    return minutes
  }, [twitch, kick])
  const seenByGame: SeenByGame = {}
  for (const { platform, miner } of sources) {
    if (miner?.seenByGame) seenByGame[platform] = miner.seenByGame
  }
  const loading =
    sources.every((s) => !s.miner) ||
    (games.length === 0 && sources.some((s) => s.miner?.status === 'loading'))
  return { games, known, seenByGame, drops, received, watched, loading }
}
