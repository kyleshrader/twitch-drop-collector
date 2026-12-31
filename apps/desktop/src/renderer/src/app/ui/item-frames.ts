// The arithmetic of a turning item's sheets and clip, as the design's tools/make-rust-tiles.mjs
// does it: zoom to the item, and spend less of the turn on a thin item's side view.
import { ITEM_SHEETS, type ItemSheetKind } from '@tdc/ipc-contract'

/** Where the item is in one frame, and how many pixels of it show. */
export interface Seen {
  pixels: number
  /** The first and last column and row with any of it; absent when none shows. */
  box?: [x0: number, y0: number, x1: number, y1: number]
}

/** How far a color may be from the background's and still be it. */
const NEAR = 22

/** Finds the item in a frame's RGBA pixels, by the clip's flat background color. */
export function findItem(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  background: readonly number[]
): Seen {
  let pixels = 0
  let x0 = width
  let y0 = height
  let x1 = 0
  let y1 = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const off = Math.max(
        Math.abs(data[i]! - background[0]!),
        Math.abs(data[i + 1]! - background[1]!),
        Math.abs(data[i + 2]! - background[2]!)
      )
      if (off < NEAR) continue
      pixels++
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return pixels === 0 ? { pixels } : { pixels, box: [x0, y0, x1, y1] }
}

/** The most a frame is enlarged, so a small item doesn't turn to mush. */
const MOST_ZOOM = 1.7

/**
 * The one square that holds the item over the whole turn, with 6% air on each side: one zoom for
 * the clip, so the item doesn't jump.
 */
export function itemCrop(
  frames: readonly Seen[],
  width: number,
  height: number
): [x: number, y: number, w: number, h: number] {
  const boxes = frames.flatMap((f) => (f.box ? [f.box] : []))
  const short = Math.min(width, height)
  if (boxes.length === 0) return [(width - short) / 2, (height - short) / 2, short, short]
  const x0 = Math.min(...boxes.map((b) => b[0]))
  const y0 = Math.min(...boxes.map((b) => b[1]))
  const x1 = Math.max(...boxes.map((b) => b[2]))
  const y1 = Math.max(...boxes.map((b) => b[3]))
  const side = Math.min(short, Math.max(Math.max(x1 - x0, y1 - y0) / 0.88, short / MOST_ZOOM))
  const from = (a: number, b: number, most: number): number =>
    Math.round(Math.min(most - side, Math.max(0, (a + b) / 2 - side / 2)))
  return [from(x0, x1, width), from(y0, y1, height), Math.floor(side), Math.floor(side)]
}

/**
 * Which frames fill `count` cells of one turn. A frame that shows less than 45% of the item's
 * widest view gets a shorter share of the turn, down to a quarter.
 */
export function pickFrames(frames: readonly Seen[], count: number): number[] {
  const most = Math.max(1, ...frames.map((f) => f.pixels))
  const share = frames.map((f) => Math.min(1, Math.max(0.25, f.pixels / most / 0.45)))
  const total = share.reduce((a, b) => a + b, 0)
  const picked: number[] = []
  let sum = 0
  let i = 0
  for (let k = 0; k < count; k++) {
    while (i < share.length - 1 && sum + share[i]! <= (k * total) / count) sum += share[i++]!
    picked.push(i)
  }
  return picked
}

/** A frame of the clip, and where it goes in each sheet that wants it. */
export interface SheetFrame {
  frame: number
  cells: { kind: ItemSheetKind; x: number; y: number }[]
}

/** The frames for these sheets, in order; one that several cells want is listed once. */
export function sheetFrames(
  kinds: readonly ItemSheetKind[],
  frames: readonly Seen[]
): SheetFrame[] {
  const byFrame = new Map<number, SheetFrame>()
  for (const kind of kinds) {
    const { size, cols, rows } = ITEM_SHEETS[kind]
    pickFrames(frames, cols * rows).forEach((frame, i) => {
      const wanted = byFrame.get(frame) ?? { frame, cells: [] }
      wanted.cells.push({ kind, x: (i % cols) * size, y: Math.floor(i / cols) * size })
      byFrame.set(frame, wanted)
    })
  }
  return [...byFrame.values()].sort((a, b) => a.frame - b.frame)
}

/** Frames read from a clip: 30 a second as Facepunch's have, and no more than 180. */
export const frameCount = (seconds: number): number =>
  Math.max(1, Math.min(180, Math.round(seconds * 30)))

/** How far a drag turns an item: one full turn every 260 px, as the design has it. */
export const DRAG_TURN_PX = 260

export function draggedTime(start: number, dx: number, seconds: number): number {
  const time = (start + (dx / DRAG_TURN_PX) * seconds) % seconds
  return time < 0 ? time + seconds : time
}

/**
 * Where in its turn an item starts, 0 to 5 seconds, from its name: always the same, and unlike
 * its neighbors', so a page of them doesn't turn like one machine.
 */
export function turnOffset(name: string): number {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 9973
  return (hash % 50) / 10
}
