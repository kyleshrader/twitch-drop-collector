import { ITEM_SHEETS } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { coverCrop, draggedTime, sheetFrames } from './item-frames'

describe('sheet frames', () => {
  it('fills every cell of each sheet, reading shared moments once', () => {
    const frames = sheetFrames(['tile', 'card'], 6)
    const cells = frames.flatMap((f) => f.cells)
    expect(cells.filter((c) => c.kind === 'tile')).toHaveLength(90)
    expect(cells.filter((c) => c.kind === 'card')).toHaveLength(60)
    expect(frames).toHaveLength(120)
    expect(frames.map((f) => f.time)).toEqual(frames.map((f) => f.time).sort((a, b) => a - b))
  })

  it('reads the grid row by row, ending a frame short of a full turn', () => {
    const frames = sheetFrames(['tile'], 9)
    const { size } = ITEM_SHEETS.tile
    expect(frames[11]).toEqual({
      time: expect.closeTo(1.1),
      cells: [{ kind: 'tile', x: size, y: size }]
    })
    expect(frames.at(-1)!.time).toBeCloseTo(8.9)
  })
})

it('takes the middle square of a frame', () => {
  expect(coverCrop(400, 300)).toEqual([50, 0, 300, 300])
  expect(coverCrop(350, 350)).toEqual([0, 0, 350, 350])
})

it('turns with a drag, round and round', () => {
  expect(draggedTime(1, 130, 6)).toBeCloseTo(4)
  expect(draggedTime(1, -130, 6)).toBeCloseTo(4)
  expect(draggedTime(5, 520, 6)).toBeCloseTo(5)
})
