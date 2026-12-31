// Watching a Kick channel: the website keeps a viewer socket open and reports the livestream it
// shows every couple of minutes. No video is loaded.
import { AbortError, createBackoff, type Logger, type Scheduler } from '@tdc/kernel'
import type { WebSocketLike } from '../pubsub'
import type { KickClient, KickEndpoints } from './client'

const HANDSHAKE_EVERY_MS = 15_000
const PING_EVERY_MS = 30_000
const DEFAULT_INTERVAL_S = 120
const OPEN_TIMEOUT_MS = 20_000

export interface KickViewerTarget {
  slug: string
  channelId: string
  livestreamId: string
}

export interface KickViewer {
  /** Watch this livestream from now on; undefined stops. */
  watch(target: KickViewerTarget | undefined): void
  /** Whether the socket is open and reporting. */
  connected(): boolean
  /** How many times a connection was lost, or didn't open. */
  interruptions(): number
  stop(): Promise<void>
}

/** Kick's IDs are numbers in its messages. */
const numeric = (id: string): number | string => (/^\d{1,15}$/.test(id) ? Number(id) : id)

export function createKickViewer(deps: {
  client: Pick<KickClient, 'viewerToken' | 'watchInterval'>
  endpoints: KickEndpoints
  connect: (url: string) => WebSocketLike
  scheduler: Scheduler
  logger: Logger
}): KickViewer {
  const { client, endpoints, connect, scheduler, logger } = deps
  let target: KickViewerTarget | undefined
  let control: AbortController | undefined
  let loop: Promise<void> = Promise.resolve()
  let open = false
  let interruptions = 0

  const session = async (
    watching: KickViewerTarget,
    signal: AbortSignal,
    onOpen: () => void
  ): Promise<void> => {
    const seconds = await client.watchInterval(signal).catch((error: unknown) => {
      if (signal.aborted) throw error
      return DEFAULT_INTERVAL_S
    })
    const watchEveryMs = Math.min(300, Math.max(30, seconds)) * 1000
    const token = await client.viewerToken(signal)
    signal.throwIfAborted()
    const url = new URL('/viewer/v1/connect', endpoints.sockets.replace(/^http/, 'ws'))
    url.searchParams.set('token', token)
    const socket = connect(url.href)
    const ended = new AbortController()
    const inSession = AbortSignal.any([signal, ended.signal])
    const send = (message: unknown): void => socket.send(JSON.stringify(message))
    const every = async (ms: number, task: () => void): Promise<void> => {
      for (;;) {
        task()
        await scheduler.sleep(ms, inSession)
      }
    }
    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = AbortSignal.timeout(OPEN_TIMEOUT_MS)
        const fail = (): void => reject(new Error('The viewer connection did not open'))
        socket.addEventListener('open', () => resolve())
        socket.addEventListener('error', fail)
        socket.addEventListener('close', () => {
          ended.abort()
          fail()
        })
        signal.addEventListener('abort', fail, { once: true })
        timeout.addEventListener('abort', fail, { once: true })
      })
      open = true
      onOpen()
      logger.debug('Viewer connected', { channel: watching.slug })
      const channelId = numeric(watching.channelId)
      const parts = [
        every(HANDSHAKE_EVERY_MS, () =>
          send({ type: 'channel_handshake', data: { message: { channelId } } })
        ),
        every(PING_EVERY_MS, () => send({ type: 'ping' })),
        every(watchEveryMs, () =>
          send({
            type: 'user_event',
            data: {
              message: {
                name: 'tracking.user.watch.livestream',
                channel_id: channelId,
                livestream_id: numeric(watching.livestreamId)
              }
            }
          })
        )
      ]
      try {
        await Promise.race(parts)
      } finally {
        ended.abort()
        await Promise.allSettled(parts)
      }
    } finally {
      open = false
      socket.close()
    }
  }

  const run = async (watching: KickViewerTarget, signal: AbortSignal): Promise<void> => {
    const backoff = createBackoff({ maxMs: 2 * 60_000 })
    while (!signal.aborted) {
      try {
        await session(watching, signal, backoff.reset)
      } catch (error) {
        if (signal.aborted) return
        interruptions++
        // The token is part of the address, so only the error's own message is logged.
        logger.warn('The viewer connection ended; reconnecting', {
          channel: watching.slug,
          error: error instanceof AbortError ? 'closed' : String(error)
        })
      }
      try {
        await scheduler.sleep(backoff.next(), signal)
      } catch {
        return
      }
    }
  }

  return {
    watch(next) {
      if (next?.channelId === target?.channelId && next?.livestreamId === target?.livestreamId) {
        return
      }
      target = next
      control?.abort()
      control = undefined
      if (!next) return
      const own = new AbortController()
      control = own
      logger.info('Watching', { channel: next.slug })
      // One livestream at a time: the previous connection closes first.
      loop = loop.then(() => run(next, own.signal))
    },
    connected: () => open,
    interruptions: () => interruptions,
    async stop() {
      target = undefined
      control?.abort()
      control = undefined
      await loop
    }
  }
}
