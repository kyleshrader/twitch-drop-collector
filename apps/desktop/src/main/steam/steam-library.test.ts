import type { SettingsStore } from '@tdc/config'
import type { SteamAccount } from '@tdc/ipc-contract'
import type { Logger } from '@tdc/kernel'
import { describe, expect, it, vi } from 'vitest'
import { createSteamLibrary } from './steam-library'

function setup(saved?: unknown) {
  let file = saved
  const store: SettingsStore = {
    read: vi.fn(async () => file),
    write: vi.fn(async (data) => {
      file = data
    })
  }
  const logger: Logger = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: () => logger
  }
  return { store, logger, file: () => file, open: () => createSteamLibrary({ store, logger }) }
}

const account = (...games: [string, number][]): SteamAccount => ({
  name: 'Player',
  readAt: '2026-12-30T12:00:00.000Z',
  games: games.map(([name, minutes], i) => ({ appId: i + 1, name, minutes }))
})

const NONE = { connecting: { status: 'idle' } }

describe('Steam library', () => {
  it('saves each game once, tidily named and most played first', async () => {
    const { open, file } = setup()
    const library = await open()
    const seen = vi.fn()
    library.onChange(seen)
    await library.save(
      account(['Zed', 5], ['Rust™', 10], ['RUST', 90], ['Apex®  Legends', 5], ['Hunt', 200])
    )
    expect(library.view().account?.games.map((g) => [g.name, g.minutes])).toEqual([
      ['Hunt', 200],
      ['RUST', 90],
      ['Apex Legends', 5],
      ['Zed', 5]
    ])
    expect(seen).toHaveBeenCalledWith(library.view())
    expect(file()).toEqual({ account: library.view().account })
    expect((await open()).view()).toEqual(library.view())
  })

  it('keeps nothing the contract doesn’t name', async () => {
    const { open, file } = setup()
    await (await open()).save({ ...account(['Rust', 1]), steamId: '7656' } as SteamAccount)
    expect(JSON.stringify(file())).not.toContain('7656')
  })

  it('forgets the account on disconnect', async () => {
    const { open, file } = setup({ account: account(['Rust', 1]) })
    const library = await open()
    expect(library.view().account?.name).toBe('Player')
    expect(await library.disconnect()).toEqual(NONE)
    expect(file()).toEqual({})
    expect((await open()).view()).toEqual(NONE)
  })

  it.each([[null], ['x'], [{ account: { name: 5 } }]])(
    'has no account, with a warning, for a saved %j',
    async (saved) => {
      const { open, logger } = setup(saved ?? 0)
      expect((await open()).view()).toEqual(NONE)
      expect(logger.warn).toHaveBeenCalledOnce()
    }
  )

  it('has no account when the file can’t be read', async () => {
    const { open, store } = setup()
    vi.mocked(store.read).mockRejectedValueOnce(new Error('locked'))
    expect((await open()).view()).toEqual(NONE)
  })

  it('tells how connecting is going, without saving it', async () => {
    const { open, store } = setup({ account: account(['Rust', 1]) })
    const library = await open()
    const seen = vi.fn()
    library.onChange(seen)
    library.setConnecting({ status: 'browser' })
    expect(seen).toHaveBeenLastCalledWith(library.view())
    expect(library.view().connecting).toEqual({ status: 'browser' })
    expect(store.write).not.toHaveBeenCalled()
  })

  it('keeps what it had when saving fails', async () => {
    const { open, store } = setup()
    const library = await open()
    vi.mocked(store.write).mockRejectedValueOnce(new Error('full'))
    await expect(library.save(account(['Rust', 1]))).rejects.toThrow('full')
    expect(library.view()).toEqual(NONE)
    await library.save(account(['Rust', 1]))
    expect(library.view().account?.games).toHaveLength(1)
  })
})
