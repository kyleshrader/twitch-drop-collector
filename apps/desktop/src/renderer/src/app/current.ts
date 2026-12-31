// What a platform is collecting now, as the bottom bar and Current show it.
import type { CampaignView, DropView, MinerView } from '@tdc/ipc-contract'
import { strings } from './strings'

export interface DropMinutes {
  /** Minutes watched of this drop alone. */
  watched: number
  /** Minutes this drop alone needs. */
  needed: number
  left: number
}

/**
 * A campaign's drops progress together and their minutes count up through it, so one drop's own
 * minutes start where the drop before it ends.
 */
export function dropMinutes(
  campaign: Pick<CampaignView, 'drops'>,
  drop: Pick<DropView, 'minutes' | 'requiredMinutes'>
): DropMinutes {
  const before = Math.max(
    0,
    ...campaign.drops.map((d) => d.requiredMinutes).filter((m) => m < drop.requiredMinutes)
  )
  const needed = drop.requiredMinutes - before
  const watched = Math.max(0, Math.min(needed, drop.minutes - before))
  return { watched, needed, left: needed - watched }
}

export interface Current {
  campaign: CampaignView | undefined
  /** The drop being worked on. */
  drop: DropView | undefined
  /** Watched now, or last watched while paused. */
  channel: { login: string; name: string; viewers: number | undefined } | undefined
}

const nextDrop = (campaign: CampaignView): DropView | undefined =>
  campaign.drops.filter((d) => !d.claimed).sort((a, b) => a.requiredMinutes - b.requiredMinutes)[0]

export function currentOf(miner: MinerView, paused: boolean): Current {
  const last = paused ? miner.lastWatched : undefined
  const campaignId = last?.campaignId ?? miner.active?.campaignId
  const campaign = miner.campaigns.find((c) => c.id === campaignId)
  const activeId = miner.active?.campaignId === campaignId ? miner.active?.drop?.id : undefined
  const drop =
    campaign &&
    (campaign.drops.find((d) => d.id === activeId) ??
      (activeId ? miner.active?.drop : undefined) ??
      nextDrop(campaign))
  const login = last?.login ?? miner.watching?.login
  const known = miner.channels.find((c) => c.login === login)
  const channel = last
    ? {
        login: last.login,
        name: last.displayName ?? last.login,
        viewers: undefined
      }
    : miner.watching && {
        login: miner.watching.login,
        name: miner.watching.displayName ?? miner.watching.login,
        viewers: miner.watching.viewers ?? known?.viewers
      }
  return { campaign, drop, channel }
}

/** The engine's own words, where there is nothing to show. */
export function quietMessage(miner: MinerView | undefined, paused: boolean, name: string): string {
  const t = strings.now
  if (miner?.message) return miner.message
  if (paused) return t.paused
  if (miner?.status === 'idle') return t.nothing(name)
  return miner?.status === 'loading' ? t.loading : ''
}
