// Which platforms have a category for a game, asked by name and remembered in
// userData/game-platforms.json. A question that couldn't be answered has no answer, not a no.
import { KickError } from '@tdc/api'
import type { SettingsStore } from '@tdc/config'
import type { GamePlatforms } from '@tdc/ipc-contract'
import { gameKey, type Clock, type Logger } from '@tdc/kernel'
import { z } from 'zod'

const DAY_MS = 24 * 60 * 60 * 1000
/** How long an answer is good for: a new category turns a no into a yes sooner than not. */
const YES_FOR_MS = 30 * DAY_MS
const NO_FOR_MS = 7 * DAY_MS
/** The cache file is written at most this often. */
export const SAVE_EVERY_MS = 3000
const KICK_AT_ONCE = 3
/** How long Kick is left alone after it refuses (too many requests, or its bot check). */
export const KICK_PAUSE_MS = 5 * 60_000

const Answer = z.object({ has: z.boolean(), at: z.number() })
const Entry = z.object({ twitch: Answer.optional(), kick: Answer.optional() })
const Cache = z.record(z.string(), Entry)
type Entry = z.infer<typeof Entry>
type Platform = keyof Entry
type Found = Promise<boolean | undefined>

export interface GamePlatformsService {
  /** In the order asked. */
  find(names: readonly string[]): Promise<GamePlatforms[]>
  /** Writes what hasn't been written yet. */
  stop(): Promise<void>
}

export async function createGamePlatforms(deps: {
  twitch: (names: string[]) => Promise<boolean[]>
  kick: (name: string, signal?: AbortSignal) => Promise<boolean>
  store: SettingsStore
  clock: Clock
  logger: Logger
}): Promise<GamePlatformsService> {
  const { store, clock, logger } = deps
  const now = (): number => clock.now().getTime()

  const load = async (): Promise<Map<string, Entry>> => {
    try {
      const saved = Cache.safeParse((await store.read()) ?? {})
      if (saved.success) return new Map(Object.entries(saved.data))
      logger.warn('The saved game platforms were invalid and are ignored')
    } catch (error) {
      logger.warn('Reading the saved game platforms failed', { error })
    }
    return new Map()
  }
  const cache = await load()

  const fresh = (key: string, platform: Platform): boolean | undefined => {
    const answer = cache.get(key)?.[platform]
    if (!answer) return undefined
    return now() - answer.at < (answer.has ? YES_FOR_MS : NO_FOR_MS) ? answer.has : undefined
  }

  let timer: NodeJS.Timeout | undefined
  let dirty = false
  let writing: Promise<void> = Promise.resolve()
  const write = (): Promise<void> => {
    clearTimeout(timer)
    timer = undefined
    if (!dirty) return writing
    dirty = false
    const data = Object.fromEntries(cache)
    writing = writing
      .then(() => store.write(data))
      .catch((error: unknown) => logger.warn('Saving the game platforms failed', { error }))
    return writing
  }
  const remember = (key: string, platform: Platform, has: boolean): void => {
    cache.set(key, { ...cache.get(key), [platform]: { has, at: now() } })
    dirty = true
    timer ??= setTimeout(() => void write(), SAVE_EVERY_MS)
  }

  /** Lookups on their way, so a game asked about twice at once is asked once. */
  const pending = { twitch: new Map<string, Found>(), kick: new Map<string, Found>() }
  const track = (platform: Platform, key: string, lookup: Found): void => {
    pending[platform].set(
      key,
      lookup.then((has) => {
        pending[platform].delete(key)
        if (has !== undefined) remember(key, platform, has)
        return has
      })
    )
  }

  const askTwitch = (games: ReadonlyMap<string, string>): void => {
    const missing = [...games].filter(
      ([key]) => fresh(key, 'twitch') === undefined && !pending.twitch.has(key)
    )
    if (missing.length === 0) return
    const batch = Promise.resolve()
      .then(() => deps.twitch(missing.map(([, name]) => name)))
      .catch((error: unknown) => {
        logger.warn('Asking Twitch about games failed', { error: String(error) })
        return [] as boolean[]
      })
    missing.forEach(([key], i) =>
      track(
        'twitch',
        key,
        batch.then((found) => found[i])
      )
    )
  }

  // Kick is asked one game per request: a few at a time, over all calls.
  let running = 0
  const waiting: (() => void)[] = []
  let pausedUntil = 0
  const lookUpKick = async (name: string): Found => {
    // A finished lookup hands its place to the next one waiting.
    if (running < KICK_AT_ONCE) running++
    else await new Promise<void>((resolve) => waiting.push(resolve))
    try {
      if (now() < pausedUntil) return undefined
      return await deps.kick(name)
    } catch (error) {
      if (error instanceof KickError && (error.status === 429 || error.status === 403)) {
        pausedUntil = now() + KICK_PAUSE_MS
      }
      logger.warn('Asking Kick about a game failed', { error: String(error) })
      return undefined
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
  const askKick = (games: ReadonlyMap<string, string>): void => {
    for (const [key, name] of games) {
      if (fresh(key, 'kick') === undefined && !pending.kick.has(key)) {
        track('kick', key, lookUpKick(name))
      }
    }
  }

  const answer = (platform: Platform, key: string): Found | boolean | undefined =>
    fresh(key, platform) ?? pending[platform].get(key)

  return {
    find(names) {
      const games = new Map(names.map((name) => [gameKey(name), name]))
      askTwitch(games)
      askKick(games)
      return Promise.all(
        names.map(async (game) => {
          const key = gameKey(game)
          const [twitch, kick] = await Promise.all([answer('twitch', key), answer('kick', key)])
          return {
            game,
            ...(twitch !== undefined ? { twitch } : {}),
            ...(kick !== undefined ? { kick } : {})
          }
        })
      )
    },
    stop: write
  }
}
