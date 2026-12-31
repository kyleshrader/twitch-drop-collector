// What the Priority groups page shows and how a move changes the lists. Pure, so it's
// unit-tested apart from the page.
import { gameKey, type GameSearchResult, type KnownGameView } from '@tdc/ipc-contract'
import { EXCLUDED, NOT_SET, placeOf, putGame, putGroup, type Lists, type Place } from '../lists'
import { PLATFORMS, type Platform, type PlatformCampaign } from '../platform'

/** How many games Not set and Excluded show before "+N". */
export const FIXED_SHOWN = 19

export interface Game {
  key: string
  name: string
  cover?: string
  /** Campaigns seen, by platform. */
  seen: Record<Platform, number>
  /** A campaign is running now. */
  running: Record<Platform, boolean>
  /** When the first of the running campaigns ends. */
  endsAt?: number
}

export const unknownGame = (name: string, cover?: string): Game => ({
  key: gameKey(name),
  name,
  seen: { twitch: 0, kick: 0 },
  running: { twitch: false, kick: false },
  ...(cover ? { cover } : {})
})

export interface Known {
  /** Each platform's known games, by name. */
  games: Partial<Record<Platform, Readonly<Record<string, KnownGameView>>>>
  /** Campaigns ever seen, by that platform's game ID. */
  seen: Partial<Record<Platform, Readonly<Record<string, number>>>>
}

/**
 * Every game the app knows of, by gameKey: the ones with campaigns, and the ones on the user's
 * lists. `campaigns`: the listed ones and the saved copies of past ones, Twitch's first (its
 * spelling of a name is the one shown).
 */
export function gamesOf(
  campaigns: readonly PlatformCampaign[],
  listed: readonly string[],
  known: Known,
  now: number
): Map<string, Game> {
  const games = new Map<string, Game>()
  const gameIds = new Map<string, Partial<Record<Platform, string>>>()
  const ids = new Set<string>()
  const of = (name: string): Game => {
    const key = gameKey(name)
    const game = games.get(key) ?? unknownGame(name)
    games.set(key, game)
    return game
  }
  for (const c of campaigns) {
    const game = of(c.game)
    if (ids.has(`${c.platform}:${c.id}`)) continue
    ids.add(`${c.platform}:${c.id}`)
    game.seen[c.platform] += 1
    if (c.boxArtUrl) game.cover ??= c.boxArtUrl
    gameIds.set(game.key, { ...gameIds.get(game.key), [c.platform]: c.gameId })
    const ends = Date.parse(c.endsAt)
    if (c.state === 'active' && ends > now) {
      game.running[c.platform] = true
      game.endsAt = Math.min(game.endsAt ?? ends, ends)
    }
  }
  // A game on a list keeps the list's place even without campaigns.
  for (const name of listed) of(name)
  for (const platform of PLATFORMS) {
    for (const [name, saved] of Object.entries(known.games[platform] ?? {})) {
      const game = games.get(gameKey(name))
      if (!game) continue
      if (saved.boxArtUrl) game.cover ??= saved.boxArtUrl
      const id = saved.id ?? gameIds.get(game.key)?.[platform]
      if (id) {
        game.seen[platform] = Math.max(game.seen[platform], known.seen[platform]?.[id] ?? 0)
      }
    }
    for (const [key, byPlatform] of gameIds) {
      const id = byPlatform[platform]
      const game = games.get(key)!
      if (id) game.seen[platform] = Math.max(game.seen[platform], known.seen[platform]?.[id] ?? 0)
    }
  }
  return games
}

export interface Section {
  id: Place
  /** A group's name; Not set's and Excluded's come from the page. */
  name: string
  fixed: boolean
  games: Game[]
}

const byName = (a: Game, b: Game): number => a.name.localeCompare(b.name)

/** The user's groups in order, then Not set (by name) and Excluded. */
export function sectionsOf(lists: Lists, games: ReadonlyMap<string, Game>): Section[] {
  // The list's own spelling: what moves name a game by.
  const listed = (name: string): Game => ({
    ...(games.get(gameKey(name)) ?? unknownGame(name)),
    name
  })
  return [
    ...lists.groups.map((g) => ({
      id: g.id,
      name: g.name,
      fixed: false,
      games: g.games.map(listed)
    })),
    {
      id: NOT_SET,
      name: '',
      fixed: true,
      games: [...games.values()].filter((g) => placeOf(lists, g.name) === NOT_SET).sort(byName)
    },
    { id: EXCLUDED, name: '', fixed: true, games: lists.exclude.map(listed) }
  ]
}

/** The game a drop at `index` goes before; none at the end. */
export const beforeAt = (section: Section, index: number): string | undefined =>
  section.games[index]?.name

/** A dragged game dropped at `index` of a section. Excluded takes it at its start. */
export const dropGame = (lists: Lists, game: string, section: Section, index: number): Lists =>
  putGame(lists, game, section.id, beforeAt(section, section.id === EXCLUDED ? 0 : index))

/** A dragged group put before `before`, or after the last one. */
export const dropGroup = (lists: Lists, dragged: string, before: string | undefined): Lists =>
  putGroup(lists, dragged, before)

/**
 * A picked-up game moved by an arrow key. With tiles, left and right move within a group and up
 * and down go to the next one; in the list, up and down do both. Undefined when there's nowhere
 * to go.
 */
export function keyMove(
  lists: Lists,
  sections: readonly Section[],
  key: string,
  arrow: string,
  list: boolean
): Lists | undefined {
  const at = sections.findIndex((s) => s.games.some((g) => g.key === key))
  const section = sections[at]
  if (!section) return undefined
  const i = section.games.findIndex((g) => g.key === key)
  const name = section.games[i]!.name
  const last = section.games.length - 1
  let way = arrow
  if (list && arrow === 'ArrowUp' && i > 0 && !section.fixed) way = 'ArrowLeft'
  if (list && arrow === 'ArrowDown' && i < last && !section.fixed) way = 'ArrowRight'
  if (way === 'ArrowLeft' || way === 'ArrowRight') {
    if (section.fixed) return undefined
    if (way === 'ArrowLeft') {
      return i > 0 ? putGame(lists, name, section.id, section.games[i - 1]!.name) : undefined
    }
    return i < last ? putGame(lists, name, section.id, section.games[i + 2]?.name) : undefined
  }
  if (way !== 'ArrowUp' && way !== 'ArrowDown') return undefined
  const next = sections[at + (way === 'ArrowUp' ? -1 : 1)]
  if (!next) return undefined
  const atStart = next.id === EXCLUDED || way === 'ArrowDown'
  return putGame(lists, name, next.id, atStart ? next.games[0]?.name : undefined)
}

/** "1st", "2nd", "3rd", "4th", … */
export function ordinal(n: number): string {
  const teen = n % 100 > 10 && n % 100 < 14
  return `${n}${teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
}

export interface Pick {
  game: Game
  /** The platforms marked: where it's running, or in a search, where it is. */
  on: Platform[]
}

/** Running now and in no group, soonest to end first. */
export function runningNotSet(lists: Lists, games: ReadonlyMap<string, Game>): Pick[] {
  return [...games.values()]
    .filter((g) => g.endsAt !== undefined && placeOf(lists, g.name) === NOT_SET)
    .sort((a, b) => a.endsAt! - b.endsAt! || byName(a, b))
    .map((game) => ({ game, on: PLATFORMS.filter((p) => game.running[p]) }))
}

export type Found = Partial<Record<Platform, readonly GameSearchResult[]>>

/**
 * Search results for the panel: the app's own games that match, then the platforms' other ones,
 * without the games already in a group or excluded.
 */
export function searchPicks(
  lists: Lists,
  games: ReadonlyMap<string, Game>,
  found: Found,
  query: string
): Pick[] {
  const q = query.trim().toLowerCase()
  const results = new Map<string, { game: Game; on: Set<Platform> }>()
  const add = (game: Game, platform: Platform | undefined): void => {
    const entry = results.get(game.key) ?? { game, on: new Set<Platform>() }
    if (platform) entry.on.add(platform)
    results.set(game.key, entry)
  }
  for (const game of [...games.values()].sort(byName)) {
    if (!game.name.toLowerCase().includes(q)) continue
    add(game, undefined)
    for (const p of PLATFORMS) if (game.seen[p] > 0) add(game, p)
  }
  for (const platform of PLATFORMS) {
    for (const r of found[platform] ?? []) {
      add(games.get(gameKey(r.name)) ?? unknownGame(r.name, r.boxArtUrl), platform)
    }
  }
  return [...results.values()]
    .filter(({ game }) => placeOf(lists, game.name) === NOT_SET)
    .map(({ game, on }) => ({ game, on: PLATFORMS.filter((p) => on.has(p)) }))
}
