import { KickError } from '@tdc/api'
import type { SettingsStore } from '@tdc/config'
import type { Logger } from '@tdc/kernel'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGamePlatforms, KICK_PAUSE_MS, SAVE_EVERY_MS } from './game-platforms'

const DAY = 24 * 60 * 60 * 1000
const logger: Logger = {
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  child: () => logger
}

async function setup(saved?: unknown) {
  let file = saved
  const store: SettingsStore = {
    read: async () => file,
    write: vi.fn(async (data) => {
      file = data
    })
  }
  const twitch = vi.fn(async (names: string[]) => names.map((n) => n !== 'Nowhere'))
  const kick = vi.fn(async (name: string) => name !== 'Nowhere')
  const open = () =>
    createGamePlatforms({ twitch, kick, store, clock: { now: () => new Date() }, logger })
  return { service: await open(), open, twitch, kick, store, file: () => file }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('game platforms', () => {
  it('answers in the order asked, asking once for each game', async () => {
    const { service, twitch, kick } = await setup()
    expect(await service.find(['Nowhere', 'Rust', 'RUST'])).toEqual([
      { game: 'Nowhere', twitch: false, kick: false },
      { game: 'Rust', twitch: true, kick: true },
      { game: 'RUST', twitch: true, kick: true }
    ])
    expect(twitch).toHaveBeenCalledTimes(1)
    expect(twitch.mock.calls[0]![0]).toHaveLength(2)
    expect(kick).toHaveBeenCalledTimes(2)
  })

  it('shares a lookup already on its way', async () => {
    const { service, twitch, kick } = await setup()
    await Promise.all([service.find(['Rust']), service.find(['Rust'])])
    expect(twitch).toHaveBeenCalledTimes(1)
    expect(kick).toHaveBeenCalledTimes(1)
  })

  it('keeps a yes for 30 days and a no for 7, across restarts', async () => {
    const { service, open, twitch, kick } = await setup()
    await service.find(['Rust', 'Nowhere'])
    await service.stop()
    const again = await open()
    const asked = async (): Promise<string[]> => {
      kick.mockClear()
      twitch.mockClear()
      await again.find(['Rust', 'Nowhere'])
      return kick.mock.calls.map(([name]) => name)
    }
    vi.advanceTimersByTime(6 * DAY)
    expect(await asked()).toEqual([])
    expect(twitch).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2 * DAY)
    expect(await asked()).toEqual(['Nowhere'])
    vi.advanceTimersByTime(23 * DAY)
    expect(await asked()).toContain('Rust')
  })

  it('leaves out a platform that couldn’t be asked, and asks again next time', async () => {
    const { service, twitch, kick } = await setup()
    twitch.mockRejectedValueOnce(new Error('signed out'))
    kick.mockRejectedValueOnce(new Error('offline'))
    expect(await service.find(['Rust'])).toEqual([{ game: 'Rust' }])
    expect(await service.find(['Rust'])).toEqual([{ game: 'Rust', twitch: true, kick: true }])
  })

  it('asks Kick about three games at a time over all calls', async () => {
    const { service, kick } = await setup()
    let running = 0
    let most = 0
    kick.mockImplementation(async () => {
      most = Math.max(most, ++running)
      await new Promise((resolve) => setTimeout(resolve, 100))
      running--
      return true
    })
    const all = Promise.all([
      service.find(['A', 'B', 'C', 'D', 'E']),
      service.find(['F', 'G', 'H', 'I'])
    ])
    await vi.advanceTimersByTimeAsync(1000)
    const found = (await all).flat()
    expect(most).toBe(3)
    expect(found.every((g) => g.kick)).toBe(true)
  })

  it.each([429, 403])('leaves Kick alone for five minutes after a %i', async (status) => {
    const { service, kick } = await setup()
    kick.mockRejectedValue(new KickError('no', status))
    const found = await service.find(['A', 'B', 'C', 'D', 'E'])
    expect(found.every((g) => g.kick === undefined && g.twitch)).toBe(true)
    // The three already on their way; the two waiting were not asked.
    expect(kick).toHaveBeenCalledTimes(3)
    kick.mockResolvedValue(true)
    expect(await service.find(['D'])).toEqual([{ game: 'D', twitch: true }])
    vi.advanceTimersByTime(KICK_PAUSE_MS)
    expect(await service.find(['D'])).toEqual([{ game: 'D', twitch: true, kick: true }])
  })

  it('writes the file at most once every few seconds, and on stop', async () => {
    const { service, store, file } = await setup()
    await service.find(['Rust'])
    await service.find(['Apex'])
    expect(store.write).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(SAVE_EVERY_MS)
    expect(store.write).toHaveBeenCalledTimes(1)
    await service.find(['Hunt'])
    await service.stop()
    expect(store.write).toHaveBeenCalledTimes(2)
    expect(Object.keys(file() as object)).toEqual(['rust', 'apex', 'hunt'])
    await service.stop()
    expect(store.write).toHaveBeenCalledTimes(2)
  })

  it('starts over from a file it can’t read', async () => {
    const { service, kick } = await setup({ rust: 'yes' })
    await service.find(['Rust'])
    expect(kick).toHaveBeenCalledTimes(1)
  })
})
