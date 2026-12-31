import { gameKey, type CampaignView, type MinerView } from '@tdc/ipc-contract'

/** A campaign's box art, or what the app knows about its game. */
export const boxArtOf = (miner: MinerView, campaign: CampaignView): string | undefined =>
  campaign.boxArtUrl ??
  Object.entries(miner.games ?? {}).find(([name]) => gameKey(name) === gameKey(campaign.game))?.[1]
    .boxArtUrl
