import { describe, expect, it } from 'vitest'
import { addMove, dropAt, placeAfter, placeBefore, stepTarget } from './queue-ops'

const order = ['cur', 'r1', 'r2', 'k', 'm']

describe('reordering Up next', () => {
  it('moves IDs before or after others, keeping their order', () => {
    expect(placeBefore(order, ['k', 'm'], 'r1')).toEqual(['cur', 'k', 'm', 'r1', 'r2'])
    expect(placeBefore(order, ['r1'], undefined)).toEqual(['cur', 'r2', 'k', 'm', 'r1'])
    expect(placeAfter(order, ['r1', 'r2'], ['k'])).toEqual(['cur', 'k', 'r1', 'r2', 'm'])
  })

  it('steps past the neighbor, and stops at the ends', () => {
    expect(stepTarget(['a', 'b'], 'b', -1)).toEqual({ above: 'a', after: false })
    expect(stepTarget(['a', 'b'], 'a', 1)).toEqual({ above: 'b', after: true })
    expect(stepTarget(['a', 'b'], 'a', -1)).toBeUndefined()
    expect(stepTarget(['a', 'b'], 'b', 1)).toBeUndefined()
    expect(dropAt(order, 'k', 'r1', false)).toEqual(['cur', 'k', 'r1', 'r2', 'm'])
    expect(dropAt(order, 'r1', 'm', true)).toEqual(['cur', 'r2', 'k', 'm', 'r1'])
    expect(dropAt(order, 'r1', 'r1', true)).toEqual(order)
  })

  it('keeps one move per campaign, the newest last', () => {
    const moves = [
      { id: 'a', above: 'b' },
      { id: 'c', above: 'd' }
    ]
    expect(addMove(moves, { id: 'a', above: 'd' })).toEqual([
      { id: 'c', above: 'd' },
      { id: 'a', above: 'd' }
    ])
  })
})
