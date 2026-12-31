import { createManualTime } from '@tdc/kernel/testing'
import { describe, expect, it, vi } from 'vitest'
import { createOutageWatch } from './outage'

function setup(online = true) {
  const onChange = vi.fn()
  const outage = createOutageWatch({
    clock: createManualTime().clock,
    online: () => online,
    onChange
  })
  const fail = (reason = 'HTTP 500'): void =>
    outage.monitor.failed?.({ endpoint: 'Inventory', reason, repeated: false })
  return { outage, fail, onChange }
}

describe('a site answering with server errors', () => {
  it('is a problem after three in a row, until it answers', () => {
    const { outage, fail, onChange } = setup()
    fail()
    fail()
    expect(outage.problem()).toBeUndefined()
    fail()
    expect(outage.problem()).toMatchObject({ message: 'HTTP 500' })
    outage.monitor.answered?.('Inventory')
    expect(outage.problem()).toBeUndefined()
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('leaves errors inside an answer to the miner, and counts nothing while offline', () => {
    const answered = setup()
    for (let i = 0; i < 3; i++) answered.fail('service error')
    expect(answered.outage.problem()).toBeUndefined()
    const offline = setup(false)
    for (let i = 0; i < 3; i++) offline.fail()
    expect(offline.outage.problem()).toBeUndefined()
  })
})
