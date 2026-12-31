import { describe, expect, it, vi } from 'vitest'
import { currentMessage, messages } from './message-store'

describe('the message bar', () => {
  it('shows one message at a time', () => {
    const undo = vi.fn()
    messages.undo('Added to Must have', undo)
    messages.failed('Couldn’t save that change')
    expect(currentMessage()).toMatchObject({ kind: 'failed', action: undefined })
    messages.undo('Deleted', undo)
    currentMessage()?.action?.run()
    expect(undo).toHaveBeenCalledOnce()
    messages.close()
    expect(currentMessage()).toBeUndefined()
  })
})
