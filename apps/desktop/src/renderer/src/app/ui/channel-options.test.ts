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

describe('the channel list', () => {
  it('keeps the allowed channels, and says why the others streaming the game don’t count', () => {
    const list = channelOptions(
      { game: 'Rust', allowedLogins: ['A'] },
      [channel('b', { viewers: 99 }), channel('a'), channel('c', { game: 'Other' })],
      undefined
    )
    expect(list.counts.map((c) => c.id)).toEqual(['a'])
    expect(list.away.map((c) => [c.id, c.reason])).toEqual([['b', 'Nothing to earn']])
  })

  it('counts any channel streaming the game without a list, most watched first', () => {
    const list = channelOptions(
      { game: 'Rust' },
      [
        channel('a', { unwatchable: 'dropsOff' }),
        channel('b'),
        channel('c', { viewers: 50 }),
        channel('d', { game: 'VALORANT', unwatchable: 'otherGame' }),
        channel('e', { online: false, unwatchable: 'offline' })
      ],
      undefined
    )
    expect(list.counts.map((c) => c.id)).toEqual(['c', 'b'])
    expect(list.away.map((c) => c.reason)).toEqual(['Drops are off', 'Playing VALORANT', 'Offline'])
  })

  it('always lists the channel being watched', () => {
    const list = channelOptions({ game: 'Rust' }, [channel('a', { game: 'Other' })], 'a')
    expect(list.counts.map((c) => c.id)).toEqual(['a'])
  })
})
