// Every drop the user has claimed, for the Library's gallery: the claim history, plus drops the
// saved campaigns show as claimed that the history has no time for.
import type { CampaignView, CollectedDropView } from '@tdc/ipc-contract'
import type { ClaimRecord } from '@tdc/storage'

export function collectedDrops(input: {
  claims: readonly ClaimRecord[]
  /** Current campaigns and the saved copies of past ones. */
  campaigns: readonly CampaignView[]
  /** Campaign names by ID, for campaigns without a copy. */
  names: ReadonlyMap<string, string>
}): CollectedDropView[] {
  const { claims, campaigns, names } = input
  const listed = new Map(
    campaigns.flatMap((c) => c.drops.map((d) => [d.id, { drop: d, campaign: c }] as const))
  )
  const recorded = new Set(claims.map((c) => c.dropId))
  const fromClaims = claims.map((c): CollectedDropView => {
    const known = listed.get(c.dropId)
    const campaign = known?.campaign.name ?? names.get(c.campaignId)
    // Claims recorded before the app kept pictures: the campaign's copy may have it.
    const imageUrl = c.imageUrl ?? known?.drop.imageUrl
    return {
      id: c.dropId,
      name: c.dropName,
      rewards: c.rewards,
      game: c.gameName,
      ...(campaign ? { campaign } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      claimedAt: c.claimedAt.toISOString()
    }
  })
  const fromCampaigns = [...listed.values()]
    .filter(({ drop }) => drop.claimed && !recorded.has(drop.id))
    .map(({ drop, campaign }): CollectedDropView => ({
      id: drop.id,
      name: drop.name,
      rewards: drop.rewards,
      game: campaign.game,
      campaign: campaign.name,
      ...(drop.imageUrl ? { imageUrl: drop.imageUrl } : {}),
      ...(drop.claimedAt ? { claimedAt: drop.claimedAt } : {})
    }))
  return [...fromClaims, ...fromCampaigns]
}
