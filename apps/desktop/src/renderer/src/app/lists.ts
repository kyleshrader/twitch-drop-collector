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

/**
 * Records that the user chose a place for these games, which takes a new game out of those still
 * to sort. The oldest records go when there's no room.
 */
export function markSorted(lists: Lists, games: readonly string[], at: string): Lists {
  if (games.length === 0) return lists
  const keys = new Set(games.map(gameKey))
  const rest = (lists.sorted ?? []).filter((s) => !keys.has(gameKey(s.game)))
  const sorted = [...rest, ...games.map((game) => ({ game, at }))].slice(-LIST_LIMIT)
  return { ...lists, sorted }
}

/**
 * Puts a game in a group (before `before`, or at the end), in Excluded, or in neither. Every way
 * of choosing a place goes through here or putGames, so the game counts as sorted.
 */
export function putGame(
  lists: Lists,
  game: string,
  place: Place,
  before?: string,
  at: string = new Date().toISOString()
): Lists {
  if (before !== undefined && same(before, game)) return lists
  const insert = (games: readonly string[]): string[] => {
    const rest = without(games, game)
    const index = before === undefined ? -1 : rest.findIndex((g) => same(g, before))
    return index < 0 ? [...rest, game] : [...rest.slice(0, index), game, ...rest.slice(index)]
  }
  // Kept in `added` so a game without campaigns doesn't drop out of the library.
  let added = without(lists.added, game)
  if (place === NOT_SET && added.length < LIST_LIMIT) added = insert(added)
  return {
    ...markSorted(lists, [game], at),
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
  newName?: string,
  at: string = new Date().toISOString()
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
  const after = (id: Place, games: readonly string[]): string[] =>
    id === place ? [...games, ...more] : rest(games)
  const groups = lists.groups.map((g) => ({ ...g, games: after(g.id, g.games) }))
  if (!group && !fixed) groups.push({ id: place, name: newName!, games: more })
  const chosen = names.filter((name) => moved.has(gameKey(name)))
  return {
    ...markSorted(lists, chosen, at),
    groups,
    exclude: after(EXCLUDED, lists.exclude),
    added: after(NOT_SET, lists.added)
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

/** Its games go to the start of Not set, in their order. */
export function removeGroup(lists: Lists, id: string): Lists {
  const gone = lists.groups.find((g) => g.id === id)
  if (!gone) return lists
  const there = new Set(lists.added.map(gameKey))
  const back = gone.games.filter((g) => !there.has(gameKey(g)))
  return {
    ...lists,
    groups: lists.groups.filter((g) => g.id !== id),
    // Nobody already in Not set is pushed out.
    added: [...back.slice(0, Math.max(0, LIST_LIMIT - lists.added.length)), ...lists.added]
  }
}

/** Undo of deleting a group: it goes back where it was, with its games in their order. */
export function restoreGroup(now: Lists, before: Lists, id: string): Lists {
  const at = before.groups.findIndex((g) => g.id === id)
  const group = before.groups[at]
  if (!group || now.groups.some((g) => g.id === id)) return now
  const keys = new Set(group.games.map(gameKey))
  const rest = (games: readonly string[]): string[] => games.filter((g) => !keys.has(gameKey(g)))
  const groups = now.groups.map((g) => ({ ...g, games: rest(g.games) }))
  groups.splice(at, 0, group)
  const wasNotSet = new Set(before.added.map(gameKey))
  return {
    ...now,
    groups,
    exclude: rest(now.exclude),
    added: now.added.filter((g) => !keys.has(gameKey(g)) || wasNotSet.has(gameKey(g)))
  }
}

/**
 * Undo of moving games: each goes back to the place it had, and is unsorted again if it was.
 * Whatever else changed meanwhile stays.
 */
export function restoreGames(now: Lists, before: Lists, games: readonly string[]): Lists {
  const keys = new Set(games.map(gameKey))
  const rest = (list: readonly string[]): string[] => list.filter((g) => !keys.has(gameKey(g)))
  // Put back from the top, so each one's old neighbors are counted.
  const back = (list: readonly string[], old: readonly string[]): string[] => {
    const next = rest(list)
    old.forEach((game, index) => {
      if (keys.has(gameKey(game))) next.splice(Math.min(index, next.length), 0, game)
    })
    return next
  }
  const oldGames = (id: string): string[] => before.groups.find((g) => g.id === id)?.games ?? []
  return {
    ...now,
    groups: now.groups.map((g) => ({ ...g, games: back(g.games, oldGames(g.id)) })),
    exclude: back(now.exclude, before.exclude),
    added: back(now.added, before.added),
    sorted: [
      ...(now.sorted ?? []).filter((s) => !keys.has(gameKey(s.game))),
      ...(before.sorted ?? []).filter((s) => keys.has(gameKey(s.game)))
    ]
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
