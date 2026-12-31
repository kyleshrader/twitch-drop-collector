// What the Steam import lists and ticks. Pure, so it's unit-tested apart from the window.
import { gameKey, steamCoverUrl, steamGameName, type SteamGame } from '@tdc/ipc-contract'
import type { KnownGames, LibraryGame, SeenByGame } from '../library/library'
import { EXCLUDED, NOT_SET, placeOf, STEAM_GROUP, type Lists, type Place } from '../lists'
import { PLATFORMS } from '../platform'
import { strings as app } from '../strings'
import { strings } from './strings'

export interface SteamRow {
  appId: number
  /** gameKey of the name. */
  key: string
  name: string
  cover: string
  minutes: number
  /** Campaigns the app has seen for it, on both platforms. */
  campaigns: number
  place: Place
  /** Where it already is, when that isn't Not set. */
  placeName?: string
}

/** A row for each Steam game, in the order given (most played first). */
export function steamRows(
  games: readonly SteamGame[],
  from: {
    library: readonly LibraryGame[]
    known: KnownGames
    seen: SeenByGame
    lists: Lists
  }
): SteamRow[] {
  const { library, known, seen, lists } = from
  const mine = new Map(library.map((g) => [g.key, g]))
  const names = new Map(lists.groups.map((g) => [g.id, g.name]))
  names.set(EXCLUDED, app.groups.excluded)
  return games.map((game) => {
    const name = steamGameName(game.name)
    const key = gameKey(name)
    const own = mine.get(key)
    const saved = PLATFORMS.map((p) => [p, known[p]?.get(key)] as const)
    const campaigns =
      own?.seen ?? saved.reduce((n, [p, g]) => n + (g?.id ? (seen[p]?.[g.id] ?? 0) : 0), 0)
    const cover =
      own?.boxArtUrl ??
      saved.find(([, g]) => g?.boxArtUrl)?.[1]?.boxArtUrl ??
      steamCoverUrl(game.appId)
    const place = placeOf(lists, name)
    const placeName = names.get(place)
    return {
      appId: game.appId,
      key,
      name,
      cover,
      minutes: game.minutes,
      campaigns,
      place,
      ...(placeName === undefined ? {} : { placeName })
    }
  })
}

export type SteamFilter = 'all' | 'had'

export const inFilter = (rows: readonly SteamRow[], filter: SteamFilter): readonly SteamRow[] =>
  filter === 'had' ? rows.filter((r) => r.campaigns > 0) : rows

export function searched(rows: readonly SteamRow[], query: string): readonly SteamRow[] {
  const q = query.trim().toLowerCase()
  return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows
}

/** What the user ticked or unticked, by appId. */
export type Choices = ReadonlyMap<number, boolean>

/** Ticked unless it's in a group or excluded already, so importing doesn't move it by surprise. */
export const isTicked = (row: SteamRow, choices: Choices): boolean =>
  choices.get(row.appId) ?? row.place === NOT_SET

/**
 * Select all: every game that isn't in a group or excluded already. Those stay where they are
 * unless they're ticked one by one. Unticking leaves none.
 */
export function tickAll(rows: readonly SteamRow[], choices: Choices, on: boolean): Choices {
  const next = new Map(choices)
  for (const row of rows) if (!on || row.place === NOT_SET) next.set(row.appId, on)
  return next
}

export function allTicked(rows: readonly SteamRow[], choices: Choices): boolean {
  const free = rows.filter((row) => row.place === NOT_SET)
  return free.length > 0 && free.every((row) => isTicked(row, choices))
}

/** The names to add: each ticked game once, in the rows' order. */
export function tickedNames(rows: readonly SteamRow[], choices: Choices): string[] {
  const names = new Map<string, string>()
  for (const row of rows) {
    if (isTicked(row, choices) && !names.has(row.key)) names.set(row.key, row.name)
  }
  return [...names.values()]
}

/** "Add to": the user's groups, Steam's group if it has yet to be made, then Not set. */
export function addToOptions(lists: Lists): { id: Place; name: string }[] {
  // Main keeps at most 100 groups.
  const room = lists.groups.length < 100 && !lists.groups.some((g) => g.id === STEAM_GROUP)
  return [
    ...lists.groups.map(({ id, name }) => ({ id, name })),
    ...(room ? [{ id: STEAM_GROUP, name: strings.group }] : []),
    { id: NOT_SET, name: app.groups.notSet }
  ]
}
