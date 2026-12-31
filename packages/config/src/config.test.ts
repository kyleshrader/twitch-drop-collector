import type { Logger } from '@tdc/kernel'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, SETTINGS_VERSION, type Settings } from './schema'
import { createSettingsService, type SettingsStore } from './service'
import { loadSettingsFile, migrate } from './stored'

function testLogger(): Logger {
  const logger: Logger = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: () => logger
  }
  return logger
}

function memoryStore(initial?: unknown): SettingsStore & { writes: unknown[] } {
  let data = initial
  const writes: unknown[] = []
  return {
    writes,
    read: async () => (data === undefined ? undefined : structuredClone(data)),
    write: async (next): Promise<void> => {
      writes.push(structuredClone(next))
      data = structuredClone(next)
    }
  }
}

describe('loadSettingsFile', () => {
  it('uses the defaults when there is no file', () => {
    expect(loadSettingsFile(undefined)).toEqual({ settings: DEFAULT_SETTINGS, problems: [] })
  })

  it('collects games that aren’t in a group by default, and keeps a saved choice not to', () => {
    expect(DEFAULT_SETTINGS.mining.priorityMode).toBe('endingSoonest')
    expect(DEFAULT_SETTINGS.kickMining.priorityMode).toBe('endingSoonest')
    const saved = {
      version: SETTINGS_VERSION,
      settings: { mining: { priorityMode: 'priorityOnly' } }
    }
    expect(loadSettingsFile(saved).settings.mining.priorityMode).toBe('priorityOnly')
  })

  it('collects unlinked games by default, in an older file that loses nothing', () => {
    const older = {
      priorityMode: 'priorityOnly',
      enableBadgesEmotes: true
    }
    const { settings, problems } = loadSettingsFile({
      version: SETTINGS_VERSION,
      settings: { mining: older, kickMining: older }
    })
    expect(problems).toEqual([])
    expect(settings.mining).toMatchObject({
      ...older,
      enableUnlinked: true,
      enableUnfinishable: true
    })
    expect(settings.kickMining).toMatchObject({ ...older, enableUnlinked: true })
    const off = { version: SETTINGS_VERSION, settings: { mining: { enableUnlinked: false } } }
    expect(loadSettingsFile(off).settings.mining.enableUnlinked).toBe(false)
  })

  it('keeps valid values and fills in missing ones', () => {
    const { settings, problems } = loadSettingsFile({
      version: SETTINGS_VERSION,
      settings: {
        lists: { groups: [{ id: 'a', name: 'A', games: ['Rust'] }] },
        mining: { priorityMode: 'endingSoonest' }
      }
    })
    expect(problems).toEqual([])
    expect(settings.mining.priority).toEqual(['Rust'])
    expect(settings.mining.priorityMode).toBe('endingSoonest')
    expect(settings.general).toEqual(DEFAULT_SETTINGS.general)
  })

  it('resets only the invalid fields', () => {
    const { settings, problems } = loadSettingsFile({
      version: SETTINGS_VERSION,
      settings: {
        general: { theme: 'neon', trayNotifications: false },
        network: { connectionQuality: 99, proxy: 'ftp://nope' }
      }
    })
    expect(settings.general.theme).toBe('system')
    expect(settings.general.trayNotifications).toBe(false)
    expect(settings.network).toEqual(DEFAULT_SETTINGS.network)
    expect(problems).toEqual([
      'general.theme was invalid and has been reset to its default',
      'network.proxy was invalid and has been reset to its default',
      'network.connectionQuality was invalid and has been reset to its default'
    ])
  })

  it.each([null, 'text', [], 42])('falls back to defaults for a %j file', (raw) => {
    const { settings, problems } = loadSettingsFile(raw)
    expect(settings).toEqual(DEFAULT_SETTINGS)
    expect(problems.length).toBeGreaterThan(0)
  })

  it('drops unknown fields, including ones from a newer version', () => {
    const { settings, problems } = loadSettingsFile({
      version: SETTINGS_VERSION + 1,
      settings: { general: { launchAtLogin: true, futureFlag: true }, futureSection: {} }
    })
    expect(settings.general.launchAtLogin).toBe(true)
    expect(settings).not.toHaveProperty('futureSection')
    expect(settings.general).not.toHaveProperty('futureFlag')
    expect(problems[0]).toMatch(/newer version/)
  })
})

describe('migrate', () => {
  it('runs each migration step from the file version up to the target', () => {
    const migrations = {
      1: (s: Record<string, unknown>): Record<string, unknown> => ({ ...s, step1: true }),
      2: (s: Record<string, unknown>): Record<string, unknown> => ({ ...s, step2: true })
    }
    expect(migrate({ version: 1, settings: { a: 1 } }, migrations, 3)).toEqual({
      settings: { a: 1, step1: true, step2: true },
      problems: []
    })
    expect(migrate({ version: 2, settings: {} }, migrations, 3).settings).toEqual({ step2: true })
  })
})

describe('settings service', () => {
  it('starts from the stored file', async () => {
    const store = memoryStore({
      version: SETTINGS_VERSION,
      settings: { logging: { level: 'debug' } }
    })
    const service = await createSettingsService({ store, logger: testLogger() })
    expect(service.get().logging.level).toBe('debug')
    expect(store.writes).toEqual([])
  })

  it('rewrites a repaired file once and logs what it fixed', async () => {
    const store = memoryStore({ version: SETTINGS_VERSION, settings: { general: { theme: 'x' } } })
    const logger = testLogger()
    await createSettingsService({ store, logger })
    expect(logger.warn).toHaveBeenCalledWith(
      'general.theme was invalid and has been reset to its default'
    )
    expect(store.writes).toEqual([{ version: SETTINGS_VERSION, settings: DEFAULT_SETTINGS }])
  })

  it('persists updates, then notifies subscribers', async () => {
    const store = memoryStore()
    const service = await createSettingsService({ store, logger: testLogger() })
    const listener = vi.fn()
    service.subscribe(listener)

    const next = await service.update({ general: { launchAtLogin: true } })

    expect(next.general.launchAtLogin).toBe(true)
    expect(next.general.trayNotifications).toBe(true)
    expect(store.writes).toEqual([{ version: SETTINGS_VERSION, settings: next }])
    expect(listener).toHaveBeenCalledWith(next, DEFAULT_SETTINGS)
  })

  it('skips the write when nothing changed', async () => {
    const store = memoryStore()
    const service = await createSettingsService({ store, logger: testLogger() })
    await service.update({ general: { launchAtLogin: false } })
    expect(store.writes).toEqual([])
  })

  it.each([
    { general: { theme: 'neon' } },
    { network: { connectionQuality: 0 } },
    { network: { proxy: 'not a url' } },
    { lists: { exclude: [''] } },
    { general: { unknownKey: true } },
    { unknownSection: {} }
  ])('rejects the invalid patch %j without writing', async (patch) => {
    const store = memoryStore()
    const service = await createSettingsService({ store, logger: testLogger() })
    await expect(service.update(patch as never)).rejects.toThrow()
    expect(store.writes).toEqual([])
    expect(service.get()).toEqual(DEFAULT_SETTINGS)
  })

  it('keeps the app’s own notes apart from what a patch can set', async () => {
    const service = await createSettingsService({ store: memoryStore(), logger: testLogger() })
    await expect(service.update({ internal: { notesSeen: '9' } } as never)).rejects.toThrow()
    const saved = await service.remember({ notesSeen: '1.0.0' })
    expect(saved).toEqual({
      ...DEFAULT_SETTINGS,
      internal: { ...DEFAULT_SETTINGS.internal, notesSeen: '1.0.0' }
    })
    expect((await service.update({ general: { theme: 'dark' } })).internal).toEqual(saved.internal)
  })

  it('keeps the old settings when the write fails', async () => {
    const store = memoryStore()
    store.write = async (): Promise<void> => {
      throw new Error('disk full')
    }
    const service = await createSettingsService({ store, logger: testLogger() })
    await expect(service.update({ general: { launchAtLogin: true } })).rejects.toThrow('disk full')
    expect(service.get().general.launchAtLogin).toBe(false)
  })

  it('applies concurrent updates in call order', async () => {
    const store = memoryStore()
    const service = await createSettingsService({ store, logger: testLogger() })
    const results = await Promise.all([
      service.update({ network: { connectionQuality: 2 } }),
      service.update({ network: { connectionQuality: 3 } }),
      service.update({ mining: { enableBadgesEmotes: true } }),
      service.update({ kickMining: { enableUnlinked: false } })
    ])
    const final: Settings = results[3]
    expect(final.network.connectionQuality).toBe(3)
    expect(final.mining.enableBadgesEmotes).toBe(true)
    expect(final.kickMining.enableUnlinked).toBe(false)
    expect(store.writes.at(-1)).toEqual({ version: SETTINGS_VERSION, settings: final })
  })

  it('keeps notifying other listeners when one throws', async () => {
    const logger = testLogger()
    const service = await createSettingsService({ store: memoryStore(), logger })
    const second = vi.fn()
    service.subscribe(() => {
      throw new Error('boom')
    })
    service.subscribe(second)
    await service.update({ general: { trayNotifications: false } })
    expect(second).toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalled()
  })
})

describe('grouping Up next', () => {
  it.each([1, 2])(
    'goes by campaign once for a version %i file, and then follows the user',
    async (version) => {
      const order = ['a', 'b']
      const old = {
        queue: { layout: 'games', sort: 'custom', order },
        kickQueue: { layout: 'games', paused: true }
      }
      const store = memoryStore({ version, settings: old })
      const service = await createSettingsService({ store, logger: testLogger() })
      expect(service.get().queue).toMatchObject({ layout: 'campaigns', sort: 'custom', order })
      expect(service.get().kickQueue).toMatchObject({ layout: 'campaigns', paused: true })

      await service.update({ queue: { layout: 'games' } })
      const again = await createSettingsService({ store, logger: testLogger() })
      expect(again.get().queue.layout).toBe('games')
      expect(again.get().kickQueue.layout).toBe('campaigns')
    }
  )

  it('is by campaign for a new user', () => {
    expect(DEFAULT_SETTINGS.queue.layout).toBe('campaigns')
    expect(DEFAULT_SETTINGS.kickQueue.layout).toBe('campaigns')
  })
})

describe('queue moves', () => {
  it('are empty in a file from before them, which keeps everything else, and can be patched', async () => {
    const queue: Record<string, unknown> = {
      ...DEFAULT_SETTINGS.queue,
      sort: 'ending',
      paused: true
    }
    delete queue['moves']
    const old = { ...DEFAULT_SETTINGS, queue, kickQueue: queue }
    const loaded = loadSettingsFile({ version: SETTINGS_VERSION, settings: old })
    expect(loaded.problems).toEqual([])
    for (const section of ['queue', 'kickQueue'] as const) {
      expect(loaded.settings[section]).toEqual({ ...queue, moves: [] })
    }

    const service = await createSettingsService({ store: memoryStore(), logger: testLogger() })
    const moves = [{ id: 'a', above: 'b' }]
    await service.update({ kickQueue: { moves } })
    expect(service.get().kickQueue.moves).toEqual(moves)
    expect(service.get().queue.moves).toEqual([])
  })
})
