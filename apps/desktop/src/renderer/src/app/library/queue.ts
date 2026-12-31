// Where each campaign stands in the collecting queue, from the same model the Drops page uses.
import { useMemo } from 'react'
import type { SettingsView } from '@tdc/ipc-contract'
import { queueOf } from '../data'
import { laneOf, rowsOf, type LaneDrop, type Side } from '../drops/model'
import type { PlatformState } from '../sources'

export interface CampaignTimes {
  state: 'collecting' | 'paused' | 'queued'
  /** Minutes from now. */
  start: number
  finish: number
  warning: boolean
  /** Minutes from now until each drop is due, by drop id. */
  due: ReadonlyMap<string, number>
  /** The drop being worked on. */
  current: string | undefined
}

const dueOf = (drops: readonly LaneDrop[]): Map<string, number> =>
  new Map(drops.map((d) => [d.drop.id, d.due]))

export const timesKey = (platform: string, campaignId: string): string =>
  `${platform}:${campaignId}`

export function campaignTimes(sides: readonly Side[]): Map<string, CampaignTimes> {
  const times = new Map<string, CampaignTimes>()
  for (const row of rowsOf(sides)) {
    times.set(timesKey(row.platform, row.campaign.id), {
      state: row.paused ? 'paused' : 'queued',
      start: row.start,
      finish: row.entry.finishesInMinutes ?? row.start + row.entry.needMinutes,
      warning: row.entry.warning !== undefined,
      due: dueOf(row.drops),
      current: undefined
    })
  }
  for (const side of sides) {
    const lane = laneOf(side)
    if (!lane.campaign) continue
    const drops = [...lane.claimed, ...lane.ahead]
    times.set(timesKey(side.platform, lane.campaign.id), {
      state: side.paused ? 'paused' : 'collecting',
      start: 0,
      finish: Math.max(0, ...drops.map((d) => d.due)),
      warning: false,
      due: dueOf(drops),
      current: lane.current
    })
  }
  return times
}

export function useCampaignTimes(
  sources: readonly PlatformState[],
  settings: SettingsView
): ReadonlyMap<string, CampaignTimes> {
  const [twitch, kick] = sources
  const twitchPaused = queueOf(settings, 'twitch').paused
  const kickPaused = queueOf(settings, 'kick').paused
  return useMemo(
    () =>
      campaignTimes(
        [twitch, kick].flatMap((s): Side[] => {
          if (!s?.signedIn || !s.miner) return []
          const saved = s.platform === 'kick' ? kickPaused : twitchPaused
          return [{ platform: s.platform, miner: s.miner, paused: s.miner.userPaused ?? saved }]
        })
      ),
    [twitch, kick, twitchPaused, kickPaused]
  )
}
