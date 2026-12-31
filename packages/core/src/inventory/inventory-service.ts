// The user's campaigns: fetched from Twitch, kept up to date with progress, and claimed.
import { gql, GqlError, type GqlClient } from '@tdc/api'
import { createEmitter, type Clock, type Logger } from '@tdc/kernel'
import type { ClaimHistory } from '@tdc/storage'
import {
  applyDropMinutes,
  bumpEstimatedMinutes,
  canClaimDrop,
  isUpcoming,
  markClaimed,
  setClaimId,
  type EarnContext
} from '../domain/rules'
import type { Campaign, Channel, Drop } from '../domain/types'
import { buildCampaigns } from './mapping'

/** Twitch's answers to a claim that mean "it's yours". */
const CLAIM_OK = new Set(['ELIGIBLE_FOR_ALL', 'DROP_INSTANCE_ALREADY_CLAIMED'])
const ALREADY_CLAIMED = 'DROP_INSTANCE_ALREADY_CLAIMED'

export interface InventoryService {
  campaigns(): readonly Campaign[]
  find(dropId: string): { campaign: Campaign; drop: Drop } | undefined
  /** Fetches inventory, the campaign list and details, and rebuilds the campaigns. */
  refresh(signal?: AbortSignal): Promise<readonly Campaign[]>
  /** Twitch reported progress for a drop. Returns the updated campaign. */
  updateDropMinutes(dropId: string, minutes: number): Campaign | undefined
  /** One estimated minute on the active campaign while Twitch isn't reporting progress. */
  bumpEstimatedMinutes(
    campaignId: string,
    ctx: EarnContext,
    channel: Channel
  ): { reachedCap: boolean }
  setClaimId(dropId: string, claimId: string): void
  /** Watching this unlinked campaign brings nothing: leave it until it's linked. */
  markStalled(campaignId: string): void
  /**
   * Claims one drop. True only for a new claim; a drop Twitch says was already claimed is marked
   * claimed but returns false. Each drop is asked for once per run: if Twitch confirmed it but
   * still lists it unclaimed, asking again won't help.
   */
  claim(dropId: string, signal?: AbortSignal): Promise<boolean>
  /** Claims every claimable drop in active and expired campaigns. Returns the drops newly claimed. */
  claimAll(signal?: AbortSignal): Promise<Drop[]>
  onChange(listener: (campaigns: readonly Campaign[]) => void): () => void
}

export function createInventoryService(deps: {
  gql: GqlClient
  /** The signed-in user's ID; campaign details are keyed by it. */
  userId: () => string
  claims: Pick<ClaimHistory, 'record'>
  clock: Clock
  logger: Logger
}): InventoryService {
  const { gql: client, userId, claims, clock, logger } = deps
  const events = createEmitter<{ change: readonly Campaign[] }>({
    onListenerError: (error) => logger.error('Inventory listener failed', { error })
  })
  let campaigns: readonly Campaign[] = []
  /** Claim IDs Twitch has already answered with a success this run. */
  const answered = new Set<string>()
  /**
   * Campaigns whose claim Twitch refused for want of a linked account, although its campaign data
   * calls the account connected. They count as not linked for the rest of the run.
   */
  const linkRequired = new Set<string>()
  /** Unlinked campaigns that watching didn't progress; forgotten once linked. */
  const stalled = new Set<string>()
  const withLinkOverrides = (list: readonly Campaign[]): Campaign[] =>
    list.map((raw) => {
      const c = linkRequired.has(raw.id) ? { ...raw, linked: false } : raw
      if (c.linked) stalled.delete(c.id)
      return stalled.has(c.id) ? { ...c, stalled: true } : c
    })

  const publish = (next: readonly Campaign[]): void => {
    campaigns = next
    events.emit('change', next)
  }
  const replace = (updated: Campaign): void =>
    publish(campaigns.map((c) => (c.id === updated.id ? updated : c)))

  const find = (dropId: string): { campaign: Campaign; drop: Drop } | undefined => {
    for (const campaign of campaigns) {
      const drop = campaign.drops.find((d) => d.id === dropId)
      if (drop) return { campaign, drop }
    }
    return undefined
  }

  const claim = async (dropId: string, signal?: AbortSignal): Promise<boolean> => {
    // Stopped (paused, or signed out) since this was asked for.
    if (signal?.aborted) return false
    const found = find(dropId)
    if (!found) return false
    const { campaign, drop } = found
    if (drop.claimed) return false
    const claimId = drop.claimId
    if (!claimId || !canClaimDrop(drop, campaign, clock.now())) return false
    if (answered.has(claimId)) {
      logger.debug('Twitch already answered this claim; not asking again', { dropId })
      return false
    }
    let status: string | undefined
    try {
      const result = await client.request(gql.ClaimDrop, { dropInstanceId: claimId }, signal)
      const answer = result.claimDropRewards
      status = answer?.status
      // A refused claim can still say ELIGIBLE_FOR_ALL; the error and link flag tell the truth.
      if (
        answer?.error?.code === 'ACCOUNT_LINK_REQUIRED' ||
        answer?.isUserAccountConnected === false
      ) {
        answered.add(claimId)
        linkRequired.add(campaign.id)
        replace({ ...campaign, linked: false })
        logger.info('Claim needs a linked game account', {
          game: campaign.game.name,
          drop: drop.name
        })
        return false
      }
      if (answer?.error) {
        answered.add(claimId)
        logger.warn('Twitch refused a claim', { dropId, status, error: answer.error.code })
        return false
      }
      if (!status || !CLAIM_OK.has(status)) {
        logger.warn('Twitch did not confirm a claim', { dropId, status })
        return false
      }
    } catch (error) {
      if (!(error instanceof GqlError)) throw error
      logger.warn('Claim failed', { dropId, error: error.message })
      return false
    }
    answered.add(claimId)
    replace(markClaimed(campaign, dropId))
    if (status === ALREADY_CLAIMED) {
      logger.info('Drop was already claimed', { game: campaign.game.name, drop: drop.name })
      return false
    }
    claims.record({
      dropId,
      campaignId: campaign.id,
      gameName: campaign.game.name,
      dropName: drop.name,
      rewards: drop.benefits.map((b) => b.name),
      claimedAt: clock.now(),
      ...(drop.benefits[0]?.imageUrl ? { imageUrl: drop.benefits[0].imageUrl } : {})
    })
    logger.info('Claimed a drop', { game: campaign.game.name, drop: drop.name, status })
    return true
  }

  return {
    campaigns: () => campaigns,
    find,

    async refresh(signal) {
      const inventory = (await client.request(gql.Inventory, undefined, signal)).currentUser
        .inventory
      const list = (await client.request(gql.Campaigns, undefined, signal)).currentUser
        .dropCampaigns
      if (list === null || list === undefined) {
        // Only Android app sessions get the campaign list (docs/decisions.md).
        logger.warn('Twitch returned no campaign list; only in-progress campaigns are known')
      }
      const current = (list ?? []).filter((c) => c.status === 'ACTIVE' || c.status === 'UPCOMING')
      const details = await client.batch(
        gql.CampaignDetailsQuery,
        current.map((c) => ({ campaignId: c.id, userId: userId() })),
        signal
      )
      const { campaigns: built, problems } = buildCampaigns({
        inProgress: inventory.dropCampaignsInProgress ?? [],
        claimedRewards: inventory.gameEventDrops ?? [],
        campaignList: current,
        details: details
          .map((d) => d.user?.dropCampaign)
          .filter((c): c is NonNullable<typeof c> => c !== null && c !== undefined)
      })
      for (const problem of problems) logger.warn('Skipped a campaign', { problem })
      const next = withLinkOverrides(built)
      publish(next)
      return next
    },

    updateDropMinutes(dropId, minutes) {
      const found = find(dropId)
      if (!found) return undefined
      const updated = applyDropMinutes(found.campaign, dropId, minutes)
      replace(updated)
      return updated
    },

    bumpEstimatedMinutes(campaignId, ctx, channel) {
      const campaign = campaigns.find((c) => c.id === campaignId)
      if (!campaign) return { reachedCap: false }
      const result = bumpEstimatedMinutes(campaign, ctx, channel)
      replace(result.campaign)
      return { reachedCap: result.reachedCap }
    },

    setClaimId(dropId, claimId) {
      const found = find(dropId)
      if (found) replace(setClaimId(found.campaign, dropId, claimId))
    },

    markStalled(campaignId) {
      stalled.add(campaignId)
      publish(withLinkOverrides(campaigns))
    },

    claim,

    async claimAll(signal) {
      const claimed: Drop[] = []
      const now = clock.now()
      const candidates = campaigns
        .filter((c) => !isUpcoming(c, now))
        .flatMap((c) => c.drops.filter((d) => canClaimDrop(d, c, now)))
      for (const drop of candidates) {
        if (await claim(drop.id, signal)) claimed.push(drop)
      }
      return claimed
    },

    onChange: (listener) => events.on('change', listener)
  }
}
