import type { SettingsView } from '@tdc/ipc-contract'
import { customOrderPatch, queueOf, queuePatch, useSettingsPatch } from '../data'
import type { Platform } from '../platform'
import {
  movePiece,
  splitMove,
  toTop,
  type Direction,
  type PieceIds
} from '../../app/drops/queue-ops'
import type { ShelfCampaign, Source } from './shelves'

/** Collecting a campaign first, and moving it in its platform's queue. */
export function useQueueMoves(
  settings: SettingsView,
  sources: readonly Source[]
): {
  collect(platform: Platform, campaignId: string): void
  /** Undefined when it can't move that way. */
  move(item: ShelfCampaign, direction: Direction): (() => void) | undefined
} {
  const { save } = useSettingsPatch()
  const queue = (platform: Platform) => sources.find((s) => s.platform === platform)?.miner.queue
  return {
    collect(platform, campaignId) {
      const order = queue(platform)?.order ?? []
      save(
        queuePatch(
          platform,
          queueOf(settings, platform).sort === 'custom'
            ? { order: toTop(order, campaignId), focus: '' }
            : { focus: campaignId }
        )
      )
    },
    move({ platform, campaign, piece }, direction) {
      const view = queue(platform)
      if (!view || !piece) return undefined
      const pieces = view.pieces.map((p): PieceIds => ({
        key: p.key,
        ids: p.entries.map((e) => e.campaignId)
      }))
      const at = piece.entries.findIndex((e) => e.campaignId === campaign.id)
      // From inside a game's run of campaigns: that part of it moves past the next game.
      const splits = direction < 0 ? at < piece.entries.length - 1 : at > 0
      const order = splits
        ? splitMove(view.order, pieces, piece.key, campaign.id, direction)
        : movePiece(view.order, pieces, piece.key, direction)
      return order && (() => save(customOrderPatch(settings, platform, order)))
    }
  }
}
