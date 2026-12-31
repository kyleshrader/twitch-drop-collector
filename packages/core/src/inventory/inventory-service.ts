// The user's campaigns: fetched from Twitch, kept up to date with progress, and claimed.
import { gql, GQL_BATCH_SIZE, GqlError, type GqlClient } from '@tdc/api'
import { createEmitter, type Clock, type Logger } from '@tdc/kernel'
import type { ClaimHistory } from '@tdc/storage'
import {
  applyDropMinutes,
  bumpEstimatedMinutes,
  canClaimDrop,
  isUpcoming,
  markClaimed,
  setClaimId,
  stillOwed,
  type EarnContext
} from '../domain/rules'
import type { Campaign, Channel, ClaimFailure, Drop, StalledStore } from '../domain/types'
import { buildCampaigns } from './mapping'

/** Twitch's answers to a claim that mean "it's yours". */
const CLAIM_OK = new Set(['ELIGIBLE_FOR_ALL', 'DROP_INSTANCE_ALREADY_CLAIMED'])
const ALREADY_CLAIMED = 'DROP_INSTANCE_ALREADY_CLAIMED'

export interface InventoryService {
  campaigns(): readonly Campaign[]
  find(dropId: string): { campaign: Campaign; drop: Drop } | undefined
  /**
   * Fetches inventory, the campaign list and details, and rebuilds the campaigns. `onProgress`
   * is told how many of the current campaigns are in.
   */
  refresh(
    signal?: AbortSignal,
    onProgress?: (loaded: number, total: number) => void
  ): Promise<readonly Campaign[]>
  /**
   * Asks Twitch (one request) whether the account is now connected for this game. True marks the
   * game's campaigns linked; refresh then to get the claim IDs.
   */
  checkLink(game: string, signal?: AbortSignal): Promise<boolean>
  /** Tries a finished drop's claim again, as the user asked. */
  retryClaim(dropId: string, signal?: AbortSignal): Promise<{ claimed: boolean; reason?: string }>
  /** A drop whose claim keeps failing isn't watched for any more; it can still be claimed. */
  stopWaitingForClaim(dropId: string): void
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

const withoutFailure =
  (dropId: string) =>
  (d: Drop): Drop => {
    if (d.id !== dropId || !d.claimFailed) return d
    const { claimFailed, ...rest } = d
    void claimFailed
    return rest
  }

export function createInventoryService(deps: {
  gql: GqlClient
  /** The signed-in user's ID; campaign details are keyed by it. */
  userId: () => string
  claims: Pick<ClaimHistory, 'record'>
  clock: Clock
  logger: Logger
  stalled?: StalledStore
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
  const stalled = new Set<string>(deps.stalled?.load())
  const failures = new Map<string, ClaimFailure>()
  let builtFor = ''
  const forgetStalled = (id: string): void => {
    if (stalled.delete(id)) deps.stalled?.save([...stalled])
  }
  const withLinkOverrides = (list: readonly Campaign[]): Campaign[] =>
    list.map((raw) => {
      const c = linkRequired.has(raw.id) ? { ...raw, linked: false } : raw
      if (c.linked) forgetStalled(c.id)
      const drops = c.drops.map((d) => {
        const failed = failures.get(d.id)
        if (d.claimed) failures.delete(d.id)
        if (failed && !d.claimed) return { ...d, claimFailed: failed }
        if (!d.claimFailed) return d
        const { claimFailed, ...rest } = d
        void claimFailed
        return rest
      })
      const { stalled: _, ...own } = c
      void _
      return { ...own, drops, ...(stalled.has(c.id) ? { stalled: true } : {}) }
    })

  /**
   * Campaigns Twitch stopped listing that still have a finished drop to claim: kept until a day
   * after their end. One link covers a game's campaigns, so a linked sibling links them.
   */
  const retained = (built: readonly Campaign[]): Campaign[] => {
    const now = clock.now()
    const listed = new Set(built.map((c) => c.id))
    return campaigns
      .filter((c) => !listed.has(c.id) && stillOwed(c, now))
      .map((c) => ({
        ...c,
        status: 'EXPIRED' as const,
        linked: c.linked || built.some((b) => b.game.id === c.game.id && b.linked)
      }))
  }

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

  const failed = (dropId: string, reason: string): void => {
    const final = failures.get(dropId)?.final
    failures.set(dropId, { at: clock.now(), reason, ...(final ? { final } : {}) })
    publish(withLinkOverrides(campaigns))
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
        failed(dropId, 'Twitch refused the claim')
        return false
      }
      if (!status || !CLAIM_OK.has(status)) {
        logger.warn('Twitch did not confirm a claim', { dropId, status })
        failed(dropId, 'Twitch didn’t confirm the claim')
        return false
      }
    } catch (error) {
      if (signal?.aborted) throw error
      failed(dropId, 'The claim request didn’t get through')
      if (!(error instanceof GqlError)) throw error
      logger.warn('Claim failed', { dropId, error: error.message })
      return false
    }
    answered.add(claimId)
    failures.delete(dropId)
    replace(markClaimed({ ...campaign, drops: campaign.drops.map(withoutFailure(dropId)) }, dropId))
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

    async refresh(signal, onProgress) {
      const inventory = (await client.request(gql.Inventory, undefined, signal)).currentUser
        .inventory
      const list = (await client.request(gql.Campaigns, undefined, signal)).currentUser
        .dropCampaigns
      if (list === null || list === undefined) {
        // Only Android app sessions get the campaign list (docs/decisions.md).
        logger.warn('Twitch returned no campaign list; only in-progress campaigns are known')
      }
      const current = (list ?? []).filter((c) => c.status === 'ACTIVE' || c.status === 'UPCOMING')
      const wanted = current.map((c) => ({ campaignId: c.id, userId: userId() }))
      // In the client's own batch size, so the requests are the same and can be counted.
      const chunks: (typeof wanted)[] = []
      for (let i = 0; i < wanted.length; i += GQL_BATCH_SIZE) {
        chunks.push(wanted.slice(i, i + GQL_BATCH_SIZE))
      }
      let loaded = 0
      onProgress?.(loaded, wanted.length)
      const details = (
        await Promise.all(
          chunks.map(async (chunk) => {
            const answers = await client.batch(gql.CampaignDetailsQuery, chunk, signal)
            loaded += chunk.length
            onProgress?.(loaded, wanted.length)
            return answers
          })
        )
      ).flat()
      const { campaigns: built, problems } = buildCampaigns({
        inProgress: inventory.dropCampaignsInProgress ?? [],
        claimedRewards: inventory.gameEventDrops ?? [],
        campaignList: current,
        details: details
          .map((d) => d.user?.dropCampaign)
          .filter((c): c is NonNullable<typeof c> => c !== null && c !== undefined)
      })
      for (const problem of problems) logger.warn('Skipped a campaign', { problem })
      // Another account's campaigns aren't carried over.
      const kept = userId() === builtFor ? retained(built) : []
      builtFor = userId()
      const next = withLinkOverrides([...built, ...kept])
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
      deps.stalled?.save([...stalled])
      publish(withLinkOverrides(campaigns))
    },

    async checkLink(game, signal) {
      const list = (await client.request(gql.Campaigns, undefined, signal)).currentUser
        .dropCampaigns
      const connected = new Set(
        (list ?? []).flatMap((entry) =>
          (entry as { self?: { isAccountConnected?: unknown } }).self?.isAccountConnected === true
            ? [entry.id]
            : []
        )
      )
      const own = campaigns.filter((c) => c.game.name === game)
      if (!own.some((c) => connected.has(c.id))) return false
      for (const c of own) linkRequired.delete(c.id)
      publish(
        withLinkOverrides(campaigns.map((c) => (c.game.name === game ? { ...c, linked: true } : c)))
      )
      return true
    },

    async retryClaim(dropId, signal) {
      const found = find(dropId)
      if (!found) return { claimed: false, reason: 'That drop isn’t there any more' }
      if (found.drop.claimed) return { claimed: true }
      if (found.drop.claimId) answered.delete(found.drop.claimId)
      if (!canClaimDrop(found.drop, found.campaign, clock.now())) {
        return {
          claimed: false,
          reason: found.campaign.linked
            ? 'It can’t be claimed any more'
            : 'Link your game account first'
        }
      }
      await claim(dropId, signal).catch((error: unknown) =>
        logger.warn('Claim failed', { dropId, error: String(error) })
      )
      const after = find(dropId)?.drop
      if (after?.claimed) return { claimed: true }
      const reason = failures.get(dropId)?.reason
      return { claimed: false, ...(reason ? { reason } : {}) }
    },

    stopWaitingForClaim(dropId) {
      const failure = failures.get(dropId)
      if (!failure) return
      failures.set(dropId, { ...failure, final: true })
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
