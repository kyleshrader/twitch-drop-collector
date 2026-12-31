import {
  MiniPlayerChangeInput,
  MiniPlayerDragInput,
  MiniPlayerHeightInput
} from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { draggedTo, MINI_WIDTH, parseSaved, placeWindow } from './mini-player'

const primary = { x: 0, y: 0, width: 1920, height: 1040 }
const left = { x: -1280, y: 0, width: 1280, height: 984 }
const screens = [primary, left]

describe('where the mini player goes', () => {
  it('starts at the bottom right of the work area', () => {
    const { bounds } = placeWindow(undefined, 246, screens, primary)
    expect(bounds).toEqual({ x: 1920 - MINI_WIDTH, y: 794, width: 400, height: 246 })
  })

  it('stays where it was left, on any screen', () => {
    expect(placeWindow({ x: -900, y: 100 }, 246, screens, primary).bounds).toMatchObject({
      x: -900,
      y: 100
    })
  })

  it('goes to the bottom right when its place is off every screen', () => {
    const { anchor, bounds } = placeWindow({ x: 5000, y: 3000 }, 246, screens, primary)
    expect(anchor).toEqual({ x: 1520, y: 794 })
    expect(bounds).toMatchObject(anchor)
  })

  it('grows upward near the bottom edge and goes back when shorter', () => {
    const tall = placeWindow({ x: 100, y: 794 }, 493, screens, primary)
    expect(tall.bounds).toMatchObject({ y: 547, height: 493 })
    expect(placeWindow(tall.anchor, 246, screens, primary).bounds).toMatchObject({ y: 794 })
  })

  it('is never taller than the work area or shorter than a row', () => {
    expect(placeWindow({ x: 0, y: 500 }, 3000, screens, primary).bounds).toMatchObject({
      y: 0,
      height: 1040
    })
    expect(placeWindow({ x: 0, y: 500 }, 1, screens, primary).bounds.height).toBe(40)
  })
})

describe('dragging a row', () => {
  const window = { x: 100, y: 100 }
  const from = { x: 500, y: 500 }

  it('moves nothing for a click', () => {
    expect(draggedTo(window, from, { x: 502, y: 501 }, false)).toBeUndefined()
  })

  it('follows the pointer, back to the start too once moving', () => {
    expect(draggedTo(window, from, { x: 540, y: 480 }, false)).toEqual({ x: 140, y: 80 })
    expect(draggedTo(window, from, from, true)).toEqual(window)
  })
})

describe('the saved file', () => {
  it('has defaults for a new or broken file', () => {
    const start = { position: undefined, compact: false, onTop: true }
    expect(parseSaved(undefined)).toEqual(start)
    expect(parseSaved('nonsense')).toEqual(start)
  })

  it('keeps what is valid', () => {
    expect(parseSaved({ x: 5, y: 'a', compact: true, onTop: 3 })).toEqual({
      position: undefined,
      compact: true,
      onTop: true
    })
    expect(parseSaved({ x: 5, y: 6, compact: false, onTop: false })).toEqual({
      position: { x: 5, y: 6 },
      compact: false,
      onTop: false
    })
  })
})

describe('what the window may ask', () => {
  it('takes a whole height in range', () => {
    expect(MiniPlayerHeightInput.safeParse({ height: 246 }).success).toBe(true)
    for (const height of [0, -1, 1.5, 5000, Number.NaN, '246']) {
      expect(MiniPlayerHeightInput.safeParse({ height }).success).toBe(false)
    }
  })

  it('takes only the size and keep on top, and no positions', () => {
    expect(MiniPlayerChangeInput.safeParse({ compact: true }).success).toBe(true)
    expect(MiniPlayerChangeInput.safeParse({ x: 1 }).success).toBe(false)
    expect(MiniPlayerDragInput.safeParse({ dragging: true }).success).toBe(true)
    expect(MiniPlayerDragInput.safeParse({ dragging: true, x: 1 }).success).toBe(false)
  })
})
