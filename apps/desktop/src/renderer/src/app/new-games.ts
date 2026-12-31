// New games: a game is new for 7 days after its first campaign appears on either platform, and is
// still to sort until the user chooses a group, Not set or Excluded for it (the design's DATA.md).
import { gameKey, type CampaignView } from '@tdc/ipc-contract'
import { useMemo } from 'react'
import { useLists, useNow, usePastCampaigns } from './data'
import { markSorted as mark, NOT_SET, placeOf, type Lists } from './lists'
import { onPlatform, PLATFORMS, type Platform } from './platform'
import { useSources } from './sources'

export const NEW_FOR_MS = 7 * 24 * 60 * 60_000

/** A campaign as far as newness needs it: current and past ones together. */
export type CampaignRecord = CampaignView & { platform: Platform }

export interface NewGame {
  game: string
  /** When its first campaign appeared, on either platform. */
  since: string
  /** The platforms with a campaign now. */
  platforms: Platform[]
  /** Its campaigns that aren't over, Twitch's first. */
  campaigns: CampaignRecord[]
  sorted: boolean
  /** When the user chose its place; absent for one that only has a group. */
  sortedAt?: string
}

/** The games new now, the newest first. */
export function newGames(records: readonly CampaignRecord[], lists: Lists, now: number): NewGame[] {
  const byGame = new Map<string, CampaignRecord[]>()
  for (const record of records) {
    const key = gameKey(record.game)
    const own = byGame.get(key)
    if (own) own.push(record)
    else byGame.set(key, [record])
  }
  const chosen = new Map((lists.sorted ?? []).map((s) => [gameKey(s.game), s.at]))
  const games: NewGame[] = []
  for (const [key, own] of byGame) {
    // A campaign from before the app kept a history: the game isn't new.
    if (own.some((c) => c.firstSeenAt === undefined)) continue
    const since = Math.min(...own.map((c) => Date.parse(c.firstSeenAt!)))
    if (now - since >= NEW_FOR_MS) continue
    const running = own.filter(
      (c) => !c.archived && c.state !== 'expired' && Date.parse(c.endsAt) > now
    )
    const campaigns = PLATFORMS.flatMap((p) => running.filter((c) => c.platform === p))
    const name = (campaigns[0] ?? own[0]!).game
    const sortedAt = chosen.get(key)
    games.push({
      game: name,
      since: new Date(since).toISOString(),
      platforms: PLATFORMS.filter((p) => campaigns.some((c) => c.platform === p)),
      campaigns,
      // A game already in a group or excluded has had its choice.
      sorted: sortedAt !== undefined || placeOf(lists, name) !== NOT_SET,
      ...(sortedAt === undefined ? {} : { sortedAt })
    })
  }
  return games.sort((a, b) => Date.parse(b.since) - Date.parse(a.since))
}

/** Those still to sort. */
export const unsorted = (
  records: readonly CampaignRecord[],
  lists: Lists,
  now: number
): NewGame[] => newGames(records, lists, now).filter((g) => !g.sorted)

/** `toSort.length` is the number beside New games in the sidebar. */
export function useNewGames(): { all: NewGame[]; toSort: NewGame[] } {
  const sources = useSources()
  const past = usePastCampaigns()
  const { lists } = useLists()
  const now = useNow(60_000)
  const twitch = sources[0]?.miner?.campaigns
  const kick = sources[1]?.miner?.campaigns
  return useMemo(() => {
    const live = [...onPlatform(twitch ?? [], 'twitch'), ...onPlatform(kick ?? [], 'kick')]
    // The saved copy of a current campaign adds nothing but its first sighting.
    const all = newGames([...live, ...past], lists, now)
    const unique = all.map((g) => ({
      ...g,
      campaigns: [...new Map(g.campaigns.map((c) => [`${c.platform}:${c.id}`, c])).values()]
    }))
    return { all: unique, toSort: unique.filter((g) => !g.sorted) }
  }, [twitch, kick, past, lists, now])
}

export function markSorted(
  lists: Lists,
  games: readonly string[],
  at: string = new Date().toISOString()
): Lists {
  return mark(lists, games, at)
}
