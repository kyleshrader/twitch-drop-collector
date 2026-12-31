// "Move above X": the one tweak on top of the sort, saved as a move on that platform's queue. A
// custom order has no sort to tweak, so there the campaign is moved in the order itself.
import { placeBefore } from './drops/queue-ops'
import { queueOf, queuePatch, useSettingsPatch } from './data'
import { useMiner, useSettings } from '../live'
import type { Platform } from './platform'

export function useMoveAbove(): {
  move: (platform: Platform, campaignId: string, above: string) => void
  saving: boolean
} {
  const settings = useSettings()
  const twitch = useMiner('twitch')
  const kick = useMiner('kick')
  const { save, saving } = useSettingsPatch()
  return {
    saving,
    move: (platform, id, above) => {
      if (!settings) return
      const { sort, moves } = queueOf(settings, platform)
      const order = (platform === 'kick' ? kick : twitch)?.queue?.order
      if (sort !== 'custom') {
        save(queuePatch(platform, { moves: [...moves, { id, above }] }))
      } else if (order) {
        save(queuePatch(platform, { order: placeBefore(order, [id], above) }))
      }
    }
  }
}
