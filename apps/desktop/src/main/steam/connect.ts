// Signing in to Steam through the games-list service: the user's own browser goes to the service,
// Steam sends it back there, and the service sends it to a one-time address on this computer with
// a ticket. The app trades the ticket for the list of games. The ticket, verifier, state and the
// account's name are never logged, and only the name and games are ever saved.
import { createHash, timingSafeEqual } from 'node:crypto'
import type { createServer, IncomingMessage, Server, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { z } from 'zod'
import type { FetchLike } from '@tdc/api'
import type { SteamView } from '@tdc/ipc-contract'
import type { Clock, Logger, Scheduler } from '@tdc/kernel'
import type { SteamLibrary } from './steam-library'

/** How long the browser has to come back. */
export const SIGN_IN_MS = 5 * 60_000
export const REQUEST_MS = 15_000
export const MAX_ANSWER_BYTES = 8 * 1024 * 1024
/** A ticket is good for an hour; a little less, so it isn't sent as it runs out. */
const TICKET_MS = 59 * 60_000
/** The wait when the service says it's busy without saying for how long. */
const BUSY_SECONDS = 60
const DONE_PAGE = 'You can close this tab and go back to Stream Drop Collector.\n'
const PAGE_HEADERS = {
  'content-type': 'text/plain; charset=utf-8',
  'cache-control': 'no-store',
  'content-security-policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  connection: 'close'
}

const Ticket = z
  .string()
  .max(2048)
  .regex(/^[\w-]+\.[\w-]+$/)
const Game = z.object({
  appId: z.number().int().positive(),
  name: z.string().max(1000),
  minutes: z.number().nonnegative()
})
const Answer = z.union([
  z.object({ private: z.literal(true) }),
  z.object({ name: z.string().max(200), games: z.array(Game).max(100_000) })
])

export interface SteamConnect {
  /** Opens the browser to sign in, replacing any attempt under way. */
  connect(): Promise<void>
  /** Asks for the games again, signing in again if the ticket has run out. */
  checkAgain(): Promise<void>
  cancel(): void
  /** Ends any attempt, forgets the ticket and the account. */
  disconnect(): Promise<SteamView>
  /** For quitting. */
  close(): void
}

interface Attempt {
  /** Aborted when this attempt is over or replaced. */
  over: AbortController
  server?: Server
}

interface Held {
  ticket: string
  verifier: string
  until: number
}

const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** The body as text, or an error past `max` bytes. */
async function readCapped(response: Response, max: number): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > max) throw new Error('The answer is too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function createSteamConnect(deps: {
  /** The service's address, e.g. https://example.com. */
  service: string
  appVersion: string
  library: Pick<SteamLibrary, 'view' | 'save' | 'disconnect' | 'setConnecting'>
  createServer: typeof createServer
  fetch: FetchLike
  openExternal(url: string): Promise<void>
  focusWindow(): void
  clock: Clock
  scheduler: Scheduler
  random(bytes: number): Buffer
  logger: Logger
}): SteamConnect {
  const { library, clock, scheduler, logger } = deps
  let current: Attempt | undefined
  let held: Held | undefined
  let closed = false

  const stop = (server: Server | undefined): void => {
    server?.close()
    server?.closeAllConnections()
  }
  /** Ends the attempt under way, if any. */
  const end = (): void => {
    current?.over.abort()
    stop(current?.server)
    current = undefined
  }
  const start = (): Attempt => {
    end()
    current = { over: new AbortController() }
    return current
  }
  const finish = (status: 'idle' | 'cancelled' | 'refused' | 'failed'): void => {
    end()
    library.setConnecting({ status })
  }
  const busy = (seconds: number): void => {
    end()
    const retryAt = new Date(clock.now().getTime() + seconds * 1000).toISOString()
    library.setConnecting({ status: 'busy', retryAt })
  }
  /** Still waiting out what the service asked. */
  const waiting = (): boolean => {
    const { status, retryAt } = library.view().connecting
    return status === 'busy' && retryAt !== undefined && Date.parse(retryAt) > clock.now().getTime()
  }

  /** Asks the service for the games. `again` is a check after the list was private. */
  async function read(attempt: Attempt, asked: Held, again: boolean): Promise<void> {
    library.setConnecting({ status: 'reading' })
    const request = new AbortController()
    const signal = AbortSignal.any([attempt.over.signal, request.signal])
    const done = new AbortController()
    scheduler.sleep(REQUEST_MS, done.signal).then(
      () => request.abort(),
      () => undefined
    )
    let status: number | undefined
    try {
      const response = await deps.fetch(new URL('/api/games', deps.service).href, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-app-version': deps.appVersion },
        body: JSON.stringify({ ticket: asked.ticket, verifier: asked.verifier }),
        signal
      })
      status = response.status
      if (current !== attempt) return
      if (status === 429) {
        const after = Number(response.headers.get('retry-after'))
        return busy(after > 0 ? Math.min(Math.ceil(after), 86_400) : BUSY_SECONDS)
      }
      if (status === 401 && again) return await signIn()
      if (status !== 200) throw new Error('Refused')
      const answer = Answer.parse(JSON.parse(await readCapped(response, MAX_ANSWER_BYTES)))
      if (current !== attempt) return
      if ('private' in answer) {
        end()
        held = asked
        library.setConnecting({ status: 'private' })
        return
      }
      await library.save({
        name: answer.name,
        games: answer.games,
        readAt: clock.now().toISOString()
      })
      if (current !== attempt) return
      logger.info('Steam games read', { games: answer.games.length })
      finish('idle')
    } catch {
      if (current !== attempt) return
      // Not the error itself: it could quote the answer.
      logger.warn('Reading the Steam games failed', { status })
      finish('failed')
    } finally {
      done.abort()
    }
  }

  async function signIn(): Promise<void> {
    if (closed || waiting()) return
    held = undefined
    const attempt = start()
    library.setConnecting({ status: 'browser' })
    const verifier = deps.random(32).toString('base64url')
    const state = deps.random(16).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    let port = 0

    const answer = (request: IncomingMessage, response: ServerResponse): void => {
      const url = request.url ?? ''
      const query = new URLSearchParams(url.startsWith('/steam?') ? url.slice(7) : '')
      const ticket = Ticket.safeParse(query.get('ticket'))
      const error = query.get('error')
      const known = ['cancelled', 'failed', 'unreachable', 'busy'].includes(error ?? '')
      if (
        current !== attempt ||
        attempt.server === undefined ||
        request.method !== 'GET' ||
        request.headers.host !== `127.0.0.1:${port}` ||
        !same(query.get('state') ?? '', state) ||
        (error === null ? !ticket.success : !known)
      ) {
        response.writeHead(404, PAGE_HEADERS).end()
        return
      }
      // Only this once: stop listening, and let the page reach the browser first.
      const server = attempt.server
      delete attempt.server
      server.close()
      response.on('close', () => server.closeAllConnections())
      response.writeHead(200, PAGE_HEADERS).end(DONE_PAGE)
      deps.focusWindow()
      if (error === 'busy') busy(BUSY_SECONDS)
      else if (error === 'cancelled') finish('cancelled')
      // The service's word for a sign-in Steam didn't confirm.
      else if (error === 'failed') finish('refused')
      else if (error !== null) finish('failed')
      else {
        const until = clock.now().getTime() + TICKET_MS
        void read(attempt, { ticket: ticket.data!, verifier, until }, false)
      }
    }

    try {
      const server = deps.createServer(answer)
      attempt.server = server
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(0, '127.0.0.1', resolve)
      })
      if (current !== attempt) return stop(server)
      port = (server.address() as AddressInfo).port
      scheduler.sleep(SIGN_IN_MS, attempt.over.signal).then(
        () => {
          // Once the browser has come back, reading has its own time limit.
          if (current === attempt && attempt.server) finish('failed')
        },
        () => undefined
      )
      const start = new URL('/api/start', deps.service)
      start.search = new URLSearchParams({ port: String(port), state, challenge }).toString()
      await deps.openExternal(start.href)
    } catch {
      if (current !== attempt) return
      logger.warn('Starting the Steam sign-in failed')
      finish('failed')
    }
  }

  return {
    connect: signIn,
    async checkAgain() {
      if (closed || waiting() || library.view().connecting.status === 'reading') return
      if (!held || clock.now().getTime() >= held.until) return signIn()
      const asked = held
      held = undefined
      void read(start(), asked, true)
    },
    cancel() {
      held = undefined
      if (current || library.view().connecting.status === 'private') finish('cancelled')
    },
    disconnect() {
      held = undefined
      finish('idle')
      return library.disconnect()
    },
    close() {
      closed = true
      held = undefined
      end()
    }
  }
}
