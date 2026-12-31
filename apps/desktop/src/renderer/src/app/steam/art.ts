// Steam's portrait art by gameKey: the cover for a game that has none anywhere else.
import { gameKey, steamCoverUrl, steamGameName, type SteamGame } from '@tdc/ipc-contract'

export function steamArt(games: readonly SteamGame[]): Map<string, string> {
  const art = new Map<string, string>()
  for (const game of games) {
    const key = gameKey(steamGameName(game.name))
    if (!art.has(key)) art.set(key, steamCoverUrl(game.appId))
  }
  return art
}
