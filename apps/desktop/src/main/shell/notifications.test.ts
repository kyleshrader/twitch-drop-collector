import type { MinerView } from '@tdc/ipc-contract'
import type { Logger } from '@tdc/kernel'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createNotifications, linkBy, type Note } from './notifications'

const HOUR = 60 * 60 * 1000
const START = new Date(2026, 11, 30, 10, 0)

const owedView = (options: { claimUntil: Date; finished?: boolean }): MinerView => ({
  status: 'idle',
  wanted: [],
  channels: [],
  campaigns: [
    {
      id: 'c1',
      name: 'Drops',
      game: 'Hunt: Showdown 1896',
      gameId: 'g',
      state: 'active',
      linked: false,
      linkUrl: 'https://example.test/link',
      startsAt: START.toISOString(),
      endsAt: START.toISOString(),
      claimUntil: options.claimUntil.toISOString(),
      allowListed: false,
      allowedChannels: [],
      badgesEmotes: false,
      drops: [1, 2].map((n) => ({
        id: `d${n}`,
        name: `Drop ${n}`,
        minutes: n === 1 || options.finished !== false ? 60 : 1,
        requiredMinutes: 60,
        claimed: false,
        awaitsConnection: n === 1 || options.finished !== false,
        rewards: [],
        startsAt: START.toISOString(),
        endsAt: START.toISOString()
      }))
    }
  ]
})

function setup(saved?: unknown) {
  const shown: Note[] = []
  const flags = { inFront: false, enabled: true }
  const store = {
    data: saved,
    read: async () => store.data,
    write: async (data: unknown) => void (store.data = data)
  }
  const actions = {
    openDrops: vi.fn(),
    openLinkToClaim: vi.fn(),
    openUpdateNotes: vi.fn(),
    linkAccount: vi.fn(),
    signIn: vi.fn(),
    restartToInstall: vi.fn(),
    downloadUpdate: vi.fn()
  }
  const notifications = createNotifications({
    show: (note) => shown.push(note),
    inFront: () => flags.inFront,
    enabled: () => flags.enabled,
    never: () => new Set(),
    actions,
    store,
    clock: { now: () => new Date() },
    logger: { warn: vi.fn() } as unknown as Logger
  })
  return { notifications, shown, flags, store, actions }
}

const texts = (notes: Note[]) => notes.map(({ title, body }) => [title, body])
const claim = (gameName: string, name: string) => ({ gameName, dropName: name, rewards: [name] })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('claims', () => {
  it('names one claim', async () => {
    const { notifications, shown } = setup()
    notifications.claimed('kick', claim('Rust', 'Gingerbread Furnace'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(texts(shown)).toEqual([['Claimed Gingerbread Furnace', 'Rust on Kick']])
  })

  it('combines claims within a minute, without a place when they differ', async () => {
    const { notifications, shown } = setup()
    for (const n of ['a', 'b', 'c']) notifications.claimed('kick', claim('Rust', n))
    await vi.advanceTimersByTimeAsync(60_000)
    notifications.claimed('kick', claim('Rust', 'd'))
    notifications.claimed('twitch', claim('Rust', 'e'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(texts(shown)).toEqual([
      ['Claimed 3 drops', 'Rust on Kick'],
      ['Claimed 2 drops', '']
    ])
  })

  it('says nothing while the app is in front or notifications are off', async () => {
    const { notifications, shown, flags } = setup()
    flags.inFront = true
    notifications.claimed('kick', claim('Rust', 'a'))
    await vi.advanceTimersByTimeAsync(60_000)
    flags.inFront = false
    flags.enabled = false
    notifications.claimed('kick', claim('Rust', 'b'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(shown).toEqual([])
  })
})

describe('link reminders', () => {
  it('reminds once when the last drop is finished, and once 6 h before the end', async () => {
    const claimUntil = new Date(START.getTime() + 32 * HOUR)
    const { notifications, shown, actions } = setup()
    await notifications.load()
    notifications.miner('twitch', owedView({ claimUntil, finished: false }))
    expect(shown).toEqual([])
    notifications.miner('twitch', owedView({ claimUntil }))
    notifications.miner('twitch', owedView({ claimUntil }))
    expect(texts(shown)).toEqual([
      ['2 drops are ready in Hunt: Showdown 1896', 'Link your account by Thu 6:00 PM to claim them']
    ])
    shown[0]?.action?.run()
    expect(actions.linkAccount).toHaveBeenCalledWith(
      'twitch',
      'Hunt: Showdown 1896',
      'https://example.test/link'
    )
    await vi.advanceTimersByTimeAsync(27 * HOUR)
    expect(texts(shown).slice(1)).toEqual([
      [
        'Last day for 2 drops in Hunt: Showdown 1896',
        'They’re lost if you don’t link by 6:00 PM today'
      ]
    ])
  })

  it('sends only the last one when there is no time for both, and remembers it', async () => {
    const view = owedView({ claimUntil: new Date(START.getTime() + 5 * HOUR) })
    const first = setup()
    await first.notifications.load()
    first.notifications.miner('twitch', view)
    expect(first.shown.map((n) => n.title)).toEqual(['Last day for 2 drops in Hunt: Showdown 1896'])
    const again = setup(first.store.data)
    await again.notifications.load()
    again.notifications.miner('twitch', view)
    expect(again.shown).toEqual([])
  })

  it('writes the time by how far off it is', () => {
    expect(linkBy(new Date(2026, 11, 30, 21, 0), START)).toBe('9:00 PM today')
    expect(linkBy(new Date(2027, 0, 9, 18, 0), START)).toBe('Sat, Jan 9')
  })
})

describe('sessions, problems and updates', () => {
  it('says an expired session once', () => {
    const { notifications, shown } = setup()
    const expired = { status: 'signedOut', reason: 'expired' } as const
    notifications.auth('twitch', expired)
    notifications.auth('twitch', { status: 'signingIn', method: 'loginWindow' })
    notifications.auth('twitch', expired)
    expect(texts(shown)).toEqual([
      ['Your Twitch session expired', 'Collecting on Twitch stops until you sign in']
    ])
  })

  it('says a problem once while it lasts', () => {
    const { notifications, shown } = setup()
    const view: MinerView = {
      status: 'error',
      problem: { since: 'a' },
      wanted: [],
      channels: [],
      campaigns: []
    }
    notifications.miner('kick', view)
    notifications.miner('kick', view)
    expect(texts(shown)).toEqual([
      ['Collecting on Kick hit a problem', 'Kick isn’t answering. Trying again every minute']
    ])
  })

  it('has the update texts', () => {
    const { notifications, shown } = setup()
    notifications.update({ kind: 'available', version: '46.1.0', current: '46.0.0' })
    notifications.update({ kind: 'ready', version: '46.1.0', current: '46.0.0' })
    expect(texts(shown)).toEqual([
      ['46.1.0 is available', 'You have 46.0.0'],
      ['46.1.0 is ready to install', 'It installs when you quit']
    ])
  })
})
