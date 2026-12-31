import { describe, expect, it } from 'vitest'
import { segmentsOf } from './windowing'

describe('segmentsOf', () => {
  it('draws the rows in view, the first and the last', () => {
    expect(segmentsOf(100, { first: 10, last: 12 })).toEqual([
      { from: 0, to: 1 },
      { skipped: 9 },
      { from: 10, to: 13 },
      { skipped: 86 },
      { from: 99, to: 100 }
    ])
  })
  it('keeps a focused row and its neighbors when scrolled away', () => {
    expect(segmentsOf(50, { first: 30, last: 31 }, [5])).toEqual([
      { from: 0, to: 1 },
      { skipped: 3 },
      { from: 4, to: 7 },
      { skipped: 23 },
      { from: 30, to: 32 },
      { skipped: 17 },
      { from: 49, to: 50 }
    ])
  })
  it('draws only the first and last of a list above or below the view', () => {
    expect(segmentsOf(10, { first: -40, last: -30 })).toEqual([
      { from: 0, to: 1 },
      { skipped: 8 },
      { from: 9, to: 10 }
    ])
    expect(segmentsOf(0, { first: 0, last: 5 })).toEqual([])
  })
})
