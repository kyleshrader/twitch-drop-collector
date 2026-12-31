// The drops to have clips for: everything claimed, and what's still to get in the campaigns the
// app lists now, on either platform.
import type { CampaignView, CollectedDropView } from '@tdc/ipc-contract'
import { gameKey } from '@tdc/kernel'

export interface ItemDrop {
  id: string
  game: string
  rewards: readonly string[]
  imageUrl?: string | undefined
  claimedAt?: string | undefined
  startsAt?: string | undefined
}

export interface ItemDropsFrom {
  collected: readonly CollectedDropView[]
  campaigns: readonly CampaignView[]
  /** Games the user excluded on this platform. */
  excluded: readonly string[]
}

export function itemDrops(platforms: readonly ItemDropsFrom[]): ItemDrop[] {
  // Claimed first: a claim says more about a drop than its campaign does.
  const drops = new Map<string, ItemDrop>()
  for (const { collected } of platforms) {
    for (const drop of collected) drops.set(drop.id, drop)
  }
  for (const { campaigns, excluded } of platforms) {
    const skip = new Set(excluded.map(gameKey))
    for (const campaign of campaigns) {
      if (campaign.state === 'expired' || skip.has(gameKey(campaign.game))) continue
      for (const drop of campaign.drops) {
        if (drops.has(drop.id)) continue
        const { id, rewards, imageUrl, claimedAt, startsAt } = drop
        drops.set(id, { id, game: campaign.game, rewards, imageUrl, claimedAt, startsAt })
      }
    }
  }
  return [...drops.values()]
}
