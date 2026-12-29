// Edits of the user's game lists (settings.lists): each gives the whole new lists, which main
// checks, tidies and stores. Games are matched by gameKey, so either platform's spelling works.
import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import type { Platform, PlatformChoice } from './platform'

export type Lists = SettingsView['lists']
export type Group = Lists['groups'][number]
/** Where a game is: a group's ID, or one of these two. */
export type Place = string
export const NOT_SET = 'notSet'
export const EXCLUDED = 'excluded'
export type Direction = -1 | 1

const same = (a: string, b: string): boolean => gameKey(a) === gameKey(b)
const without = (games: readonly string[], game: string): string[] =>
  games.filter((g) => !same(g, game))

export function placeOf(lists: Lists, game: string): Place {
  if (lists.exclude.some((g) => same(g, game))) return EXCLUDED
  return lists.groups.find((group) => group.games.some((g) => same(g, game)))?.id ?? NOT_SET
}

/** Each ranked game's number, counted through all the groups; by gameKey. */
export function ranksOf(lists: Lists): ReadonlyMap<string, number> {
  const ranked = lists.groups.flatMap((group) => group.games)
  return new Map(ranked.map((game, i) => [gameKey(game), i + 1]))
}

/** Puts a game in a group (before `before`, or at the end), in Excluded, or in neither. */
export function putGame(lists: Lists, game: string, place: Place, before?: string): Lists {
  if (before !== undefined && same(before, game)) return lists
  const insert = (games: readonly string[]): string[] => {
    const rest = without(games, game)
    const at = before === undefined ? -1 : rest.findIndex((g) => same(g, before))
    return at < 0 ? [...rest, game] : [...rest.slice(0, at), game, ...rest.slice(at)]
  }
  return {
    ...lists,
    groups: lists.groups.map((group) => ({
      ...group,
      games: group.id === place ? insert(group.games) : without(group.games, game)
    })),
    exclude: place === EXCLUDED ? insert(lists.exclude) : without(lists.exclude, game)
  }
}

/**
 * One place earlier or later, going on into the next group at a group's end. Undefined when
 * there's nowhere to go.
 */
export function stepGame(lists: Lists, game: string, direction: Direction): Lists | undefined {
  const from = lists.groups.findIndex((group) => group.games.some((g) => same(g, game)))
  const group = lists.groups[from]
  if (!group) return undefined
  const at = group.games.findIndex((g) => same(g, game))
  const inside = at + direction
  if (inside >= 0 && inside < group.games.length) {
    // Before the one above, or before the one after the next.
    return putGame(lists, game, group.id, group.games[direction < 0 ? inside : at + 2])
  }
  const next = lists.groups[from + direction]
  if (!next) return undefined
  return putGame(lists, game, next.id, direction < 0 ? undefined : next.games[0])
}

/** Puts a group before another, or last. */
export function putGroup(lists: Lists, id: string, before: string | undefined): Lists {
  const group = lists.groups.find((g) => g.id === id)
  if (!group || before === id) return lists
  const rest = lists.groups.filter((g) => g.id !== id)
  const at = before === undefined ? -1 : rest.findIndex((g) => g.id === before)
  const groups = at < 0 ? [...rest, group] : [...rest.slice(0, at), group, ...rest.slice(at)]
  return { ...lists, groups }
}

export function stepGroup(lists: Lists, id: string, direction: Direction): Lists | undefined {
  const at = lists.groups.findIndex((g) => g.id === id)
  if (at < 0 || !lists.groups[at + direction]) return undefined
  return putGroup(lists, id, lists.groups[direction < 0 ? at - 1 : at + 2]?.id)
}

export const addGroup = (lists: Lists, id: string, name: string): Lists => ({
  ...lists,
  groups: [...lists.groups, { id, name, games: [] }]
})

export const renameGroup = (lists: Lists, id: string, name: string): Lists => ({
  ...lists,
  groups: lists.groups.map((g) => (g.id === id ? { ...g, name } : g))
})

/** Its games go back to Not set. */
export const removeGroup = (lists: Lists, id: string): Lists => ({
  ...lists,
  groups: lists.groups.filter((g) => g.id !== id)
})

export const collectedOn = (lists: Lists, game: string): PlatformChoice =>
  lists.onlyOn.find((o) => same(o.game, game))?.platform ?? 'both'

export const isCollectedOn = (lists: Lists, game: string, platform: Platform): boolean => {
  const choice = collectedOn(lists, game)
  return choice === 'both' || choice === platform
}

export const collectOn = (lists: Lists, game: string, on: PlatformChoice): Lists => ({
  ...lists,
  onlyOn: [
    ...lists.onlyOn.filter((o) => !same(o.game, game)),
    ...(on === 'both' ? [] : [{ game, platform: on }])
  ]
})
