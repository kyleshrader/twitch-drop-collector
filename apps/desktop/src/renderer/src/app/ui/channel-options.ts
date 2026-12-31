// What the channel list holds for a campaign: the channels that count, and those the user follows
// or the campaign allows that can't be used right now, each with why.
import type { CampaignView, ChannelView } from '@tdc/ipc-contract'
import { strings } from '../strings'

export interface ChannelOption {
  id: string
  name: string
  viewers: number | undefined
  /** Why it doesn't count; absent for one that does. */
  reason: string | undefined
}

function reasonOf(channel: ChannelView, game: string, allowed: boolean): string | undefined {
  const t = strings.channel
  switch (channel.unwatchable) {
    case 'offline':
      return t.offline
    case 'dropsOff':
      return t.dropsOff
    case 'otherGame':
      return channel.game ? t.playing(channel.game) : t.nothingToEarn
    case 'nothingToEarn':
      return t.nothingToEarn
  }
  if (!channel.online) return t.offline
  if (!allowed && channel.game !== game) {
    return channel.game ? t.playing(channel.game) : t.nothingToEarn
  }
  // Streaming the game, but not one of the campaign's channels.
  return allowed ? undefined : t.nothingToEarn
}

export function channelOptions(
  campaign: Pick<CampaignView, 'game' | 'allowedLogins'>,
  channels: readonly ChannelView[],
  watchingId: string | undefined
): { counts: ChannelOption[]; away: ChannelOption[] } {
  const logins = new Set((campaign.allowedLogins ?? []).map((l) => l.toLowerCase()))
  const counts: ChannelOption[] = []
  const away: ChannelOption[] = []
  for (const c of channels) {
    const named = logins.has(c.login.toLowerCase())
    // Another campaign's own channels have no place here.
    const relevant =
      c.id === watchingId || named || c.game === campaign.game || (!logins.size && !c.aclBased)
    if (!relevant) continue
    const allowed = logins.size > 0 ? named : !c.aclBased && c.game === campaign.game
    const reason = c.id === watchingId ? undefined : reasonOf(c, campaign.game, allowed)
    const option = { id: c.id, name: c.displayName ?? c.login, viewers: c.viewers, reason }
    ;(reason === undefined ? counts : away).push(option)
  }
  counts.sort((a, b) => (b.viewers ?? -1) - (a.viewers ?? -1))
  return { counts, away }
}
