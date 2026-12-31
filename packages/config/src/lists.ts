// The user's game lists, and what each platform mines from them. One place decides it: every
// change to the settings goes through withLists, so the miners only ever read their own section.
import { gameKey } from '@tdc/kernel'
import { z } from 'zod'
import { DEFAULT_SETTINGS, ListSettings, MAX_LEFT_OUT, type Settings } from './schema'

/** The most names a platform's `priority` holds. */
const MAX_GAMES = 5000

type Skip = ListSettings['skipOn'][number]
const skipKey = (s: Skip): string => `${s.platform}:${gameKey(s.game)}`

/**
 * Each game once: in its first group, not in a group when it's excluded, and not in `added` when
 * it's in either.
 */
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
  const added = once(lists.added)
  const skips = new Map(lists.skipOn.map((s) => [skipKey(s), s]))
  const neverLink = new Map(lists.neverLink.map((s) => [skipKey(s), s]))
  const sorted = new Map(lists.sorted.map((s) => [gameKey(s.game), s]))
  return {
    groups,
    exclude,
    added,
    skipOn: [...skips.values()],
    neverLink: [...neverLink.values()],
    sorted: [...sorted.values()]
  }
}

/** The settings with the lists tidied and each platform's `priority` and `exclude` from them. */
export function withLists(settings: Settings): Settings {
  const lists = tidy(settings.lists)
  const excluded = new Set(lists.exclude.map(gameKey))
  const ranked = lists.groups.flatMap((group) => group.games)
  const on = (platform: 'twitch' | 'kick'): { priority: string[]; exclude: string[] } => {
    const skipped = lists.skipOn.filter((s) => s.platform === platform).map((s) => s.game)
    const skippedKeys = new Set(skipped.map(gameKey))
    return {
      priority: ranked.filter((game) => !skippedKeys.has(gameKey(game))).slice(0, MAX_GAMES),
      // Skipped games are never mined here, even when Not set games are.
      exclude: [...lists.exclude, ...skipped.filter((game) => !excluded.has(gameKey(game)))].slice(
        0,
        MAX_LEFT_OUT
      )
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
 * order, then the games only Kick had. A ranked game is skipped where it was excluded.
 */
export function listsFromVersion1(settings: Record<string, unknown>): ListSettings {
  const twitch = settings['mining']
  const kick = settings['kickMining']
  const priority = [...names(twitch, 'priority'), ...names(kick, 'priority')]
  const ranked = new Set(priority.map(gameKey))
  const exclude = [...names(twitch, 'exclude'), ...names(kick, 'exclude')]
  const skips = (excluded: readonly string[], platform: Skip['platform']): Skip[] =>
    excluded.filter((g) => ranked.has(gameKey(g))).map((game) => ({ game, platform }))
  const [first] = DEFAULT_SETTINGS.lists.groups
  return tidy({
    groups: [{ ...first!, games: priority.slice(0, MAX_GAMES) }],
    exclude: exclude.filter((g) => !ranked.has(gameKey(g))).slice(0, MAX_GAMES),
    added: [],
    skipOn: [
      ...skips(names(twitch, 'exclude'), 'twitch'),
      ...skips(names(kick, 'exclude'), 'kick')
    ],
    neverLink: [],
    sorted: []
  })
}

/**
 * Version 2 had `onlyOn`: games collected on one platform only. Each becomes a skip on the other
 * platform. It read a game listed twice by its last entry, so that one counts here too. Should the
 * file have `skipOn` as well, its entries for other games are kept.
 */
export function listsFromVersion2(lists: Record<string, unknown>): Record<string, unknown> {
  const { onlyOn, ...rest } = lists
  if (onlyOn === undefined) return lists
  const entries = z.array(ListSettings.shape.skipOn.element)
  const parsed = entries.safeParse(onlyOn)
  // Passed on as it is, so it's reset and reported like any other invalid field.
  if (!parsed.success) return { ...rest, skipOn: onlyOn }
  const only = new Map(parsed.data.map((o) => [gameKey(o.game), o]))
  const already = entries.safeParse(rest['skipOn']).data ?? []
  return {
    ...rest,
    skipOn: [
      ...[...only.values()].map(({ game, platform }): Skip => ({
        game,
        platform: platform === 'twitch' ? 'kick' : 'twitch'
      })),
      ...already.filter((s) => !only.has(gameKey(s.game)))
    ]
  }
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
    added: lists.added.map(spell),
    skipOn: lists.skipOn.map((s) => ({ ...s, game: spell(s.game) })),
    neverLink: lists.neverLink.map((s) => ({ ...s, game: spell(s.game) })),
    sorted: lists.sorted.map((s) => ({ ...s, game: spell(s.game) }))
  }
  return JSON.stringify(next) === JSON.stringify(lists) ? undefined : next
}
