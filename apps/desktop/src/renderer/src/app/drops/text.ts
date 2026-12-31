// The page's lines that are worked out from a campaign.
import type { CampaignView } from '@tdc/ipc-contract'
import { clockTime, minutesUntil, shortDate, timeWatched, hoursMinutes } from '../format'
import { strings } from '../strings'

const t = strings.drops

/** The warning on a campaign that ends before it can be finished. */
export const wontFinishText = (need: number, endsIn: number, startsIn: number): string =>
  t.wontFinishInTime(hoursMinutes(need), hoursMinutes(Math.max(0, endsIn - startsIn)))

/** Which channels count: "Any channel", or the list in short (all of it as a tooltip). */
export function channelRule(campaign: Pick<CampaignView, 'allowedChannels'>): {
  text: string
  all: string
} {
  const names = campaign.allowedChannels
  const first = names[0]
  if (!first) return { text: t.anyChannel, all: t.anyChannel }
  const text =
    names.length === 1
      ? t.onlyOne(first)
      : names.length < 10
        ? t.onlyCount(names.length)
        : t.onlyAndMore(first, names.length - 1)
  return { text, all: names.join(', ') }
}

/** A time within the week with its weekday ("Wed 6:00 PM"), further off the date ("Jan 7"). */
export function whenShort(iso: string, now: number): string {
  return Math.abs(minutesUntil(iso, now)) < 6 * 1440
    ? clockTime(Date.parse(iso), now)
    : shortDate(iso)
}

/** "28 m" and "3 h", then "1 d 4 h", and whole days from 48 hours. */
export function startsIn(minutes: number): string {
  if (minutes >= 2880) return t.days(Math.round(minutes / 1440))
  return minutes >= 1440 ? timeWatched(minutes) : hoursMinutes(minutes)
}
