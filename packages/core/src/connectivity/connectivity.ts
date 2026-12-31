// Whether mining can run right now: online and not asleep (docs/port-plan.md §4). The host
// supplies an online check and power events; this decides when the state changes.
import { createEmitter, type Logger, type Scheduler } from '@tdc/kernel'

export type ConnectivityState = 'online' | 'offline' | 'asleep'

export interface PowerEvents {
  on(event: 'suspend' | 'resume', listener: () => void): () => void
}

export interface Connectivity {
  state(): ConnectivityState
  onChange(listener: (state: ConnectivityState) => void): () => void
  start(): void
  stop(): void
}

export const ONLINE_CHECK_MS = 1_000
/** A hiccup shorter than this stays off the screen. */
export const OFFLINE_AFTER_MS = 5_000

export function createConnectivity(deps: {
  /** False is reliable; true only means "maybe" (Electron's net.isOnline). */
  isOnline: () => boolean
  power: PowerEvents
  scheduler: Scheduler
  logger: Logger
  checkEveryMs?: number
}): Connectivity {
  const { isOnline, power, scheduler, logger, checkEveryMs = ONLINE_CHECK_MS } = deps
  const events = createEmitter<{ change: ConnectivityState }>({
    onListenerError: (error) => logger.error('Connectivity listener failed', { error })
  })
  let asleep = false
  let current: ConnectivityState = 'online'
  /** How long there's been no connection, counted in checks. */
  let goneMs = 0
  let running: AbortController | undefined
  let offPower: (() => void)[] = []

  const update = (elapsed = 0): void => {
    const online = !asleep && isOnline()
    goneMs = asleep || online ? 0 : goneMs + elapsed
    // Just woken or just dropped: it stays as it was until the connection is gone for a while.
    const next: ConnectivityState = asleep
      ? 'asleep'
      : online
        ? 'online'
        : goneMs >= OFFLINE_AFTER_MS
          ? 'offline'
          : current
    if (next === current) return
    logger.info('Connectivity changed', { from: current, to: next })
    current = next
    events.emit('change', next)
  }

  const poll = async (signal: AbortSignal): Promise<void> => {
    while (!signal.aborted) {
      try {
        await scheduler.sleep(checkEveryMs, signal)
      } catch {
        return
      }
      update(checkEveryMs)
    }
  }

  return {
    state: () => current,
    onChange: (listener) => events.on('change', listener),
    start() {
      if (running) return
      running = new AbortController()
      offPower = [
        power.on('suspend', () => {
          asleep = true
          update()
        }),
        power.on('resume', () => {
          asleep = false
          update()
        })
      ]
      // Nothing to keep on screen at a start without a connection.
      update(OFFLINE_AFTER_MS)
      void poll(running.signal)
    },
    stop() {
      running?.abort()
      running = undefined
      offPower.forEach((off) => off())
      offPower = []
    }
  }
}
