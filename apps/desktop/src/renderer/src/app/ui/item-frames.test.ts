import { ITEM_SHEETS } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import {
  draggedTime,
  findItem,
  frameCount,
  itemCrop,
  pickFrames,
  sheetFrames,
  turnOffset,
  type Seen
} from './item-frames'

const even = (n: number): Seen[] => Array.from({ length: n }, () => ({ pixels: 100 }))

/** A dark frame with a light rectangle in it. */
function frame(size: number, x0: number, y0: number, x1: number, y1: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const item = x >= x0 && x <= x1 && y >= y0 && y <= y1
      data.set(item ? [200, 180, 90, 255] : [20, 20, 23, 255], (y * size + x) * 4)
    }
  }
  return data
}

describe('finding the item', () => {
  it('takes what differs from the background', () => {
    expect(findItem(frame(10, 2, 3, 5, 4), 10, 10, [20, 20, 23])).toEqual({
      pixels: 8,
      box: [2, 3, 5, 4]
    })
    expect(findItem(frame(4, 9, 9, 9, 9), 4, 4, [20, 20, 23])).toEqual({ pixels: 0 })
  })

  it('zooms once for the whole turn, with air around it and no more than 1.7 times', () => {
    const seen: Seen[] = [
      { pixels: 1, box: [100, 150, 200, 200] },
      { pixels: 1, box: [150, 100, 312, 250] }
    ]
    // 212 wide over the turn, plus 6% each side.
    expect(itemCrop(seen, 350, 350)).toEqual([86, 55, 240, 240])
    expect(itemCrop([{ pixels: 1, box: [170, 170, 180, 180] }], 340, 340)).toEqual([
      75, 75, 200, 200
    ])
    expect(itemCrop([{ pixels: 0 }], 400, 300)).toEqual([50, 0, 300, 300])
  })
})

describe('sharing out the turn', () => {
  it('takes even steps when every view is as wide', () => {
    expect(pickFrames(even(150), 90).slice(0, 4)).toEqual([0, 1, 3, 5])
    expect(pickFrames(even(150), 90).at(-1)).toBe(148)
  })

  it('spends less on a thin side view, no less than a quarter', () => {
    const seen = [...even(50), ...even(50).map(() => ({ pixels: 1 }))]
    const thin = pickFrames(seen, 100).filter((i) => i >= 50)
    expect(thin).toHaveLength(20)
  })

  it('fills every cell of each sheet, reading shared frames once', () => {
    const frames = sheetFrames(['tile', 'card'], even(180))
    const cells = frames.flatMap((f) => f.cells)
    expect(cells.filter((c) => c.kind === 'tile')).toHaveLength(90)
    expect(cells.filter((c) => c.kind === 'card')).toHaveLength(60)
    expect(frames).toHaveLength(120)
    expect(frames.map((f) => f.frame)).toEqual(frames.map((f) => f.frame).sort((a, b) => a - b))
    const { size } = ITEM_SHEETS.tile
    expect(sheetFrames(['tile'], even(90))[11]).toEqual({
      frame: 11,
      cells: [{ kind: 'tile', x: size, y: size }]
    })
  })

  it('reads 30 frames a second, to a limit', () => {
    expect([frameCount(5), frameCount(60), frameCount(0.01)]).toEqual([150, 180, 1])
  })
})

it('turns with a drag, round and round', () => {
  expect(draggedTime(1, 130, 6)).toBeCloseTo(4)
  expect(draggedTime(1, -130, 6)).toBeCloseTo(4)
  expect(draggedTime(5, 520, 6)).toBeCloseTo(5)
})

it('starts each item at its own point, the same every time', () => {
  expect(turnOffset('Snowfall Box')).toBe(turnOffset('Snowfall Box'))
  expect(turnOffset('Snowfall Box')).not.toBe(turnOffset('Snowman AR'))
  expect(turnOffset('Snowfall Box')).toBeLessThan(5)
})
