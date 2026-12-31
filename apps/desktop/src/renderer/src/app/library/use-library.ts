// Every game the pages can show, from both platforms: current and past campaigns, the user's
// lists, and what the app knows about games by name.
import { gameKey, type KnownGameView } from '@tdc/ipc-contract'
import { useMemo } from 'react'
import { useSteam } from '../../live'
import { useLists, usePastCampaigns, searchedGames } from '../data'
import { onPlatform } from '../platform'
import type { PlatformState } from '../sources'
import { steamArt } from '../steam/art'
import { gamesOf, type KnownGames, type LibraryGame, type SeenByGame } from './library'

export function useLibrary(sources: readonly PlatformState[]): {
  games: LibraryGame[]
  known: KnownGames
  /** The games being collected now, by gameKey. */
  collecting: ReadonlySet<string>
} {
  const { lists } = useLists()
  const past = usePastCampaigns()
  const steam = useSteam()
  const art = useMemo(() => steamArt(steam?.account?.games ?? []), [steam])
  const known: KnownGames = {}
  const seen: SeenByGame = {}
  const collecting = new Set<string>()
  const byKey = (games: Iterable<[string, KnownGameView]>): [string, KnownGameView][] =>
    [...games].map(([name, game]) => [gameKey(name), game])
  for (const { platform, miner } of sources) {
    known[platform] = new Map([
      // Saved info first; this session's searches fill in games not saved yet.
      ...byKey(searchedGames[platform]),
      ...byKey(Object.entries(miner?.games ?? {}))
    ])
    if (miner?.seenByGame) seen[platform] = miner.seenByGame
    if (miner?.active && !miner.userPaused) collecting.add(gameKey(miner.active.game))
  }
  const campaigns = sources.flatMap((s) => onPlatform(s.miner?.campaigns ?? [], s.platform))
  const listed = [...lists.groups.flatMap((g) => g.games), ...lists.exclude, ...lists.added]
  // Steam's cover where there's no other.
  const games = gamesOf([...campaigns, ...past], { seen, listed, known }).map((game) => {
    const cover = game.boxArtUrl ? undefined : art.get(game.key)
    return cover ? { ...game, boxArtUrl: cover } : game
  })
  return { games, known, collecting }
}
