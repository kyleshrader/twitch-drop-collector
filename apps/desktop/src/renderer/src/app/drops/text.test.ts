import { describe, expect, it } from 'vitest'
import { endsText, wontFinishText } from './text'

describe('a campaign’s times', () => {
  it('rounds down where they’re shortened', () => {
    expect(endsText(21 * 60 + 50)).toBe('21 h')
  })
  it('says when it ends before its turn', () => {
    expect(wontFinishText(180, 200, 61)).toBe(
      'Won’t finish in time: needs 3 h, ends 2 h 19 m after it starts'
    )
    expect(wontFinishText(180, 60.2, 60)).toBe(
      'Won’t finish in time: needs 3 h, ends before its turn'
    )
  })
})
