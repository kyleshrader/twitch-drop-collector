// The arithmetic of a turning item's sheets and clip.
import { ITEM_SHEETS, type ItemSheetKind } from '@tdc/ipc-contract'

/** A frame to take from a clip, and where it goes in each sheet that wants it. */
export interface SheetFrame {
  time: number
  cells: { kind: ItemSheetKind; x: number; y: number }[]
}

/** The frames for these sheets, in time order; a moment both want is read once. */
export function sheetFrames(kinds: readonly ItemSheetKind[], seconds: number): SheetFrame[] {
  const byTurn = new Map<number, SheetFrame>()
  for (const kind of kinds) {
    const { size, cols, rows } = ITEM_SHEETS[kind]
    for (let i = 0; i < cols * rows; i++) {
      const turn = i / (cols * rows)
      const frame = byTurn.get(turn) ?? { time: turn * seconds, cells: [] }
      frame.cells.push({ kind, x: (i % cols) * size, y: Math.floor(i / cols) * size })
      byTurn.set(turn, frame)
    }
  }
  return [...byTurn.values()].sort((a, b) => a.time - b.time)
}

/** The middle square of a frame, which fills a cell. */
export function coverCrop(
  width: number,
  height: number
): [x: number, y: number, w: number, h: number] {
  const side = Math.min(width, height)
  return [(width - side) / 2, (height - side) / 2, side, side]
}

/** How far a drag turns an item: one full turn every 260 px, as the design has it. */
export const DRAG_TURN_PX = 260

export function draggedTime(start: number, dx: number, seconds: number): number {
  const time = (start + (dx / DRAG_TURN_PX) * seconds) % seconds
  return time < 0 ? time + seconds : time
}
