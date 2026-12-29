// The user's game lists, and what each platform mines from them. One place decides it: every
// change to the settings goes through withLists, so the miners only ever read their own section.
import { gameKey } from '@tdc/kernel'
import { DEFAULT_SETTINGS, ListSettings, type Settings } from './schema'

/** The most names a platform's `priority` or `exclude` holds. */
const MAX_GAMES = 500

/** Each game once: in its first group, not in a group when it's excluded. */
function tidy(lists: ListSettings): ListSettings {
  const taken = new Set<string>()
  const once = (games: readonly string[]): string[] =>
    games.filter((game) => {
      const key = gameKey(game)
      if (taken.has(key)) return false
      taken.add(key)
      return true
    })
  const exclude = once(lists.exclude)
  const groups = lists.groups.map((group) => ({ ...group, games: once(group.games) }))
  const only = new Map(lists.onlyOn.map((o) => [gameKey(o.game), o]))
  return { groups, exclude, onlyOn: [...only.values()] }
}

/** The settings with the lists tidied and each platform's `priority` and `exclude` from them. */
export function withLists(settings: Settings): Settings {
  const lists = tidy(settings.lists)
  const only = new Map(lists.onlyOn.map((o) => [gameKey(o.game), o.platform]))
  const ranked = lists.groups.flatMap((group) => group.games)
  const on = (platform: 'twitch' | 'kick'): { priority: string[]; exclude: string[] } => {
    const elsewhere = (game: string): boolean => (only.get(gameKey(game)) ?? platform) !== platform
    const excluded = new Set(lists.exclude.map(gameKey))
    return {
      priority: ranked.filter((game) => !elsewhere(game)).slice(0, MAX_GAMES),
      // Collected on the other platform only: never here, even when Not set games are mined.
      exclude: [
        ...lists.exclude,
        ...lists.onlyOn
          .filter((o) => o.platform !== platform && !excluded.has(gameKey(o.game)))
          .map((o) => o.game)
      ].slice(0, MAX_GAMES)
    }
  }
  return {
    ...settings,
    lists,
    mining: { ...settings.mining, ...on('twitch') },
    kickMining: { ...settings.kickMining, ...on('kick') }
  }
}

const names = (section: unknown, key: string): string[] => {
  const list = (section as Record<string, unknown> | undefined)?.[key]
  return Array.isArray(list)
    ? list.filter((g): g is string => typeof g === 'string' && g.trim() !== '')
    : []
}

/**
 * Version 1 had a priority and an excluded list for each platform. They become one group: Twitch's
 * order, then the games only Kick had. A game excluded on one platform and ranked on the other
 * stays that way.
 */
export function listsFromVersion1(settings: Record<string, unknown>): ListSettings {
  const twitch = settings['mining']
  const kick = settings['kickMining']
  const priority = [...names(twitch, 'priority'), ...names(kick, 'priority')]
  const ranked = new Set(priority.map(gameKey))
  const exclude = [...names(twitch, 'exclude'), ...names(kick, 'exclude')]
  const only = (excluded: readonly string[], platform: 'twitch' | 'kick') =>
    excluded.filter((g) => ranked.has(gameKey(g))).map((game) => ({ game, platform }))
  const [first] = DEFAULT_SETTINGS.lists.groups
  return tidy({
    groups: [{ ...first!, games: priority.slice(0, MAX_GAMES) }],
    exclude: exclude.filter((g) => !ranked.has(gameKey(g))).slice(0, MAX_GAMES),
    onlyOn: [...only(names(twitch, 'exclude'), 'kick'), ...only(names(kick, 'exclude'), 'twitch')]
  })
}

/**
 * The lists with games spelled as Twitch spells them, or undefined when they already are. A game
 * listed from Kick may turn up on Twitch later under a slightly different name, and the Twitch
 * miner matches names exactly.
 */
export function withTwitchNames(
  lists: ListSettings,
  twitchNames: readonly string[]
): ListSettings | undefined {
  const exact = new Set(twitchNames)
  const byKey = new Map(twitchNames.map((name) => [gameKey(name), name]))
  const spell = (game: string): string =>
    exact.has(game) ? game : (byKey.get(gameKey(game)) ?? game)
  const next: ListSettings = {
    groups: lists.groups.map((group) => ({ ...group, games: group.games.map(spell) })),
    exclude: lists.exclude.map(spell),
    onlyOn: lists.onlyOn.map((o) => ({ ...o, game: spell(o.game) }))
  }
  return JSON.stringify(next) === JSON.stringify(lists) ? undefined : next
}
