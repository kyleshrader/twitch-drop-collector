// Looks games up on Steam's store by name, with its public search (no key). Only one result with
// the same name counts as the game; anything else is "unsure", and the user searches themselves.
// Answers are kept on disk for 30 days, and Steam is asked one thing at a time.
import type { FetchLike } from '@tdc/api'
import { SteamMatch } from '@tdc/ipc-contract'
import type { Clock, Logger } from '@tdc/kernel'
import { z } from 'zod'

export const LOOKUP_KEPT_MS = 30 * 24 * 60 * 60 * 1000
/** Between one request and the next. */
export const LOOKUP_DELAY_MS = 400
/** After Steam says to slow down, nothing is asked for this long. */
export const LOOKUP_BACKOFF_MS = 5 * 60 * 1000
const TIMEOUT_MS = 15_000
export const LOOKUP_MAX_BYTES = 1024 * 1024
const MAX_KEPT = 5000

const Search = z.object({
  items: z
    .array(z.object({ type: z.string().optional(), name: z.string(), id: z.int().positive() }))
    .optional()
})
const Details = z.record(
  z.string(),
  z.object({
    success: z.boolean(),
    data: z.object({ short_description: z.string().optional() }).optional()
  })
)
const Saved = z.object({
  games: z.record(z.string(), SteamMatch.extend({ checked: z.number() }))
})
type Kept = z.infer<typeof Saved>['games'][string]

/** A name without case, punctuation or trademark signs, so two spellings of one game match. */
export function comparableName(name: string): string {
  return name
    .replace(/[™®©℠]|\((tm|r|c)\)/gi, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’ʼ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
const plain = (text: string): string =>
  text
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name]!)
    .trim()
    .slice(0, 1000)

export interface SteamLookup {
  /** A match for each game that could be looked up; one Steam couldn't be asked about is left out. */
  find(games: readonly string[]): Promise<SteamMatch[]>
}

export function createSteamLookup(deps: {
  fetch: FetchLike
  /** The store's origin (a stand-in in tests). */
  store: string
  cache: { read(): Promise<unknown>; write(data: unknown): Promise<void> }
  clock: Clock
  logger: Logger
  sleep?: (ms: number) => Promise<void>
}): SteamLookup {
  const { clock, logger } = deps
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  let games: Record<string, Kept> | undefined
  let queue: Promise<unknown> = Promise.resolve()
  let blockedUntil = 0
  let asked = false

  const load = async (): Promise<Record<string, Kept>> => {
    if (games) return games
    const saved = Saved.safeParse(await deps.cache.read().catch(() => undefined))
    games ??= saved.success ? saved.data.games : {}
    return games
  }

  const get = async (path: string, query: Record<string, string>): Promise<unknown> => {
    if (clock.now().getTime() < blockedUntil) throw new Error('Waiting before asking Steam again')
    if (asked) await sleep(LOOKUP_DELAY_MS)
    asked = true
    const url = new URL(path, deps.store)
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
    const response = await deps.fetch(url.href, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    if (response.status === 429 || response.status === 403) {
      blockedUntil = clock.now().getTime() + LOOKUP_BACKOFF_MS
    }
    if (!response.ok) throw new Error(`Steam answered ${response.status}`)
    return response.json()
  }

  const describe = async (appId: number): Promise<string | undefined> => {
    const body = Details.parse(
      await get('/api/appdetails', { appids: String(appId), filters: 'basic', l: 'english' })
    )
    const text = body[String(appId)]?.data?.short_description
    return text ? plain(text) || undefined : undefined
  }

  const lookUp = async (game: string): Promise<Kept> => {
    const body = Search.parse(
      await get('/api/storesearch/', { term: game, l: 'english', cc: 'US' })
    )
    const found = (body.items ?? []).filter((i) => !i.type || i.type === 'app')
    const wanted = comparableName(game)
    const same = found.filter((i) => comparableName(i.name) === wanted)
    const checked = clock.now().getTime()
    const only = same.length === 1 ? same[0] : undefined
    if (!only || !wanted) return { game, result: found.length ? 'unsure' : 'none', checked }
    const description = await describe(only.id)
    return {
      game,
      result: 'exact',
      appId: only.id,
      ...(description ? { description } : {}),
      checked
    }
  }

  const one = async (game: string): Promise<SteamMatch | undefined> => {
    const kept = await load()
    const key = comparableName(game) || game
    let entry = kept[key]
    if (!entry || clock.now().getTime() - entry.checked >= LOOKUP_KEPT_MS) {
      try {
        entry = await lookUp(game)
      } catch (error) {
        logger.warn('Looking a game up on Steam failed', { game, error: String(error) })
        return undefined
      }
      kept[key] = entry
      const all = Object.entries(kept)
      if (all.length > MAX_KEPT) delete kept[all.sort((a, b) => a[1].checked - b[1].checked)[0]![0]]
      await deps.cache
        .write({ games: kept })
        .catch((error: unknown) => logger.warn('Saving Steam lookups failed', { error }))
    }
    const { result, appId, description } = entry
    return {
      game,
      result,
      ...(appId !== undefined ? { appId } : {}),
      ...(description !== undefined ? { description } : {})
    }
  }

  return {
    async find(names) {
      // Each game takes its turn, also between calls.
      const answers = names.map((name) => {
        const answer = queue.then(() => one(name))
        queue = answer.catch(() => undefined)
        return answer
      })
      return (await Promise.all(answers)).filter((match) => match !== undefined)
    }
  }
}
