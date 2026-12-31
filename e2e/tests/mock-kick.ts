// A stand-in for Kick: the website, its API and the viewer socket on one origin. Its shapes follow
// the public answers seen live on 2026-12-27; the signed-in ones (progress, claims, the viewer
// socket) follow open-source clients and haven't been checked against a real account.
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocketServer } from 'ws'

export const KICK_TOKEN = 'e2e|kicktoken'

export interface MockKick {
  url: string
  /** Paths asked for, in order. */
  requests: string[]
  /** Watched minutes in the Rust campaign. */
  minutes: number
  claims: { campaign_id: string; reward_id: string }[]
  /** Viewer messages about watching a livestream. */
  watched: { channel_id: number; livestream_id: number }[]
  close(): Promise<void>
}

const day = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString()
const RUST = { id: 13, name: 'Rust', slug: 'rust', image_url: null as string | null }
/** Categories without campaigns, for searches. */
const KICK_GAMES = [{ id: 1773, name: 'Guild Quest', slug: 'guild-quest' }]
const CAMPAIGNS = [
  {
    id: 'KRUST',
    name: 'Rustmas on Kick',
    status: 'active',
    starts_at: day(-2),
    ends_at: day(4),
    connect_url: 'https://kick.facepunch.com',
    category: RUST,
    channels: [],
    rewards: [
      { id: 'KNIFE', name: 'Cookie Knife', required_units: 60, in_app_reward_type: 'none' },
      { id: 'BED', name: 'Gift Bed', required_units: 120, in_app_reward_type: 'none' }
    ]
  },
  {
    id: 'KOLD',
    name: 'An ended campaign',
    status: 'expired',
    starts_at: day(-30),
    ends_at: day(-20),
    category: { id: 99, name: 'Some Ended Game', slug: 'ended' },
    channels: [],
    rewards: [{ id: 'OLD', name: 'Old', required_units: 60 }]
  }
]

export type MockKickCampaign = Omit<(typeof CAMPAIGNS)[number], 'connect_url' | 'category'> & {
  category: Omit<typeof RUST, 'image_url'> & { image_url?: string | null }
}

/**
 * `rustArt`: a picture for Rust, which has none by default so tests load nothing. `more`:
 * campaigns besides the usual two, with the account linked and nobody live.
 */
export async function startMockKick(
  rustArt: string | null = null,
  more: readonly MockKickCampaign[] = []
): Promise<MockKick> {
  RUST.image_url = rustArt
  const kick: MockKick = {
    url: '',
    requests: [],
    minutes: 10,
    claims: [],
    watched: [],
    close: async () => {}
  }
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', kick.url)
    kick.requests.push(url.pathname)
    const json = (body: unknown, status = 200): void => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    const signedIn = request.headers.authorization === `Bearer ${KICK_TOKEN}`
    if (url.pathname === '/login') {
      // Like Kick's: the homepage, with the form in a dialog behind a button narrow windows hide.
      // The button does nothing at first. Once the form is open, this one signs in by itself.
      response.writeHead(200, { 'content-type': 'text/html' })
      return response.end(`<h1>Top live categories</h1>
        <button data-testid="login" style="display:none">Log in</button>
        <script>setTimeout(() => {
          document.querySelector('button').onclick = () => {
            document.body.insertAdjacentHTML('beforeend',
              '<div role="dialog"><input type="password"></div>')
            setTimeout(() => fetch('/mock-sign-in'), 300)
          }
        }, 400)</script>`)
    }
    if (url.pathname === '/mock-sign-in') {
      response.writeHead(204, {
        'set-cookie': `session_token=${encodeURIComponent(KICK_TOKEN)}; Path=/`
      })
      return response.end()
    }
    if (url.pathname === '/api/v1/drops/campaigns') return json({ data: [...CAMPAIGNS, ...more] })
    if (url.pathname === '/api/search') {
      const word = (url.searchParams.get('searched_word') ?? '').toLowerCase()
      if (word.length < 3) return json({ message: 'Too short' }, 400)
      const categories = [RUST, ...KICK_GAMES]
        .filter((c) => c.name.toLowerCase().includes(word))
        .map(({ id, name, slug }) => ({ id, name, slug, viewers: 0, banner: null }))
      return json({ channels: [], categories, livestreams: { tags: [] } })
    }
    if (url.pathname === '/api/v1/livestreams') {
      const wanted = more.some((c) => url.search.includes(String(c.category.id)))
      if (wanted) return json({ data: { livestreams: [], pagination: {} } })
      const channel = { id: 501, slug: 'rustykick', username: 'RustyKick' }
      return json({
        data: {
          livestreams: [{ id: 'x', title: 'Drops on', viewer_count: 42, channel, category: RUST }],
          pagination: {}
        }
      })
    }
    if (url.pathname === '/api/v2/channels/rustykick') {
      return json({
        id: 501,
        slug: 'rustykick',
        user: { username: 'RustyKick' },
        livestream: { id: 9001, is_live: true, viewer_count: 42, categories: [RUST] }
      })
    }
    if (url.pathname === '/api/internal/settings/global') {
      return json({ events: { 'tracking.user.watch.livestream': { interval: 120 } } })
    }
    if (url.pathname === '/api/v1/user') {
      return json(signedIn ? { id: 7, username: 'kickuser' } : {})
    }
    if (!signedIn) return json({ message: 'Forbidden' }, 403)
    if (url.pathname === '/viewer/v1/token') return json({ data: { token: 'viewer' } })
    if (url.pathname === '/api/v1/drops/progress') {
      const reward = (id: string, required: number) => ({
        id,
        progress: Math.min(1, kick.minutes / required),
        claimed: kick.claims.some((c) => c.reward_id === id)
      })
      return json({
        data: [
          {
            id: 'KRUST',
            progress_units: kick.minutes,
            user_app_connected: true,
            rewards: [reward('KNIFE', 60), reward('BED', 120)]
          },
          ...more.map((c) => ({
            id: c.id,
            progress_units: 0,
            user_app_connected: true,
            rewards: c.rewards.map((r) => ({ id: r.id, progress: 0, claimed: false }))
          }))
        ]
      })
    }
    if (url.pathname === '/api/v1/drops/claim' && request.method === 'POST') {
      let body = ''
      request.on('data', (chunk) => (body += chunk))
      request.on('end', () => {
        kick.claims.push(JSON.parse(body))
        json({ message: 'Success' })
      })
      return
    }
    json({ message: 'Not found' }, 404)
  })
  const sockets = new WebSocketServer({ server, path: '/viewer/v1/connect' })
  sockets.on('connection', (socket) =>
    socket.on('message', (data) => {
      const message = JSON.parse(String(data))
      if (message.type === 'user_event') kick.watched.push(message.data.message)
    })
  )
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  kick.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  kick.close = async () => {
    for (const socket of sockets.clients) socket.terminate()
    sockets.close()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
  return kick
}
