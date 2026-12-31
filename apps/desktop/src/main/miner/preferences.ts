// A platform's mining settings with the user's own left-outs, which the rules read: games it's
// switched off for, games never to link, and skipped campaigns.
import type { Settings } from '@tdc/config'
import type { MiningPreferences } from '@tdc/core'
import { gameKey } from '@tdc/kernel'

export function platformPreferences(
  settings: Settings,
  platform: 'twitch' | 'kick'
): Settings['mining'] & MiningPreferences {
  const { lists } = settings
  const own = platform === 'kick' ? settings.kickMining : settings.mining
  const queue = platform === 'kick' ? settings.kickQueue : settings.queue
  const excluded = new Set(lists.exclude.map(gameKey))
  const on = (list: Settings['lists']['skipOn']): string[] =>
    list.filter((s) => s.platform === platform).map((s) => s.game)
  return {
    ...own,
    platformOff: on(lists.skipOn).filter((game) => !excluded.has(gameKey(game))),
    neverLink: on(lists.neverLink),
    skipped: queue.skipped
  }
}
