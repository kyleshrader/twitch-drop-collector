import { DEFAULT_SETTINGS } from '@tdc/config'
import type { Logger } from '@tdc/kernel'
import { describe, expect, it, vi } from 'vitest'
import { createInvokeHandlers } from './handlers'
import { createInvokeRouter, type InvokeHandlers } from './router'

const TRUSTED = 'app://renderer/index.html'
const CLOSED = { open: false, compact: false, onTop: true }
const UNSUPPORTED = {
  status: 'unsupported',
  currentVersion: '1.2.3',
  dismissed: false,
  skipped: false
} as const

function silentLogger(): Logger {
  const logger: Logger = {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    child: () => logger
  }
  return logger
}

const NO_STEAM = { connecting: { status: 'idle' as const } }
const steamConnect = {
  connect: vi.fn(async () => {}),
  checkAgain: vi.fn(async () => {}),
  cancel: vi.fn(),
  disconnect: vi.fn(async () => NO_STEAM)
}

function setup(overrides: Partial<InvokeHandlers> = {}): {
  route: ReturnType<typeof createInvokeRouter>
  openExternal: ReturnType<typeof vi.fn>
  logger: Logger
} {
  const openExternal = vi.fn(async () => {})
  const handlers = {
    ...createInvokeHandlers({
      app: {
        getName: () => 'Stream Drop Collector',
        getVersion: () => '1.2.3',
        quit: () => {}
      },
      shell: { openExternal, openPath: async () => '' },
      platform: 'win32',
      logsFolder: '/profile/logs',
      miniPlayer: {
        view: () => CLOSED,
        toggle: () => ({ ...CLOSED, open: true }),
        close: () => {},
        change: (patch) => ({ ...CLOSED, ...patch }),
        resize: () => true,
        drag: (dragging) => dragging
      },
      openFullWindow: () => {},
      settings: {
        get: () => DEFAULT_SETTINGS,
        update: async () => DEFAULT_SETTINGS,
        remember: async () => DEFAULT_SETTINGS
      },
      auth: {
        state: () => ({ status: 'signedOut' }),
        signIn: async () => {},
        cancelSignIn: () => {},
        signOut: async () => {}
      },
      miner: {
        view: () => ({ status: 'stopped', wanted: [], channels: [], campaigns: [] }),
        reload: () => {},
        selectChannel: () => {},
        checkLink: () => {},
        retryClaim: async () => ({ claimed: false }),
        campaignChannels: async () => [],
        searchGames: async (query) => [{ id: '1', name: query.toUpperCase() }],
        apiCalls: () => [],
        checkApi: async () => [],
        history: () => ({ runningAtStart: 0, entries: [] }),
        pastCampaigns: () => [],
        collected: () => []
      },
      kick: {
        auth: {
          state: () => ({ status: 'signedOut' }),
          signIn: async () => {},
          cancelSignIn: () => {},
          signOut: async () => {}
        },
        open: () => {},
        view: () => ({ status: 'stopped', wanted: [], channels: [], campaigns: [] }),
        selectChannel: () => {},
        reload: () => {},
        checkLink: () => {},
        retryClaim: async () => ({ claimed: false }),
        campaignChannels: async () => [],
        searchGames: async (query) => [{ id: '2', name: query }],
        history: () => ({ runningAtStart: 0, entries: [] }),
        pastCampaigns: () => [],
        collected: () => []
      },
      itemViews: { list: () => [], saveSheet: async () => false },
      steam: { view: () => NO_STEAM },
      steamConnect,
      gamePlatforms: { find: async (names) => names.map((game) => ({ game, kick: true })) },
      apiIssues: {
        view: () => ({ issues: [], errors: 0, warnings: 0, logFile: 'twitch-api.log' }),
        get: () => undefined,
        dismiss: () => {},
        report: () => {}
      },
      apiHealth: { view: () => ({ days: [], outages: [] }) },
      redact: (value) => value,
      quitGuard: { answer: () => false },
      networkTest: async () => ({ twitch: { ok: false }, kick: { ok: false } }),
      signInWindows: { twitch: () => false, kick: () => false },
      kickIssues: {
        log: {
          view: () => ({ issues: [], errors: 0, warnings: 0, logFile: 'kick-api.log' }),
          get: () => undefined,
          dismiss: () => {}
        },
        health: { view: () => ({ days: [], outages: [] }) },
        calls: { names: () => [], run: async () => [] },
        redact: (value) => value
      },
      steamLookup: { find: async () => [] },
      updates: {
        view: () => UNSUPPORTED,
        check: async () => UNSUPPORTED,
        download: async () => UNSUPPORTED,
        cancelDownload: () => UNSUPPORTED,
        install: () => false,
        dismiss: () => UNSUPPORTED,
        skip: async () => UNSUPPORTED
      }
    }),
    ...overrides
  }
  const logger = silentLogger()
  const route = createInvokeRouter({
    handlers,
    isTrustedSender: (url) => url.startsWith('app://renderer/'),
    logger
  })
  return { route, openExternal, logger }
}

describe('invoke router', () => {
  it('serves the Steam channels and checks what is asked about', async () => {
    const { route } = setup()
    for (const channel of [
      'steam:get',
      'steam:disconnect',
      'steam:connect',
      'steam:checkAgain',
      'steam:cancel'
    ] as const) {
      expect(await route(channel, undefined, TRUSTED)).toEqual({ ok: true, value: NO_STEAM })
    }
    expect(steamConnect.connect).toHaveBeenCalledOnce()
    expect(steamConnect.checkAgain).toHaveBeenCalledOnce()
    expect(steamConnect.cancel).toHaveBeenCalledOnce()
    expect(steamConnect.disconnect).toHaveBeenCalledOnce()
    expect(await route('steam:platforms', { games: [' Rust '] }, TRUSTED)).toEqual({
      ok: true,
      value: [{ game: 'Rust', kick: true }]
    })
    for (const games of [[], Array.from({ length: 21 }, () => 'Rust'), ['  ']]) {
      expect(await route('steam:platforms', { games }, TRUSTED)).toMatchObject({ ok: false })
    }
  })

  it('runs the handler for a valid request', async () => {
    const { route, openExternal } = setup()
    expect(await route('app:getInfo', undefined, TRUSTED)).toEqual({
      ok: true,
      value: { name: 'Stream Drop Collector', version: '1.2.3', platform: 'win32' }
    })
    expect(await route('shell:openExternal', { url: 'https://www.twitch.tv/' }, TRUSTED)).toEqual({
      ok: true,
      value: { opened: true }
    })
    expect(openExternal).toHaveBeenCalledWith('https://www.twitch.tv/')
  })

  it.each([
    ['a non-https URL', { url: 'file:///C:/Windows/System32/calc.exe' }],
    ['a javascript: URL', { url: 'javascript:alert(1)' }],
    ['a number instead of a URL', { url: 42 }],
    ['a missing field', {}],
    ['no payload', undefined]
  ])('rejects %s before the handler runs', async (_name, payload) => {
    const { route, openExternal } = setup()
    const result = await route('shell:openExternal', payload, TRUSTED)
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } })
    if (!result.ok) expect(result.error.issues).not.toHaveLength(0)
    expect(openExternal).not.toHaveBeenCalled()
  })

  it('trims a game search and rejects an empty or very long one', async () => {
    const { route } = setup()
    expect(await route('games:search', { query: '  rob run ' }, TRUSTED)).toEqual({
      ok: true,
      value: [{ id: '1', name: 'ROB RUN' }]
    })
    for (const query of ['   ', 'x'.repeat(101)]) {
      expect(await route('games:search', { query }, TRUSTED)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' }
      })
    }
  })

  it('rejects input on a channel that takes none', async () => {
    const { route } = setup()
    expect(await route('app:getInfo', { sneaky: true }, TRUSTED)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' }
    })
  })

  it.each([
    ['another origin', 'https://evil.example/'],
    ['a different custom scheme', 'evil://renderer/index.html'],
    ['a destroyed frame', undefined]
  ])('rejects senders from %s', async (_name, senderUrl) => {
    const { route, openExternal } = setup()
    const result = await route('shell:openExternal', { url: 'https://www.twitch.tv/' }, senderUrl)
    expect(result).toMatchObject({ ok: false, error: { code: 'FORBIDDEN_SENDER' } })
    expect(openExternal).not.toHaveBeenCalled()
  })

  it.each(['shell:runCommand', '__proto__', 'constructor'])(
    'rejects the unknown channel %s',
    async (channel) => {
      const { route } = setup()
      expect(await route(channel, undefined, TRUSTED)).toMatchObject({
        ok: false,
        error: { code: 'UNKNOWN_CHANNEL' }
      })
    }
  )

  it('hides handler errors from the renderer and logs them', async () => {
    const { route, logger } = setup({
      'app:getInfo': () => {
        throw new Error('secret internal detail')
      }
    })
    const result = await route('app:getInfo', undefined, TRUSTED)
    expect(result).toEqual({
      ok: false,
      error: { code: 'HANDLER_FAILED', message: 'The request failed' }
    })
    expect(logger.error).toHaveBeenCalled()
  })

  it('rejects handler output that breaks the contract', async () => {
    const { route } = setup({
      'app:getInfo': () => ({ name: 'x' }) as unknown as ReturnType<InvokeHandlers['app:getInfo']>
    })
    expect(await route('app:getInfo', undefined, TRUSTED)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_OUTPUT' }
    })
  })
})

describe('mini player calls', () => {
  it('takes a height, a size and keep on top, and refuses anything else', async () => {
    const { route } = setup()
    const call = (channel: string, input: unknown): ReturnType<typeof route> =>
      route(channel, input, TRUSTED)
    expect(await call('miniPlayer:resize', { height: 246 })).toEqual({
      ok: true,
      value: { resized: true }
    })
    expect((await call('miniPlayer:change', { onTop: false })).ok).toBe(true)
    expect((await call('miniPlayer:drag', { dragging: true })).ok).toBe(true)
    for (const [channel, input] of [
      ['miniPlayer:resize', { height: -5 }],
      ['miniPlayer:resize', { height: 246, width: 2000 }],
      ['miniPlayer:change', { x: 0 }],
      ['miniPlayer:drag', { dragging: 'yes' }],
      ['miniPlayer:toggle', { force: true }]
    ] as const) {
      expect(await call(channel, input)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' }
      })
    }
    expect(await route('miniPlayer:toggle', undefined, 'https://example.com')).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN_SENDER' }
    })
  })
})
