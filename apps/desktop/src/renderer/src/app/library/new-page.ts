// What the New games page works out: its day headings, a campaign's one line, the words after
// sorting, and taking a choice back. Pure, so it's tested apart from the page.
import { gameKey, type CampaignView } from '@tdc/ipc-contract'
import { duration, minutesUntil, weekday } from '../format'
import { EXCLUDED, NOT_SET, type Lists, type Place } from '../lists'
import type { NewGame } from '../new-games'
import { strings } from './strings'

const t = strings.newPage

export function dayOf(since: string, now: number): string {
  const at = Date.parse(since)
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  if (at >= midnight) return strings.recent.today
  if (at >= new Date(midnight - 1).setHours(0, 0, 0, 0)) return t.yesterday
  return weekday(at)
}

export interface CampaignLine {
  drops: number
  /** "3 drops, 3 h" */
  summary: string
  /** "ends in 12 d" */
  end: string
  /** Under 24 hours: amber. */
  soon: boolean
}

export function campaignLine(campaign: CampaignView, now: number): CampaignLine {
  const drops = campaign.drops.length
  const minutes = Math.max(0, ...campaign.drops.map((d) => d.requiredMinutes))
  const upcoming = Date.parse(campaign.startsAt) > now
  const left = minutesUntil(upcoming ? campaign.startsAt : campaign.endsAt, now)
  return {
    drops,
    summary: `${t.drops(drops)}, ${duration(minutes)}`,
    end: upcoming ? t.startsIn(duration(left)) : t.endsIn(duration(left)),
    soon: !upcoming && left < 24 * 60
  }
}

/** Ending soonest; a game with nothing running goes last. */
export const firstEnd = (game: NewGame): number =>
  Math.min(Number.POSITIVE_INFINITY, ...game.campaigns.map((c) => Date.parse(c.endsAt)))

export const doneText = (place: Place, group: string): string =>
  place === NOT_SET ? t.leftNotSet : place === EXCLUDED ? t.wontCollect : t.addedTo(group)

export const barText = (count: number, place: Place, group: string): string =>
  place === NOT_SET
    ? t.manyLeftNotSet(count)
    : place === EXCLUDED
      ? t.manyWontCollect(count)
      : t.manyAddedTo(count, group)

/**
 * Back to still to sort, as before the choice: in no group, not excluded and not marked sorted.
 * `wasAdded`: the ones that were in the library by hand already, by gameKey.
 */
export function unsortGames(
  lists: Lists,
  names: readonly string[],
  wasAdded: ReadonlySet<string>
): Lists {
  const keys = new Set(names.map(gameKey))
  const rest = (games: readonly string[]): string[] => games.filter((g) => !keys.has(gameKey(g)))
  return {
    ...lists,
    groups: lists.groups.map((g) => ({ ...g, games: rest(g.games) })),
    exclude: rest(lists.exclude),
    added: lists.added.filter((g) => !keys.has(gameKey(g)) || wasAdded.has(gameKey(g))),
    sorted: (lists.sorted ?? []).filter((s) => !keys.has(gameKey(s.game)))
  }
}
