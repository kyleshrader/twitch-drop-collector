import { createHash } from 'node:crypto'
import { createServer, request } from 'node:http'
import type { SettingsStore } from '@tdc/config'
import type { Logger, Scheduler } from '@tdc/kernel'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSteamConnect, MAX_ANSWER_BYTES, REQUEST_MS, SIGN_IN_MS } from './connect'
import { createSteamLibrary } from './steam-library'

const TICKET = 'c2VjcmV0LXRpY2tldA.c2lnbmF0dXJl'
const GAMES = { name: 'SecretName', games: [{ appId: 1, name: 'Rust', minutes: 12 }] }

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers })

/** The redirect the browser would make, with any Host or method. */
function visit(
  url: string,
  options: { method?: string; host?: string } = {}
): Promise<{ status: number; body: string; headers: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const sent = request(
      url,
      {
        method: options.method ?? 'GET',
        agent: false,
        ...(options.host ? { headers: { host: options.host } } : {})
      },
      (response) => {
        let body = ''
        response.on('data', (chunk) => (body += String(chunk)))
        response.on('end', () =>
          resolve({ status: response.statusCode!, body, headers: response.headers })
        )
      }
    )
    sent.on('error', reject)
    sent.end()
  })
}

const closers: (() => void)[] = []
afterEach(() => closers.splice(0).forEach((close) => close()))

async function setup(saved?: unknown) {
  let file = saved
  const store: SettingsStore = {
    read: async () => file,
    write: async (data) => {
      file = data
    }
  }
  const logged: unknown[] = []
  const log = (...args: unknown[]): void => void logged.push(args)
  const logger: Logger = { error: log, warn: log, info: log, debug: log, child: () => logger }
  const library = await createSteamLibrary({ store, logger })
  let now = Date.parse('2026-12-30T12:00:00.000Z')
  const sleeps: { ms: number; fire: () => void }[] = []
  const scheduler: Scheduler = {
    sleep: (ms, signal) =>
      new Promise((resolve, reject) => {
        sleeps.push({ ms, fire: resolve })
        signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
  }
  const opened: URL[] = []
  const fetch = vi.fn(
    async (
      ...args: [url: string, init: { body?: unknown; signal?: unknown }]
    ): Promise<Response> => (args.length > 0 ? json(GAMES) : json(null))
  )
  const focusWindow = vi.fn()
  let seed = 0
  const connect = createSteamConnect({
    service: 'https://service.test',
    appVersion: '1.2.3',
    library,
    createServer,
    fetch,
    openExternal: async (url) => void opened.push(new URL(url)),
    focusWindow,
    clock: { now: () => new Date(now) },
    scheduler,
    random: (bytes) => Buffer.alloc(bytes, ++seed),
    logger
  })
  closers.push(() => connect.close())

  /** The one-time address the latest sign-in listens on. */
  const back = (query: Record<string, string> = { ticket: TICKET }, at = opened.length - 1) => {
    const start = opened[at]!.searchParams
    const params = new URLSearchParams({ state: start.get('state')!, ...query })
    return `http://127.0.0.1:${start.get('port')}/steam?${params}`
  }
  const status = () => library.view().connecting.status
  const becomes = (wanted: string) => vi.waitFor(() => expect(status()).toBe(wanted))
  return {
    connect,
    library,
    fetch,
    opened,
    back,
    status,
    becomes,
    sleeps,
    focusWindow,
    logged,
    file: () => file,
    later: (ms: number) => (now += ms)
  }
}

const OLD = {
  account: { name: 'Old', readAt: '2026-12-01T00:00:00.000Z', games: [] }
}

describe('Steam connect', () => {
  it('signs in in the browser, then saves the games', async () => {
    const t = await setup()
    await t.connect.connect()
    expect(t.status()).toBe('browser')
    const start = t.opened[0]!
    expect(start.origin + start.pathname).toBe('https://service.test/api/start')
    expect(start.searchParams.get('state')).toMatch(/^[\w-]{22}$/)
    expect(start.searchParams.get('challenge')).toMatch(/^[\w-]{43}$/)

    const page = await visit(t.back())
    expect(page.status).toBe(200)
    expect(page.body).toBe('You can close this tab and go back to Stream Drop Collector.\n')
    expect(page.headers['cache-control']).toBe('no-store')
    expect(page.headers['referrer-policy']).toBe('no-referrer')
    expect(page.headers['content-security-policy']).toContain("default-src 'none'")
    expect(t.focusWindow).toHaveBeenCalledOnce()

    await t.becomes('idle')
    const [url, init] = t.fetch.mock.calls[0]!
    expect(url).toBe('https://service.test/api/games')
    expect(init).toMatchObject({ method: 'POST', headers: { 'x-app-version': '1.2.3' } })
    const sent = JSON.parse(String(init.body)) as { ticket: string; verifier: string }
    expect(sent.ticket).toBe(TICKET)
    expect(createHash('sha256').update(sent.verifier).digest('base64url')).toBe(
      start.searchParams.get('challenge')
    )
    expect(t.file()).toEqual({ account: { ...GAMES, readAt: '2026-12-30T12:00:00.000Z' } })
  })

  it('answers 404 and changes nothing for anything but its own redirect', async () => {
    const t = await setup()
    await t.connect.connect()
    const good = t.back()
    for (const url of [
      good.replace(/state=[^&]+/, 'state=wrong'),
      good.replace(/state=[^&]+/, `state=${'A'.repeat(22)}`),
      good.replace('/steam?', '/other?'),
      good.replace(`ticket=${TICKET}`, 'ticket=<x>'),
      t.back({}),
      t.back({ error: '<script>' })
    ]) {
      expect((await visit(url)).status).toBe(404)
    }
    expect((await visit(good, { method: 'POST' })).status).toBe(404)
    expect((await visit(good, { host: 'evil.example' })).status).toBe(404)
    expect((await visit(good, { host: 'localhost:80' })).status).toBe(404)
    expect(t.status()).toBe('browser')
    expect(t.fetch).not.toHaveBeenCalled()
    expect((await visit(good)).status).toBe(200)
  })

  it('takes the redirect only once', async () => {
    const t = await setup()
    await t.connect.connect()
    const url = t.back()
    await visit(url)
    await expect(visit(url)).rejects.toThrow()
    await t.becomes('idle')
    expect(t.fetch).toHaveBeenCalledOnce()
  })

  it.each([
    ['cancelled', 'cancelled'],
    ['failed', 'refused'],
    ['unreachable', 'failed'],
    ['busy', 'busy']
  ])('takes the service’s error=%s', async (error, wanted) => {
    const t = await setup(OLD)
    await t.connect.connect()
    await visit(t.back({ error }))
    expect(t.status()).toBe(wanted)
    expect(t.library.view().account?.name).toBe('Old')
  })

  it.each([
    ['bad_request', () => json({ error: 'bad_request' }, 400)],
    ['expired', () => json({ error: 'expired' }, 401)],
    ['steam', () => json({ error: 'steam' }, 502)],
    ['failed', () => json({ error: 'failed' }, 500)],
    ['not JSON', () => new Response('<html>')],
    ['the wrong shape', () => json({ games: 'none' })],
    ['too large', () => new Response('x'.repeat(MAX_ANSWER_BYTES + 1))]
  ])('fails, keeping the account, for an answer that is %s', async (_name, answer) => {
    const t = await setup(OLD)
    t.fetch.mockImplementation(async () => answer())
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('failed')
    expect(t.library.view().account?.name).toBe('Old')
  })

  it('waits as long as the service says when busy', async () => {
    const t = await setup()
    t.fetch.mockImplementation(async () => json({ error: 'busy' }, 429, { 'retry-after': '90' }))
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('busy')
    expect(t.library.view().connecting.retryAt).toBe('2026-12-30T12:01:30.000Z')
    await t.connect.connect()
    await t.connect.checkAgain()
    expect(t.opened).toHaveLength(1)
    t.later(90_000)
    await t.connect.connect()
    expect(t.opened).toHaveLength(2)
  })

  it('gives up on the browser after five minutes', async () => {
    const t = await setup()
    await t.connect.connect()
    const url = t.back()
    t.sleeps.find((s) => s.ms === SIGN_IN_MS)!.fire()
    await t.becomes('failed')
    await expect(visit(url)).rejects.toThrow()
  })

  it('gives up on the service after its time limit', async () => {
    const t = await setup()
    t.fetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          const signal = init.signal as AbortSignal
          signal.addEventListener('abort', () => reject(new Error('aborted')))
        })
    )
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('reading')
    t.sleeps.find((s) => s.ms === REQUEST_MS)!.fire()
    await t.becomes('failed')
  })

  it('replaces a waiting attempt, and cancel ends it', async () => {
    const t = await setup()
    await t.connect.connect()
    const first = t.back()
    await t.connect.connect()
    await expect(visit(first)).rejects.toThrow()
    expect(t.status()).toBe('browser')
    const second = t.back()
    t.connect.cancel()
    expect(t.status()).toBe('cancelled')
    await expect(visit(second)).rejects.toThrow()
  })

  it('asks again with the same ticket after a private list', async () => {
    const t = await setup()
    t.fetch.mockImplementationOnce(async () => json({ private: true }))
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('private')
    expect(t.file()).toBeUndefined()
    await t.connect.checkAgain()
    await t.becomes('idle')
    expect(t.opened).toHaveLength(1)
    expect(t.fetch.mock.calls[1]![1].body).toBe(t.fetch.mock.calls[0]![1].body)
    expect(t.library.view().account?.games).toHaveLength(1)
  })

  it.each([
    ['the hour is up', false],
    ['the service says it expired', true]
  ])('signs in again on check again when %s', async (_name, refused) => {
    const t = await setup()
    t.fetch.mockImplementationOnce(async () => json({ private: true }))
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('private')
    if (refused) t.fetch.mockImplementationOnce(async () => json({ error: 'expired' }, 401))
    else t.later(60 * 60_000)
    await t.connect.checkAgain()
    await vi.waitFor(() => expect(t.opened).toHaveLength(2))
    expect(t.status()).toBe('browser')
    expect(t.fetch).toHaveBeenCalledTimes(refused ? 2 : 1)
  })

  it('saves nothing when disconnected during an attempt', async () => {
    const t = await setup(OLD)
    let answer: (response: Response) => void = () => {}
    t.fetch.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('reading')
    expect(await t.connect.disconnect()).toEqual({ connecting: { status: 'idle' } })
    answer(json(GAMES))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(t.file()).toEqual({})
    expect(t.status()).toBe('idle')
  })

  it('logs nothing secret', async () => {
    const t = await setup()
    t.fetch.mockImplementationOnce(async () => json({ private: true }))
    t.fetch.mockImplementationOnce(async () => json(GAMES))
    t.fetch.mockImplementationOnce(async () => new Response('SecretName'))
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('private')
    await t.connect.checkAgain()
    await t.becomes('idle')
    await t.connect.connect()
    await visit(t.back())
    await t.becomes('failed')
    const text = JSON.stringify(t.logged)
    const secrets = [TICKET, 'SecretName']
    for (const [i, url] of t.opened.entries()) {
      secrets.push(url.searchParams.get('state')!)
      secrets.push(JSON.parse(String(t.fetch.mock.calls[i]![1].body)).verifier as string)
    }
    for (const secret of secrets) expect(text).not.toContain(secret)
    expect(t.logged.length).toBeGreaterThan(0)
  })
})
