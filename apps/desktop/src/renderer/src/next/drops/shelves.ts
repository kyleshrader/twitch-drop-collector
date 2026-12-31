// The Up next page's shelves: both platforms' queues as one list of games. Pure, so it's tested
// apart from the page.
import {
  gameKey,
  type CampaignView,
  type MinerView,
  type QueueEntryView,
  type QueuePieceView
} from '@tdc/ipc-contract'
import type { Platform } from '../platform'

export interface Source {
  platform: Platform
  miner: MinerView
  signedIn: boolean
}

export interface ShelfCampaign {
  platform: Platform
  campaign: CampaignView
  /** Its place in the platform's queue; absent when it hasn't started or is being collected. */
  entry?: QueueEntryView
  piece?: QueuePieceView
  /** Being collected now. */
  current: boolean
}

export interface ShelfGame {
  /** Unique on the page: the shelf and the game. */
  id: string
  key: string
  name: string
  boxArtUrl?: string
  campaigns: ShelfCampaign[]
}

export interface Shelves {
  /** Queued, in the order they start. */
  next: ShelfGame[]
  /** Not mined because only games in a group are. */
  notSet: ShelfGame[]
  /** Collected once the game account is linked. */
  notLinked: ShelfGame[]
  /** Badge campaigns while those are off, and campaigns that haven't started. */
  waiting: ShelfGame[]
  /** Public campaigns of a platform the user isn't signed in to. */
  browse: { platform: Platform; games: ShelfGame[] }[]
}

function gamesFrom(sources: readonly Source[], shelf: string): ShelfGame[] {
  const games = new Map<string, ShelfGame>()
  const add = (item: ShelfCampaign): void => {
    const { game, boxArtUrl } = item.campaign
    const key = gameKey(game)
    const known = games.get(key)
    if (known) {
      known.campaigns.push(item)
      if (boxArtUrl) known.boxArtUrl ??= boxArtUrl
    } else {
      games.set(key, {
        id: `${shelf}:${key}`,
        key,
        name: game,
        ...(boxArtUrl ? { boxArtUrl } : {}),
        campaigns: [item]
      })
    }
  }
  for (const { platform, miner } of sources) {
    const byId = new Map(miner.campaigns.map((c) => [c.id, c]))
    for (const piece of miner.queue?.pieces ?? []) {
      for (const entry of piece.entries) {
        const campaign = byId.get(entry.campaignId)
        if (campaign) add({ platform, campaign, entry, piece, current: false })
      }
    }
    const upcoming = miner.campaigns
      .filter((c) => c.state === 'upcoming')
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    for (const campaign of upcoming) add({ platform, campaign, current: false })
  }
  // The campaign being collected is in the player; here it only completes its game's list.
  for (const { platform, miner } of sources) {
    const campaign = miner.campaigns.find((c) => c.id === miner.active?.campaignId)
    const game = campaign && games.get(gameKey(campaign.game))
    if (game) game.campaigns.unshift({ platform, campaign, current: true })
  }
  return [...games.values()]
}

/** When the first of a game's campaigns starts, in minutes from now. */
const startOf = (game: ShelfGame): number =>
  Math.min(
    ...game.campaigns.map((c) =>
      c.entry?.mined ? (c.entry.startsInMinutes ?? Number.MAX_VALUE) : Number.POSITIVE_INFINITY
    )
  )

/** `excludedGame`: a game on the Excluded list, or not collected on that platform. */
export function shelvesOf(
  sources: readonly Source[],
  excludedGame: (game: string, platform: Platform) => boolean = () => false
): Shelves {
  const allowed = sources.map((s) => ({
    ...s,
    miner: {
      ...s.miner,
      campaigns: s.miner.campaigns.filter(
        (c) => c.id === s.miner.active?.campaignId || !excludedGame(c.game, s.platform)
      )
    }
  }))
  const mining = allowed.filter((s) => s.signedIn)
  const games = gamesFrom(mining, 'queue')
  const some = (game: ShelfGame, test: (e: QueueEntryView) => boolean): boolean =>
    game.campaigns.some((c) => c.entry !== undefined && test(c.entry))
  const next = games.filter((g) => some(g, (e) => e.mined))
  // One platform: its queue's own order. Two: whichever starts sooner.
  if (mining.length > 1) next.sort((a, b) => startOf(a) - startOf(b) || 0)
  const rest = games.filter((g) => !next.includes(g))
  const notSet = rest.filter((g) => some(g, (e) => e.notMined === 'priorityOnly'))
  const notLinked = rest.filter(
    (g) => !notSet.includes(g) && some(g, (e) => e.notMined === 'notLinked')
  )
  return {
    next,
    notSet,
    notLinked,
    waiting: rest.filter((g) => !notSet.includes(g) && !notLinked.includes(g)),
    browse: allowed
      .filter((s) => !s.signedIn)
      .map((s) => ({ platform: s.platform, games: gamesFrom([s], s.platform) }))
      .filter((shelf) => shelf.games.length > 0)
  }
}
