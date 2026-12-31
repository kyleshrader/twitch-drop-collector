import { DEFAULT_SETTINGS } from '@tdc/config'
import { describe, expect, it } from 'vitest'
import { interruptedAfter } from './interrupted'

const queue = (patch: Partial<typeof DEFAULT_SETTINGS.queue> = {}) => ({
  ...DEFAULT_SETTINGS.queue,
  ...patch
})

describe('the campaign Collect now stopped', () => {
  it('is the one being collected', () => {
    expect(interruptedAfter(queue({ focus: 'b' }), queue(), 'a')).toBe('a')
  })

  it('is the earlier pick when nothing is being collected', () => {
    expect(interruptedAfter(queue({ focus: 'b' }), queue({ focus: 'a' }), undefined)).toBe('a')
  })

  it('stays when Collect now is canceled', () => {
    const before = queue({ focus: 'b', interrupted: 'a' })
    expect(interruptedAfter(queue({ interrupted: 'a' }), before, 'b')).toBeUndefined()
  })

  it('is forgotten when the queue is arranged by hand', () => {
    const before = queue({ interrupted: 'a' })
    expect(interruptedAfter(queue({ interrupted: 'a', sort: 'ending' }), before, 'x')).toBe('')
  })
})
