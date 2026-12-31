import { describe, expect, it } from 'vitest'
import { heir } from './keyboard'

describe('heir', () => {
  it('takes the row that moved into the place', () => {
    expect(heir([true, true, true], 1)).toBe(1)
  })
  it('skips rows with nothing to focus', () => {
    expect(heir([true, false, true], 1)).toBe(2)
  })
  it('falls back to the row before, from the end of the list', () => {
    expect(heir([true, true], 2)).toBe(1)
  })
  it('gives up on an empty list', () => {
    expect(heir([], 0)).toBeUndefined()
    expect(heir([false], 0)).toBeUndefined()
  })
})
