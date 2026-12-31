import { describe, expect, it } from 'vitest'
import { channelOptions } from './channel-options'

const channel = (id: string, more: object = {}) => ({
  id,
  login: id,
  aclBased: false,
  online: true,
  game: 'Rust',
  viewers: 10,
  ...more
})

describe('the channel menu', () => {
  it('lists channels that count first, and grays the others streaming the game', () => {
    const list = channelOptions(
      { game: 'Rust', allowedLogins: ['A'] },
      [channel('b', { viewers: 99 }), channel('a'), channel('c', { game: 'Other' })],
      undefined
    )
    expect(list.map((c) => [c.id, c.counts])).toEqual([
      ['a', true],
      ['b', false]
    ])
  })

  it('counts any channel streaming the game without a list, unless it earns nothing', () => {
    const list = channelOptions(
      { game: 'Rust' },
      [channel('a', { unwatchable: 'dropsOff' }), channel('b')],
      undefined
    )
    expect(list.map((c) => [c.id, c.counts])).toEqual([
      ['b', true],
      ['a', false]
    ])
  })
})
