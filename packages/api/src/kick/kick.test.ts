import { AbortError, type Logger, type Scheduler } from '@tdc/kernel'
import { describe, expect, it, vi } from 'vitest'
import type { HttpClient, HttpRequest } from '../http'
import type { WebSocketLike } from '../pubsub'
import { createKickClient, KickError, kickImageUrl, KickSessionError } from './client'
import { createKickViewer } from './viewer'

const ENDPOINTS = { web: 'https://k.test', api: 'https://api.k.test', sockets: 'https://ws.k.test' }
const logger: Logger = {
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  child: () => logger
}

function setup(answer: (request: HttpRequest) => { status?: number; body: unknown }) {
  const requests: HttpRequest[] = []
  const http: HttpClient = {
    async request(request) {
      requests.push(request)
      const { status = 200, body } = answer(request)
      const text = typeof body === 'string' ? body : JSON.stringify(body)
      return { status, headers: new Headers(), text }
    }
  }
  let token: string | undefined = 'secret'
  const client = createKickClient({ http, endpoints: ENDPOINTS, token: () => token })
  return { client, requests, signOut: () => (token = undefined) }
}

const CAMPAIGN = {
  id: 'C1',
  name: 'Rustmas',
  status: 'active',
  starts_at: '2026-12-17T19:00:00Z',
  ends_at: '2026-12-31T19:00:00Z',
  connect_url: 'https://link.test',
  category: { id: 13, name: 'Rust', slug: 'rust', image_url: 'https://files.kick.com/r.jpg' },
  channels: [],
  organization: { logo_url: 'logo.png' },
  rewards: [{ id: 'R1', name: 'Knife', image_url: 'drops/k.png', required_units: 60 }]
}

describe('Kick client', () => {
  it('reads campaigns without the session, and skips ones it does not understand', async () => {
    const { client, requests } = setup(() => ({ body: { data: [CAMPAIGN, { id: 'odd' }] } }))
    const campaigns = await client.campaigns()
    expect(campaigns.map((c) => [c.id, c.category.id])).toEqual([['C1', '13']])
    expect(requests[0]?.headers).not.toHaveProperty('Authorization')
  })

  it('says so when nothing in the list is understood', async () => {
    const { client } = setup(() => ({ body: { data: [{ id: 'odd' }] } }))
    await expect(client.campaigns()).rejects.toThrow('unexpected format')
  })

  it('sends the session only with signed-in requests, and fails without one', async () => {
    const { client, requests, signOut } = setup(() => ({ body: { data: [] } }))
    await client.progress()
    expect(requests[0]?.headers?.['Authorization']).toBe('Bearer secret')
    signOut()
    await expect(client.progress()).rejects.toBeInstanceOf(KickSessionError)
    expect(requests).toHaveLength(1)
  })

  it('tells an ended session from a bot check and from other errors', async () => {
    const ended = setup(() => ({ status: 403, body: { message: 'Forbidden' } }))
    await expect(ended.client.progress()).rejects.toBeInstanceOf(KickSessionError)
    const blocked = setup(() => ({ status: 403, body: '<html>Just a moment…</html>' }))
    const error = await blocked.client.progress().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(KickError)
    expect(error).not.toBeInstanceOf(KickSessionError)
    const refused = setup(() => ({ status: 400, body: { message: 'Not linked' } }))
    await expect(refused.client.claim({ campaignId: 'C1', rewardId: 'R1' })).rejects.toThrow(
      'Not linked'
    )
  })

  it('treats the empty answer for a signed-out account as no session', async () => {
    const { client } = setup(() => ({ body: {} }))
    await expect(client.user()).rejects.toBeInstanceOf(KickSessionError)
  })

  it('reads further pages of live channels until it has enough', async () => {
    const live = (id: number) => ({ viewer_count: 5, channel: { id, slug: `c${id}` } })
    const { client, requests } = setup(({ url }) => {
      const page = Number(new URL(url).searchParams.get('cursor') ?? 0)
      return {
        body: {
          data: { livestreams: [live(page)], pagination: { next_cursor: String(page + 1) } }
        }
      }
    })
    const found = await client.liveChannels('13', {
      pages: 5,
      enough: (list) => list.some((c) => c.id === '2')
    })
    expect(found.map((c) => c.id)).toEqual(['0', '1', '2'])
    expect(requests).toHaveLength(3)
  })

  it('completes image paths', () => {
    expect(kickImageUrl('drops/a.png')).toBe('https://ext.cdn.kick.com/drops/a.png')
    expect(kickImageUrl('https://files.kick.com/a.png')).toBe('https://files.kick.com/a.png')
    expect(kickImageUrl(undefined)).toBeUndefined()
  })
})

describe('Kick viewer', () => {
  it('reports the livestream it watches, and closes when told to stop', async () => {
    const sent: { type: string; data?: { message: Record<string, unknown> } }[] = []
    const listeners = new Map<string, () => void>()
    const close = vi.fn()
    const connect = vi.fn((url: string): WebSocketLike => {
      void url
      queueMicrotask(() => listeners.get('open')?.())
      return {
        readyState: 1,
        send: (data) => sent.push(JSON.parse(data)),
        close,
        addEventListener: (type: string, listener: unknown) =>
          listeners.set(type, listener as () => void)
      }
    })
    const scheduler: Scheduler = {
      sleep: (_ms, signal) =>
        new Promise((_resolve, reject) => {
          if (signal?.aborted) reject(new AbortError())
          signal?.addEventListener('abort', () => reject(new AbortError()), { once: true })
        })
    }
    const viewer = createKickViewer({
      client: { viewerToken: async () => 'vt', watchInterval: async () => 120 },
      endpoints: ENDPOINTS,
      connect,
      scheduler,
      logger
    })
    viewer.watch({ slug: 'someone', channelId: '7', livestreamId: '99' })
    await vi.waitFor(() => expect(viewer.connected()).toBe(true))
    await vi.waitFor(() => expect(sent).toHaveLength(3))
    expect(connect).toHaveBeenCalledWith('wss://ws.k.test/viewer/v1/connect?token=vt')
    expect(sent.find((m) => m.type === 'user_event')?.data?.message).toEqual({
      name: 'tracking.user.watch.livestream',
      channel_id: 7,
      livestream_id: 99
    })
    await viewer.stop()
    expect(close).toHaveBeenCalled()
    expect(viewer.connected()).toBe(false)
  })
})
