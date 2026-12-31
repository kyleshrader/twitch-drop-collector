// The two Web API calls. The key goes in a header, since hosts may log addresses; those still hold
// the SteamID, so never log them or pass on a fetch error's text.

const API = 'https://api.steampowered.com'
const ATTEMPT_MS = 8000
/** For all attempts together, to answer inside the function's 15 seconds. */
const DEADLINE_MS = 12_000
const MAX_GAMES = 20_000
const MAX_NAME = 200

export interface Game {
  appId: number
  name: string
  minutes: number
}

export interface SteamStats {
  calls: number
  ms: number
  max: number
}

export class SteamError extends Error {}

/** Runs one call to Steam, counting it. Whatever goes wrong becomes a bare SteamError. */
export async function timed<T>(
  stats: SteamStats,
  now: () => number,
  call: () => Promise<T>
): Promise<T> {
  const start = now()
  stats.calls += 1
  try {
    return await call()
  } catch {
    throw new SteamError('Steam call failed')
  } finally {
    const ms = now() - start
    stats.ms += ms
    stats.max = Math.max(stats.max, ms)
  }
}

async function getJson(
  url: string,
  key: string,
  fetcher: typeof fetch,
  now: () => number,
  stats: SteamStats,
  deadline: number
): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    const reply = await timed(stats, now, async () => {
      const timeout = Math.max(1, Math.min(ATTEMPT_MS, deadline - now()))
      const response = await fetcher(url, {
        headers: { 'x-webapi-key': key },
        redirect: 'error',
        signal: AbortSignal.timeout(timeout)
      })
      // One retry, for server errors only.
      if (response.status >= 500 && attempt === 1) return { retry: true as const }
      if (!response.ok) throw new Error('steam')
      return { retry: false as const, body: (await response.json()) as unknown }
    })
    if (!reply.retry) return reply.body
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0

/** Cut to length without leaving half of a surrogate pair. */
const clip = (name: string): string =>
  name.length <= MAX_NAME ? name : name.slice(0, MAX_NAME).replace(/[\uD800-\uDBFF]$/, '')

export function parseGames(body: unknown): Game[] | 'private' {
  const response = isObject(body) ? body['response'] : undefined
  if (!isObject(response)) throw new SteamError('shape')
  // Steam leaves the count out when it may not show the list.
  if (response['game_count'] === undefined) return 'private'
  const list = response['games'] ?? []
  if (!isCount(response['game_count']) || !Array.isArray(list)) throw new SteamError('shape')

  const games: Game[] = []
  for (const entry of list as unknown[]) {
    if (games.length === MAX_GAMES) break
    if (!isObject(entry)) continue
    const { appid, name, playtime_forever: minutes } = entry
    if (!isCount(appid) || appid === 0 || typeof name !== 'string' || !name) continue
    if (!isCount(minutes)) continue
    games.push({ appId: appid, name: clip(name), minutes })
  }
  return games
}

export function parseName(body: unknown, id: string): string {
  const response = isObject(body) ? body['response'] : undefined
  const players = isObject(response) ? response['players'] : undefined
  if (!Array.isArray(players)) throw new SteamError('shape')
  const player = (players as unknown[]).find((p) => isObject(p) && p['steamid'] === id)
  const name = isObject(player) ? player['personaname'] : undefined
  return typeof name === 'string' ? clip(name) : ''
}

export async function readLibrary(
  key: string,
  id: string,
  fetcher: typeof fetch,
  now: () => number,
  stats: SteamStats
): Promise<{ private: true } | { name: string; games: Game[] }> {
  const deadline = now() + DEADLINE_MS
  const get = (path: string, query: Record<string, string>): Promise<unknown> =>
    getJson(`${API}${path}?${new URLSearchParams(query)}`, key, fetcher, now, stats, deadline)

  // Both are waited for, so the stats are complete even when one fails.
  const [summary, owned] = await Promise.allSettled([
    get('/ISteamUser/GetPlayerSummaries/v2/', { steamids: id }),
    get('/IPlayerService/GetOwnedGames/v1/', {
      steamid: id,
      include_appinfo: '1',
      include_played_free_games: '1',
      skip_unvetted_apps: '0'
    })
  ])
  if (owned.status === 'rejected') throw new SteamError('owned games')
  const games = parseGames(owned.value)
  if (games === 'private') return { private: true }
  if (summary.status === 'rejected') throw new SteamError('summary')
  return { name: parseName(summary.value, id), games }
}
