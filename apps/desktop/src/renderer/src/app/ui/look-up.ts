// The addresses behind LookUp.tsx, and asking main about many games at once.
import { MAX_PLATFORM_LOOKUPS, type SteamMatch } from '@tdc/ipc-contract'
import { strings } from '../strings'

export interface LookLink {
  kind: 'view' | 'find' | 'trailers'
  label: string
  tip: string
  url: string
}

export function lookLinks(game: string, match: SteamMatch | undefined): LookLink[] {
  const q = encodeURIComponent(game)
  const trailers: LookLink = {
    kind: 'trailers',
    label: strings.look.trailers,
    tip: strings.look.trailersTip(game),
    url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${game} trailer`)}`
  }
  // Steam has nothing by this name.
  if (match?.result === 'none') return [trailers]
  if (match?.result === 'exact' && match.appId !== undefined) {
    const url = `https://store.steampowered.com/app/${match.appId}/`
    return [{ kind: 'view', label: strings.look.view, tip: strings.look.viewTip, url }, trailers]
  }
  const url = `https://store.steampowered.com/search/?term=${q}`
  const find: LookLink = {
    kind: 'find',
    label: strings.look.find,
    tip: strings.look.findTip(game),
    url
  }
  return [find, trailers]
}

type Lookup = (games: string[]) => Promise<SteamMatch[]>

interface Waiting {
  game: string
  done: (match: SteamMatch) => void
  failed: (error: unknown) => void
}

let waiting: Waiting[] = []

/** Games asked for in one go (a page of them) are looked up together. */
export function matchOf(game: string, lookup: Lookup): Promise<SteamMatch> {
  return new Promise((done, failed) => {
    waiting.push({ game, done, failed })
    if (waiting.length === 1) queueMicrotask(() => void send(lookup))
  })
}

async function send(lookup: Lookup): Promise<void> {
  const all = waiting
  waiting = []
  for (let i = 0; i < all.length; i += MAX_PLATFORM_LOOKUPS) {
    const some = all.slice(i, i + MAX_PLATFORM_LOOKUPS)
    try {
      const matches = await lookup(some.map((w) => w.game))
      some.forEach((w) =>
        w.done(matches.find((m) => m.game === w.game) ?? { game: w.game, result: 'unsure' })
      )
    } catch (error) {
      some.forEach((w) => w.failed(error))
    }
  }
}
