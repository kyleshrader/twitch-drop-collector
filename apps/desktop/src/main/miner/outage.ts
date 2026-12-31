// Twitch answering with server errors. The HTTP client keeps retrying such a request, so the miner
// never sees it fail; this notices, so the app can still say Twitch isn't answering.
import type { ApiMonitor } from '@tdc/api'
import { PROBLEM_AFTER_TRIES } from '@tdc/core'
import type { MinerView } from '@tdc/ipc-contract'
import type { Clock } from '@tdc/kernel'

/** Longer than the HTTP client ever waits between tries: a request this quiet was given up. */
const GIVEN_UP_MS = 5 * 60_000

export interface OutageWatch {
  /** `monitor`, watched on the way through. */
  monitor: ApiMonitor
  /** Some request has had several server errors in a row and no answer yet. */
  problem(): MinerView['problem']
  clear(): void
}

export function createOutageWatch(deps: {
  monitor?: ApiMonitor | undefined
  clock: Clock
  /** False while there's no connection, so failures then aren't counted. */
  online: () => boolean
  onChange: () => void
}): OutageWatch {
  const { monitor, clock, online, onChange } = deps
  const failing = new Map<string, { since: Date; at: Date; tries: number; reason: string }>()

  const problem = (): MinerView['problem'] => {
    const live = clock.now().getTime() - GIVEN_UP_MS
    const bad = [...failing.values()].filter(
      (f) => f.tries >= PROBLEM_AFTER_TRIES && f.at.getTime() > live
    )
    const first = bad.sort((a, b) => a.since.getTime() - b.since.getTime())[0]
    return first && { since: first.since.toISOString(), message: first.reason }
  }

  return {
    problem,
    clear: () => failing.clear(),
    monitor: {
      report: (issue) => monitor?.report(issue),
      answered(endpoint) {
        monitor?.answered?.(endpoint)
        const had = problem()
        failing.delete(endpoint)
        if (had && !problem()) onChange()
      },
      failed(failure) {
        monitor?.failed?.(failure)
        // Errors in an answer are counted by the miner itself.
        if (!failure.reason.startsWith('HTTP 5') || !online()) return
        const before = failing.get(failure.endpoint)
        const tries = (before?.tries ?? 0) + 1
        failing.set(failure.endpoint, {
          since: before?.since ?? clock.now(),
          at: clock.now(),
          tries,
          reason: failure.reason
        })
        if (tries === PROBLEM_AFTER_TRIES) onChange()
      }
    }
  }
}
