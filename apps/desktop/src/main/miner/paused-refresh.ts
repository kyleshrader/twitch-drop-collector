// A platform paused by the user keeps its campaigns and queue up to date: a read every so often,
// with the miner stopped. It is only given the read, so it can't watch or claim anything.
import type { Logger, Scheduler } from '@tdc/kernel'

export const PAUSED_REFRESH_MS = 30 * 60_000
const RETRY_MS = 5 * 60_000

export interface PausedRefresh {
  /** Reads now, then every so often. Does nothing while already running. */
  start(): void
  stop(): void
  /** Read again now, while running. */
  now(): void
}

export function createPausedRefresh(deps: {
  refresh: (signal: AbortSignal) => Promise<unknown>
  scheduler: Scheduler
  logger: Logger
}): PausedRefresh {
  const { refresh, scheduler, logger } = deps
  let running: AbortController | undefined
  let wake = new AbortController()

  const run = async (stop: AbortSignal): Promise<void> => {
    while (!stop.aborted) {
      const { signal: woken } = wake
      let wait = PAUSED_REFRESH_MS
      try {
        await refresh(stop)
      } catch (error) {
        if (stop.aborted) return
        logger.warn('Refreshing the paused platform failed', { error })
        wait = RETRY_MS
      }
      await scheduler.sleep(wait, AbortSignal.any([stop, woken])).catch(() => undefined)
    }
  }

  return {
    start() {
      if (running) return
      running = new AbortController()
      void run(running.signal)
    },
    stop() {
      running?.abort()
      running = undefined
    },
    now() {
      wake.abort()
      wake = new AbortController()
    }
  }
}
