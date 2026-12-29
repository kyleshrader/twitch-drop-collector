// Kick's campaigns and the account's progress, as the app's own campaigns, so the queue, the
// rules and the pages work the same for both platforms.
import { kickImageUrl, type KickCampaign, type KickLiveChannel, type KickProgress } from '@tdc/api'
import type { BenefitType, Campaign, CampaignStatus, Channel, Drop } from '../domain/types'

const REWARD_TYPES: Readonly<Record<string, BenefitType>> = { badge: 'BADGE', emote: 'EMOTE' }

const statusOf = (raw: KickCampaign, now: Date): CampaignStatus => {
  if (raw.status === 'expired' || new Date(raw.ends_at) <= now) return 'EXPIRED'
  return new Date(raw.starts_at) > now ? 'UPCOMING' : 'ACTIVE'
}

/** Kick reuses a reward in several campaigns, so a drop is a reward in one campaign. */
export const kickDropId = (campaignId: string, rewardId: string): string =>
  `${campaignId}:${rewardId}`

export function toKickCampaign(
  raw: KickCampaign,
  progress: KickProgress | undefined,
  now: Date
): Campaign {
  const startsAt = new Date(raw.starts_at)
  const endsAt = new Date(raw.ends_at)
  const units = progress?.progress_units ?? 0
  const imageUrl = kickImageUrl(raw.organization?.logo_url)
  const boxArtUrl = kickImageUrl(raw.category.image_url)
  return {
    id: raw.id,
    name: raw.name,
    game: {
      id: raw.category.id,
      name: raw.category.name,
      ...(raw.category.slug ? { slug: raw.category.slug } : {}),
      ...(boxArtUrl ? { boxArtUrl } : {})
    },
    status: statusOf(raw, now),
    startsAt,
    endsAt,
    // Kick says whether the game account is linked only once there is progress. Until then the
    // campaign counts as linked, so it can be started.
    linked: progress?.user_app_connected ?? true,
    ...(typeof progress?.user_app_connected === 'boolean' ? {} : { linkUnknown: true }),
    ...(raw.connect_url ? { linkUrl: raw.connect_url } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    allowedChannels: (raw.channels ?? []).map((c) => ({
      id: c.id,
      login: c.slug,
      ...(c.user?.username ? { displayName: c.user.username } : {})
    })),
    drops: raw.rewards.map((r): Drop => {
      const own = progress?.rewards?.find((p) => p.id === r.id)
      const claimed = own?.claimed ?? false
      const fraction = own?.progress ?? 0
      const minutes = claimed
        ? r.required_units
        : Math.min(r.required_units, Math.max(units, fraction * r.required_units))
      const finished = !claimed && fraction >= 1
      return {
        id: kickDropId(raw.id, r.id),
        name: r.name,
        startsAt,
        endsAt,
        requiredMinutes: r.required_units,
        realMinutes: minutes,
        extraMinutes: 0,
        ...(finished ? { claimId: own?.claim_id ?? r.id } : {}),
        claimed,
        preconditionIds: [],
        benefits: [
          {
            id: r.id,
            name: r.name,
            type: REWARD_TYPES[r.in_app_reward_type ?? ''] ?? 'DIRECT_ENTITLEMENT',
            imageUrl: kickImageUrl(r.image_url) ?? ''
          }
        ]
      }
    })
  }
}

/** Whether the account has watched or claimed anything in a campaign. */
export const hasProgress = (p: KickProgress | undefined): boolean =>
  p !== undefined &&
  ((p.progress_units ?? 0) > 0 ||
    (p.rewards ?? []).some((r) => r.claimed === true || (r.progress ?? 0) > 0))

/** Campaigns without the drops already watched to the end: only a claim is left to do there. */
export const stillToWatch = (campaigns: readonly Campaign[]): Campaign[] =>
  campaigns.map((c) => ({ ...c, drops: c.drops.filter((d) => d.claimId === undefined) }))

export function toKickChannel(live: KickLiveChannel, aclBased: boolean): Channel {
  return {
    id: live.id,
    login: live.slug,
    displayName: live.name,
    aclBased,
    stream: {
      id: live.id,
      ...(live.category ? { game: live.category } : {}),
      viewers: live.viewers,
      title: live.title,
      dropsEnabled: true
    }
  }
}
