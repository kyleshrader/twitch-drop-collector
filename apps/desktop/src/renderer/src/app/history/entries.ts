// How each history entry reads in the list: its title, the line under it, its mark and picture.
import type { IconName } from '../ui/Icon'
import type { Platform } from '../platform'
import { isAppWide } from './model'
import type { HistoryRow } from './merge'
import { strings } from './strings'

const t = strings.entry

export type Tone = 'good' | 'accent' | 'error' | 'muted'

export interface Shown {
  row: HistoryRow
  key: string
  title: string
  sub: string
  /** The platform marked beside the line; none for the app's own events. */
  platform: Platform | undefined
  icon: IconName
  tone: Tone
  /** A claim's drop picture, in place of the icon. */
  picture: string | undefined
}

type Look = [title: string, sub: string, icon: IconName, tone: Tone]

/** `dropCount`: how many drops a campaign has, when the app still knows. */
function lookOf(e: HistoryRow, dropCount: (campaign: string) => number | undefined): Look {
  switch (e.kind) {
    case 'claim':
      return [
        e.rewards.join(', ') || e.drop,
        e.campaign ? `${e.game}, ${e.campaign}` : e.game,
        'gift',
        'good'
      ]
    case 'watch':
      return [t.started(e.game), t.watchSub(e.campaign, e.channelName), 'play', 'accent']
    case 'ended':
      if (e.outcome === 'completed') {
        return [t.completed(e.campaign), t.dropsOf(e.game, e.claimed, e.total), 'check', 'good']
      }
      if (e.outcome === 'notEarnable') {
        return [t.ended(e.campaign), t.endedWith(e.game, e.claimed, e.total), 'note', 'muted']
      }
      return [t.missed(e.campaign), t.endedWith(e.game, e.claimed, e.total), 'warn', 'error']
    case 'new':
    case 'newGame': {
      const [first] = e.campaigns
      const count = e.campaigns.length === 1 && first ? dropCount(first.id) : undefined
      const title =
        e.kind === 'newGame'
          ? t.newGame(e.game)
          : e.campaigns.length > 1
            ? t.newCampaigns(e.game)
            : t.newCampaign(e.game)
      const names = e.campaigns.map((c) => c.name).join(', ')
      return [title, count && first ? t.drops(first.name, count) : names, 'spark', 'accent']
    }
    case 'started':
      return [t.campaignStarted(e.campaign), e.game, 'spark', 'accent']
    case 'list': {
      const moved = { excluded: t.excluded, notSet: t.notSet, priority: t.ranked }[e.list]
      return [moved(e.game), t.groups, 'note', 'muted']
    }
    case 'linked':
      return [t.linked(e.game), t.linkedSub, 'note', 'muted']
    case 'app': {
      const title =
        e.event === 'updated'
          ? t.updated(e.version ?? '')
          : e.event === 'paused'
            ? t.paused
            : t.resumed
      return [title, t.app, 'note', 'muted']
    }
  }
}

export function show(row: HistoryRow, dropCount: (campaign: string) => number | undefined): Shown {
  const [title, sub, icon, tone] = lookOf(row, dropCount)
  return {
    row,
    key: `${row.platforms.join()}:${row.id}`,
    title,
    sub,
    platform: isAppWide(row) ? undefined : row.platforms[0],
    icon,
    tone,
    picture: row.kind === 'claim' ? row.imageUrl : undefined
  }
}

/** What the search looks through: what the entry shows, and its game. */
export const searchText = (e: Shown): string =>
  [e.title, e.sub, 'game' in e.row ? e.row.game : ''].join('\n')
