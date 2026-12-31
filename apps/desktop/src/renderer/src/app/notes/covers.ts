import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import type { PlatformState } from '../sources'

/** The covers beside "Priority groups": the user's own first three games. */
export function groupCovers(
  settings: SettingsView,
  sources: readonly PlatformState[]
): readonly { game: string; url: string }[] {
  const art = new Map<string, string>()
  for (const c of sources.flatMap((s) => s.miner?.campaigns ?? [])) {
    if (c.boxArtUrl) art.set(gameKey(c.game), c.boxArtUrl)
  }
  return settings.lists.groups
    .flatMap((g) => g.games)
    .flatMap((game) => {
      const url = art.get(gameKey(game))
      return url ? [{ game, url }] : []
    })
    .slice(0, 3)
}
