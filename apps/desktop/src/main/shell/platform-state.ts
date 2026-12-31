// What each platform is doing, in the terms the tray and the quit question share. Pure.
import type { AuthStateView, CampaignView, MinerView } from '@tdc/ipc-contract'

export type PlatformKey = 'twitch' | 'kick'
export const PLATFORM_NAMES: Record<PlatformKey, string> = { twitch: 'Twitch', kick: 'Kick' }

export interface PlatformInput {
  auth: AuthStateView
  miner: MinerView
}

export type PlatformStatus =
  | { kind: 'out' }
  | { kind: 'checking' }
  | { kind: 'loading' }
  | { kind: 'paused' }
  | { kind: 'offline' }
  | { kind: 'expired' }
  | { kind: 'problem' }
  | { kind: 'nolive' }
  | { kind: 'empty' }
  | { kind: 'collecting'; game: string; minutesLeft: number | undefined }

/**
 * Minutes left of the drop being worked on. A campaign's minutes count up through its drops, so
 * what's left of this one is what it needs less what's watched, never more than its own length.
 */
export function dropMinutesLeft(
  campaign: Pick<CampaignView, 'drops'> | undefined,
  drop: { minutes: number; requiredMinutes: number }
): number {
  const before = Math.max(
    0,
    ...(campaign?.drops ?? []).map((d) => d.requiredMinutes).filter((m) => m < drop.requiredMinutes)
  )
  return Math.max(0, drop.requiredMinutes - Math.max(before, drop.minutes))
}

/** Something in the queue could still be watched: then "nothing to watch", not "to collect". */
function hasSomethingToCollect(miner: MinerView): boolean {
  const active = new Set(miner.campaigns.filter((c) => c.state === 'active').map((c) => c.id))
  return (miner.queue?.pieces ?? []).some((piece) =>
    piece.entries.some((entry) => entry.mined && active.has(entry.campaignId))
  )
}

export function platformStatus({ auth, miner }: PlatformInput): PlatformStatus {
  if (auth.status === 'restoring') return { kind: 'checking' }
  if (auth.status !== 'signedIn') {
    return auth.status === 'signedOut' && auth.reason === 'expired'
      ? { kind: 'expired' }
      : { kind: 'out' }
  }
  if (miner.userPaused) return { kind: 'paused' }
  if (miner.status === 'paused') return { kind: 'offline' }
  if (miner.problem || miner.status === 'error') return { kind: 'problem' }
  if (miner.status === 'loading') return { kind: 'loading' }
  if (miner.status === 'watching' && miner.active) {
    const { drop, campaignId, game } = miner.active
    const campaign = miner.campaigns.find((c) => c.id === campaignId)
    return {
      kind: 'collecting',
      game,
      minutesLeft: drop ? dropMinutesLeft(campaign, drop) : undefined
    }
  }
  return { kind: hasSomethingToCollect(miner) ? 'nolive' : 'empty' }
}

/** The games being collected right now, each once. */
export function collectingGames(platforms: readonly PlatformInput[]): string[] {
  const games = platforms
    .map((p) => platformStatus(p))
    .flatMap((s) => (s.kind === 'collecting' ? [s.game] : []))
  return [...new Set(games)]
}
