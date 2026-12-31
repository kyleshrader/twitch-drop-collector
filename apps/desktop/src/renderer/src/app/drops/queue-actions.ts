// Changes to a platform's queue from its rows: Collect now, the moves (the menu, Alt+arrows,
// Move above and dragging), Skip and Include again. Main builds the queue again from what's saved.
import type { MinerView, SettingsPatchInput, SettingsView } from '@tdc/ipc-contract'
import { customOrderPatch, queueOf, queuePatch, useSettingsPatch } from '../data'
import type { Platform } from '../platform'
import { listStrings as t } from './lists-strings'
import type { Row } from './model'
import { addMove, dropAt, stepTarget, type Direction } from './queue-ops'

export const skipPatch = (
  settings: SettingsView,
  platform: Platform,
  campaignId: string
): SettingsPatchInput => {
  const { skipped = [], moves } = queueOf(settings, platform)
  return queuePatch(platform, {
    skipped: [...skipped.filter((id) => id !== campaignId), campaignId],
    // A move counts only while both campaigns are in the queue.
    moves: moves.filter((m) => m.id !== campaignId)
  })
}

export const includePatch = (
  settings: SettingsView,
  platform: Platform,
  campaignId: string
): SettingsPatchInput =>
  queuePatch(platform, {
    skipped: (queueOf(settings, platform).skipped ?? []).filter((id) => id !== campaignId)
  })

export function useQueueActions(
  settings: SettingsView,
  miners: ReadonlyMap<Platform, MinerView>,
  rows: readonly Row[]
): {
  collect: (row: Row) => void
  moveAbove: (row: Row, above: string) => void
  putBack: (row: Row) => void
  skip: (row: Row) => void
  canStep: (row: Row, direction: Direction) => boolean
  step: (row: Row, direction: Direction) => void
  /** Drops a dragged row at a place among its platform's other rows. */
  place: (moving: Row, at: number) => void
} {
  const { save } = useSettingsPatch()
  // One platform's rows in the order they start, which is what a move goes by.
  const idsOf = (platform: Platform): string[] =>
    rows
      .filter((r) => r.platform === platform)
      .sort((a, b) => a.start - b.start)
      .map((r) => r.campaign.id)
  const orderOf = (platform: Platform): readonly string[] =>
    miners.get(platform)?.queue?.order ?? idsOf(platform)
  const move = (row: Row, target: { above: string; after: boolean }): void => {
    const { sort, moves } = queueOf(settings, row.platform)
    const id = row.campaign.id
    save(
      sort === 'custom'
        ? customOrderPatch(
            settings,
            row.platform,
            dropAt(orderOf(row.platform), id, target.above, target.after)
          )
        : queuePatch(row.platform, {
            moves: addMove(moves, { id, above: target.above, after: target.after })
          })
    )
  }
  return {
    collect: ({ platform, campaign }) =>
      save(queuePatch(platform, { focus: campaign.id }), t.couldntStart(campaign.name)),
    moveAbove: (row, above) => move(row, { above, after: false }),
    putBack: ({ platform, campaign }) =>
      save(
        queuePatch(platform, {
          moves: queueOf(settings, platform).moves.filter((m) => m.id !== campaign.id)
        })
      ),
    skip: ({ platform, campaign }) => save(skipPatch(settings, platform, campaign.id)),
    canStep: (row, direction) =>
      stepTarget(idsOf(row.platform), row.campaign.id, direction) !== undefined,
    step: (row, direction) => {
      const target = stepTarget(idsOf(row.platform), row.campaign.id, direction)
      if (target) move(row, target)
    },
    // Dropping makes the platform's order custom.
    place: (moving, at) => {
      const ids = idsOf(moving.platform).filter((id) => id !== moving.campaign.id)
      const before = ids[at]
      const id = moving.campaign.id
      const next = dropAt(
        orderOf(moving.platform),
        id,
        before ?? ids.at(-1) ?? id,
        before === undefined
      )
      save(customOrderPatch(settings, moving.platform, next))
    }
  }
}
