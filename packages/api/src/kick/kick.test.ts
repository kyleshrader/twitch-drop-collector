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

  describe('asking whether there is a category', () => {
    const asked = (requests: HttpRequest[]): string[] =>
      requests.map((r) => r.url.replace('https://k.test', ''))
    const missing = {
      status: 404,
      body: { message: 'No query results for model [App\\Models\\Subcategory].' }
    }

    it('takes the category at the name’s own address, without a session', async () => {
      const { client, requests } = setup(() => ({
        body: { id: 56, name: 'Tom Clancy’s Pokémon: GO', slug: 'x' }
      }))
      expect(await client.hasCategory('Tom Clancy’s Pokémon: GO!')).toBe(true)
      expect(asked(requests)).toEqual(['/api/v1/subcategories/tom-clancys-pokemon-go'])
      expect(requests[0]?.maxAttempts).toBe(1)
      expect(requests[0]?.headers).not.toHaveProperty('Authorization')
    })

    it.each([
      ['there is none at that address', missing],
      ['another game is there', { body: { id: 1, name: 'Warframe 2' } }]
    ])('searches when %s', async (_why, first) => {
      const { client, requests } = setup(({ url }) =>
        url.includes('/api/search')
          ? { body: { categories: [{ id: 1, name: 'WARFRAME' }] } }
          : first
      )
      expect(await client.hasCategory('Warframe')).toBe(true)
      expect(asked(requests)).toEqual([
        '/api/v1/subcategories/warframe',
        '/api/search?searched_word=Warframe'
      ])
    })

    it('says no when the search has only other games', async () => {
      const { client } = setup(({ url }) =>
        url.includes('/api/search')
          ? { body: { categories: [{ id: 1, name: 'Rustler' }] } }
          : missing
      )
      expect(await client.hasCategory('Rust')).toBe(false)
    })

    it.each([403, 429])('fails on %i rather than saying no', async (status) => {
      const { client, requests } = setup(() => ({ status, body: '<html>' }))
      await expect(client.hasCategory('Rust')).rejects.toMatchObject({ status })
      expect(requests).toHaveLength(1)
    })
  })

  describe('searching categories', () => {
    const found = (...names: (string | [string, number])[]) =>
      names.map((n, id) => {
        const [name, viewers] = typeof n === 'string' ? [n, 0] : n
        return { id, name, slug: `s${id}`, viewers, banner: { src: `https://files.k/${id}.webp` } }
      })
    const search = (answer: (word: string) => { status?: number; body: unknown }) =>
      setup(({ url }) => answer(new URL(url).searchParams.get('searched_word')!))

    it('puts the best match first and needs no session', async () => {
      const { client, requests } = search(() => ({
        body: {
          channels: [{ id: 1 }],
          categories: found(
            'Distrust',
            ['The Rusty Lake', 1],
            'Rust Mobile',
            ['Rustler', 5],
            'Rust'
          )
        }
      }))
      const games = await client.searchCategories(' rust ', 4)
      expect(games.map((g) => g.name)).toEqual(['Rust', 'Rustler', 'Rust Mobile', 'The Rusty Lake'])
      expect(games[0]).toEqual({
        id: '4',
        name: 'Rust',
        slug: 's4',
        viewers: 0,
        imageUrl: 'https://files.k/4.webp'
      })
      expect(requests[0]?.url).toBe('https://k.test/api/search?searched_word=rust')
      expect(requests[0]?.headers).not.toHaveProperty('Authorization')
    })

    it('finds a phrase whose punctuation differs by its longest word', async () => {
      const { client, requests } = search((word) => ({
        body: {
          categories: word === 'Reforged' ? found('Warcraft: Reforged', 'Guild Wars: Reforged') : []
        }
      }))
      const games = await client.searchCategories('Guild wars Reforged', 10)
      expect(games.map((g) => g.name)).toEqual(['Guild Wars: Reforged'])
      expect(requests).toHaveLength(2)
    })

    it('asks nothing under three letters, and once when Kick has an error', async () => {
      const { client, requests } = search(() => ({ status: 500, body: '' }))
      expect(await client.searchCategories('ru', 10)).toEqual([])
      expect(requests).toHaveLength(0)
      await expect(client.searchCategories('the', 10)).rejects.toBeInstanceOf(KickError)
      expect(requests.map((r) => r.maxAttempts)).toEqual([1])
    })
  })

  it('sends the session only with signed-in requests, and fails without one', async () => {
    const { client, requests, signOut } = setup(() => ({ body: { data: [] } }))
    await client.progress()
    expect(requests[0]?.headers?.['Authorization']).toBe('Bearer secret')
    signOut()
    await expect(client.progress()).rejects.toBeInstanceOf(KickSessionError)
    expect(requests).toHaveLength(1)
  })

  it('says whether the progress it got was the whole of it', async () => {
    const read = (body: unknown) => setup(() => ({ body })).client.progress()
    const known = { id: 'C1', progress_units: 5 }
    expect(await read({ data: [known] })).toEqual({ list: [known], complete: true })
    expect(await read({ data: null })).toEqual({ list: [], complete: true })
    expect(await read({ data: [known, { id: 'C2', progress_units: 'odd' }] })).toEqual({
      list: [known],
      complete: false
    })
    expect(await read({})).toEqual({ list: [], complete: false })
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
    expect(viewer.interruptions()).toBe(0)

    // A connection that ends by itself is an interruption.
    viewer.watch({ slug: 'other', channelId: '8', livestreamId: '100' })
    await vi.waitFor(() => expect(viewer.connected()).toBe(true))
    listeners.get('close')?.()
    await vi.waitFor(() => expect(viewer.interruptions()).toBe(1))
    expect(viewer.connected()).toBe(false)
    await viewer.stop()
  })
})
