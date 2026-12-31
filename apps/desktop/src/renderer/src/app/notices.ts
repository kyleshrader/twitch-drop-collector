// The design's three notifications: a campaign that won't finish, a claim that failed, and a new
// game.
import { gameKey, type CampaignView, type HistoryView, type MinerView } from '@tdc/ipc-contract'
import { minutesUntil, weekday } from './format'
import { NOT_SET, placeOf, type Lists } from './lists'
import type { Platform } from './platform'

/** A claim that failed. The engine doesn't report these yet; nothing makes one. */
export interface ClaimFailure {
  platform: Platform
  dropId: string
  drop: string
  game: string
  /** ISO. */
  at: string
  retry: () => void
}

export type Notice =
  | {
      kind: 'wontFinish'
      key: string
      platform: Platform
      game: string
      campaignId: string
      needMinutes: number
      endsAfterStart: number
      moveAbove: { campaignId: string; game: string } | undefined
    }
  | { kind: 'claimFailed'; key: string; failure: ClaimFailure }
  | {
      kind: 'newGame'
      key: string
      platforms: Platform[]
      game: string
      campaign: string
      /** When it starts, while it hasn't. */
      starts: string | undefined
    }

export function wontFinish(platform: Platform, miner: MinerView, now: number): Notice[] {
  const byId = new Map(miner.campaigns.map((c) => [c.id, c]))
  return (miner.queue?.pieces ?? []).flatMap((piece) =>
    piece.entries.flatMap((entry): Notice[] => {
      const campaign = byId.get(entry.campaignId)
      if (!entry.warning || !campaign) return []
      const after = minutesUntil(campaign.endsAt, now) - (entry.startsInMinutes ?? 0)
      return [
        {
          kind: 'wontFinish',
          key: `warn:${platform}:${campaign.id}`,
          platform,
          game: campaign.game,
          campaignId: campaign.id,
          needMinutes: entry.needMinutes,
          endsAfterStart: Math.max(0, after),
          moveAbove: entry.warning.moveAbove
        }
      ]
    })
  )
}

export interface PlatformRecord {
  platform: Platform
  history: HistoryView | undefined
  miner: MinerView
}

/** How long a game counts as new after the app first saw a campaign of it. */
const NEW_FOR = 7 * 86_400_000
const FIRST_DAY = 86_400_000

/** When the app first saw each game, on either platform, and when it first saw anything. */
function firstSeen(records: readonly PlatformRecord[]): {
  games: ReadonlyMap<string, number>
  first: number
} {
  const games = new Map<string, number>()
  let first = Infinity
  const saw = (game: string, iso: string | undefined): void => {
    if (!iso) return
    const at = Date.parse(iso)
    const key = gameKey(game)
    games.set(key, Math.min(games.get(key) ?? Infinity, at))
    first = Math.min(first, at)
  }
  for (const { history, miner } of records) {
    if (history?.startedAt) first = Math.min(first, Date.parse(history.startedAt))
    for (const c of miner.campaigns) saw(c.game, c.firstSeenAt)
    for (const e of history?.entries ?? []) {
      if (e.kind === 'new' || e.kind === 'newGame') saw(e.game, e.at)
    }
  }
  return { games, first }
}

/**
 * Games new to the app, still in Not set, with a campaign running or coming: one entry per game,
 * whichever platforms it's on. A game is new for a week after the app first saw it; the ones it
 * found on its first day of use aren't.
 */
export function newGames(records: readonly PlatformRecord[], lists: Lists, now: number): Notice[] {
  const seen = firstSeen(records)
  const found = new Map<
    string,
    { game: string; platforms: Platform[]; campaigns: CampaignView[] }
  >()
  for (const { platform, miner } of records) {
    for (const campaign of miner.campaigns) {
      const key = gameKey(campaign.game)
      const at = seen.games.get(key)
      if (at === undefined || now - at > NEW_FOR || at - seen.first < FIRST_DAY) continue
      if (campaign.state === 'expired' || placeOf(lists, campaign.game) !== NOT_SET) continue
      const entry = found.get(key) ?? { game: campaign.game, platforms: [], campaigns: [] }
      if (!entry.platforms.includes(platform)) entry.platforms.push(platform)
      entry.campaigns.push(campaign)
      found.set(key, entry)
    }
  }
  return [...found].map(([key, { game, platforms, campaigns }]): Notice => {
    const campaign = campaigns.sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]!
    return {
      kind: 'newGame',
      key: `game:${key}`,
      platforms,
      game,
      campaign: campaign.name,
      starts: campaign.state === 'upcoming' ? campaign.startsAt : undefined
    }
  })
}

/** "Saturday" within a week, "Jan 7" further off, the time today. */
export function startDay(starts: string, now: number): string {
  const at = new Date(starts)
  if (at.toDateString() === new Date(now).toDateString()) {
    return at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  }
  return minutesUntil(starts, now) < 6 * 1440
    ? weekday(at.getTime())
    : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
