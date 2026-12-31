// Edits of the user's game lists (settings.lists): each gives the whole new lists, which main
// checks, tidies and stores. Games are matched by gameKey, so either platform's spelling works.
import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import type { Platform } from './platform'

export type Lists = SettingsView['lists']
export type Group = Lists['groups'][number]
/** Where a game is: a group's ID, or one of these two. */
export type Place = string
export const NOT_SET = 'notSet'
export const EXCLUDED = 'excluded'
export type Direction = -1 | 1
/** The group Steam's games go in unless another is picked. */
export const STEAM_GROUP = 'steam'
/** The most names main keeps in a group, in Excluded or in `added`. */
export const LIST_LIMIT = 5000

const same = (a: string, b: string): boolean => gameKey(a) === gameKey(b)
const without = (games: readonly string[], game: string): string[] =>
  games.filter((g) => !same(g, game))

// Every listed game's place, by gameKey, worked out once for each version of the lists: looking
// through them for each game is too slow with thousands.
const places = new WeakMap<Lists, ReadonlyMap<string, Place>>()

function placesOf(lists: Lists): ReadonlyMap<string, Place> {
  let index = places.get(lists)
  if (index) return index
  const map = new Map<string, Place>()
  for (const group of lists.groups) {
    for (const game of group.games) {
      const key = gameKey(game)
      if (!map.has(key)) map.set(key, group.id)
    }
  }
  for (const game of lists.exclude) map.set(gameKey(game), EXCLUDED)
  index = map
  places.set(lists, index)
  return index
}

export const placeOf = (lists: Lists, game: string): Place =>
  placesOf(lists).get(gameKey(game)) ?? NOT_SET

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
  // Kept in `added` so a game without campaigns doesn't drop out of the library.
  let added = without(lists.added, game)
  if (place === NOT_SET && added.length < LIST_LIMIT) added = [...added, game]
  return {
    ...lists,
    groups: lists.groups.map((group) => ({
      ...group,
      games: group.id === place ? insert(group.games) : without(group.games, game)
    })),
    exclude: place === EXCLUDED ? insert(lists.exclude) : without(lists.exclude, game),
    added
  }
}

/**
 * Puts many games in one place at once, in the order given, as far as there's room: the ones
 * that don't fit stay where they are. A group that doesn't exist yet is made last, when it's
 * given a name.
 */
export function putGames(
  lists: Lists,
  names: readonly string[],
  place: Place,
  newName?: string
): Lists {
  const group = lists.groups.find((g) => g.id === place)
  const fixed = place === NOT_SET || place === EXCLUDED
  if (!group && !fixed && newName === undefined) return lists
  const target =
    place === NOT_SET ? lists.added : place === EXCLUDED ? lists.exclude : (group?.games ?? [])
  const there = new Set(target.map(gameKey))
  const moved = new Set<string>()
  const more: string[] = []
  let room = LIST_LIMIT - target.length
  for (const name of names) {
    const key = gameKey(name)
    if (moved.has(key)) continue
    if (!there.has(key)) {
      if (room <= 0) continue
      room -= 1
      more.push(name)
    }
    moved.add(key)
  }
  if (moved.size === 0) return lists
  const rest = (games: readonly string[]): string[] => games.filter((g) => !moved.has(gameKey(g)))
  const at = (id: Place, games: readonly string[]): string[] =>
    id === place ? [...games, ...more] : rest(games)
  const groups = lists.groups.map((g) => ({ ...g, games: at(g.id, g.games) }))
  if (!group && !fixed) groups.push({ id: place, name: newName!, games: more })
  return {
    ...lists,
    groups,
    exclude: at(EXCLUDED, lists.exclude),
    added: at(NOT_SET, lists.added)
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
export function removeGroup(lists: Lists, id: string): Lists {
  const gone = lists.groups.find((g) => g.id === id)
  if (!gone) return lists
  const there = new Set(lists.added.map(gameKey))
  const back = gone.games.filter((g) => !there.has(gameKey(g)))
  return {
    ...lists,
    groups: lists.groups.filter((g) => g.id !== id),
    added: [...lists.added, ...back].slice(0, Math.max(LIST_LIMIT, lists.added.length))
  }
}

export const isCollectedOn = (lists: Lists, game: string, platform: Platform): boolean =>
  !lists.skipOn.some((s) => s.platform === platform && same(s.game, game))

/** Turns one platform on or off for a game. With both off, it still keeps its group and place. */
export function setCollectedOn(lists: Lists, game: string, platform: Platform, on: boolean): Lists {
  if (isCollectedOn(lists, game, platform) === on) return lists
  const skipOn = on
    ? lists.skipOn.filter((s) => s.platform !== platform || !same(s.game, game))
    : [...lists.skipOn, { game, platform }]
  return { ...lists, skipOn }
}
