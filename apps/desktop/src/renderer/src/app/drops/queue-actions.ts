// Changes to a platform's queue from its rows: Collect now, Move above, the one-place steps and
// dragging. Main builds the queue again from what's saved.
import type { MinerView, SettingsView } from '@tdc/ipc-contract'
import { customOrderPatch, queueOf, queuePatch, useSettingsPatch } from '../data'
import type { Platform } from '../platform'
import { useMoveAbove } from '../queue-moves'
import type { Row } from './model'
import { dropOn, movePiece, toTop, type Direction, type PieceIds } from './queue-ops'

/**
 * What moves as one: each campaign, or in the games layout a game's run of them. Only the rows
 * on the page, one platform's.
 */
export function unitsOf(rows: readonly Row[], platform: Platform, miner: MinerView): PieceIds[] {
  const shown = new Set(rows.filter((r) => r.platform === platform).map((r) => r.campaign.id))
  return (miner.queue?.pieces ?? []).flatMap((piece) => {
    const ids = piece.entries.map((e) => e.campaignId).filter((id) => shown.has(id))
    return ids.length > 0 ? [{ key: ids[0]!, ids }] : []
  })
}

export const unitOf = (units: readonly PieceIds[], campaignId: string): PieceIds | undefined =>
  units.find((u) => u.ids.includes(campaignId))

export function useQueueActions(
  settings: SettingsView,
  miners: ReadonlyMap<Platform, MinerView>,
  rows: readonly Row[]
): {
  collect: (row: Row) => void
  moveAbove: (row: Row, above: string) => void
  canStep: (row: Row, direction: Direction) => boolean
  step: (row: Row, direction: Direction) => void
  /** Drops a dragged row before or after another of the same platform. */
  place: (moving: Row, on: Row, where: 'before' | 'after') => void
} {
  const { save } = useSettingsPatch()
  const { move } = useMoveAbove()
  const unitsFor = (platform: Platform): PieceIds[] => {
    const miner = miners.get(platform)
    return miner ? unitsOf(rows, platform, miner) : []
  }
  const order = (platform: Platform): readonly string[] => miners.get(platform)?.queue?.order ?? []
  const stepped = (row: Row, direction: Direction): string[] | undefined => {
    const units = unitsFor(row.platform)
    const unit = unitOf(units, row.campaign.id)
    return unit && movePiece(order(row.platform), units, unit.key, direction)
  }
  return {
    collect: ({ platform, campaign }) =>
      save(
        queuePatch(
          platform,
          queueOf(settings, platform).sort === 'custom'
            ? { order: toTop(order(platform), campaign.id), focus: '' }
            : { focus: campaign.id }
        )
      ),
    moveAbove: (row, above) => move(row.platform, row.campaign.id, above),
    canStep: (row, direction) => stepped(row, direction) !== undefined,
    step: (row, direction) => {
      const next = stepped(row, direction)
      if (next) save(customOrderPatch(settings, row.platform, next))
    },
    place: (moving, on, where) => {
      if (moving.platform !== on.platform) return
      const units = unitsFor(moving.platform)
      const unit = unitOf(units, moving.campaign.id)
      const target = unitOf(units, on.campaign.id)
      if (!unit || !target || unit === target) return
      const next = dropOn(order(moving.platform), units, unit.ids, { key: target.key, where })
      save(customOrderPatch(settings, moving.platform, next))
    }
  }
}
