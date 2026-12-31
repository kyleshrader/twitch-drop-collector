// Linking a game account: what's known, sending the user to the game's site and then looking for
// the link, "Never link this game", and the finished drops that wait for one.
import { gameKey, type CampaignView, type LinkCheckView, type MinerView } from '@tdc/ipc-contract'
import { invoke } from '../ipc'
import { useMiner } from '../live'
import { useLists, useOpenExternal } from './data'
import type { Lists } from './lists'
import { PLATFORM_INFO, type Platform } from './platform'
import type { PlatformState } from './sources'
import { strings } from './strings'
import { messages } from './ui/message-store'

export interface Link {
  state: 'linked' | 'not-linked' | 'unknown' | 'never'
  /** The game's page for linking, when the site gives one. */
  url?: string
  /** With 'unknown': there are campaigns, but the site hasn't said. */
  unsure?: boolean
  /** The look for a link after "Link account". */
  check?: LinkCheckView
}

export const isNeverLinked = (lists: Lists, game: string, platform: Platform): boolean =>
  (lists.neverLink ?? []).some((n) => n.platform === platform && gameKey(n.game) === gameKey(game))

export function linkOf(
  sources: readonly PlatformState[],
  lists: Lists,
  game: string,
  platform: Platform
): Link {
  const miner = sources.find((s) => s.platform === platform)?.miner
  const key = gameKey(game)
  const own = (miner?.campaigns ?? []).filter((c) => gameKey(c.game) === key)
  const current = own.filter((c) => c.state !== 'expired')
  const campaigns = current.length > 0 ? current : own
  const check = miner?.linkChecks?.find((c) => gameKey(c.game) === key)
  const unlinked = campaigns.find((c) => !c.linked)
  const url = unlinked?.linkUrl ?? campaigns.find((c) => c.linkUrl)?.linkUrl
  const known = { ...(url ? { url } : {}), ...(check ? { check } : {}) }
  if (isNeverLinked(lists, game, platform)) return { state: 'never', ...known }
  if (unlinked) return { state: 'not-linked', ...known }
  // No campaign says either way.
  if (campaigns.length === 0) return { state: 'unknown', ...known }
  if (campaigns.some((c) => c.linkUnknown)) return { state: 'unknown', unsure: true, ...known }
  return { state: 'linked', ...known }
}

/** Opens the game's site, then has main look for the link. */
export function useLinkAccount(): (game: string, platform: Platform, url?: string) => void {
  const open = useOpenExternal()
  const twitch = useMiner('twitch')
  const kick = useMiner('kick')
  return (game, platform, url) => {
    const miner = platform === 'kick' ? kick : twitch
    const own = (miner?.campaigns ?? []).filter((c) => gameKey(c.game) === gameKey(game))
    const found =
      url ??
      own.find((c) => !c.linked && c.linkUrl)?.linkUrl ??
      own.find((c) => c.linkUrl)?.linkUrl ??
      PLATFORM_INFO[platform].campaignsUrl
    open(found)
    void invoke(platform === 'kick' ? 'kick:checkLink' : 'miner:checkLink', { game })
  }
}

export function neverLink(lists: Lists, game: string, platform: Platform, never: boolean): Lists {
  if (isNeverLinked(lists, game, platform) === never) return lists
  const rest = (lists.neverLink ?? []).filter(
    (n) => n.platform !== platform || gameKey(n.game) !== gameKey(game)
  )
  return { ...lists, neverLink: never ? [...rest, { game, platform }] : rest }
}

export function useNeverLink(): {
  never: (game: string, platform: Platform) => void
  askAgain: (game: string, platform: Platform) => void
} {
  const { lists, setLists } = useLists()
  return {
    never: (game, platform) => {
      setLists(neverLink(lists, game, platform, true))
      messages.undo(strings.link.never(game, PLATFORM_INFO[platform].name), () =>
        // Only this choice is taken back, not what was changed meanwhile.
        setLists((now) => neverLink(now, game, platform, false))
      )
    },
    askAgain: (game, platform) => setLists(neverLink(lists, game, platform, false))
  }
}

const DAY_MS = 24 * 60 * 60_000

export interface Owed {
  campaign: CampaignView
  /** Finished, and only claimable once the account is linked. */
  drops: CampaignView['drops']
  /** The last moment to link and claim. */
  claimUntil: string
}

/** Finished drops waiting for a link, the most urgent first. */
export function owed(miner: MinerView | undefined, now = Date.now()): Owed[] {
  return (miner?.campaigns ?? [])
    .flatMap((campaign) => {
      const drops = campaign.drops.filter((d) => d.awaitsConnection && !d.claimed)
      const claimUntil =
        campaign.claimUntil ?? new Date(Date.parse(campaign.endsAt) + DAY_MS).toISOString()
      if (campaign.linked || drops.length === 0 || Date.parse(claimUntil) <= now) return []
      return [{ campaign, drops, claimUntil }]
    })
    .sort((a, b) => Date.parse(a.claimUntil) - Date.parse(b.claimUntil))
}
