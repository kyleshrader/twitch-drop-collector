// What the "Change" menu lists for a campaign: the channels that count, then the others streaming
// the same game, grayed out.
import type { CampaignView, ChannelView } from '@tdc/ipc-contract'

export interface ChannelOption {
  id: string
  name: string
  viewers: number | undefined
  counts: boolean
}

export function channelOptions(
  campaign: Pick<CampaignView, 'game' | 'allowedLogins'>,
  channels: readonly ChannelView[],
  watchingId: string | undefined
): ChannelOption[] {
  const allowed = new Set((campaign.allowedLogins ?? []).map((l) => l.toLowerCase()))
  const listed = (c: ChannelView): boolean =>
    allowed.size > 0 ? allowed.has(c.login.toLowerCase()) : !c.aclBased && c.game === campaign.game
  return channels
    .filter((c) => listed(c) || c.game === campaign.game || c.id === watchingId)
    .map((c) => ({
      id: c.id,
      name: c.displayName ?? c.login,
      viewers: c.viewers,
      counts: c.id === watchingId || (listed(c) && c.unwatchable === undefined)
    }))
    .sort((a, b) => Number(b.counts) - Number(a.counts) || (b.viewers ?? -1) - (a.viewers ?? -1))
}
