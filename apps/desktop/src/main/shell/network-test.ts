// "Test connection": one small request to each site with a proxy and quality that aren't saved yet.
import type { FetchLike } from '@tdc/api'
import type { NetworkTestResult } from '@tdc/ipc-contract'
import { requestTimeoutMs } from '../adapters/network'

export function createNetworkTest(deps: {
  /** Sends through a session of its own, so the app's proxy stays as it is. */
  fetch: FetchLike
  applyProxy: (proxy: string) => Promise<void>
  sites: { twitch: string; kick: string }
  now: () => number
}): (input: { proxy: string; connectionQuality: number }) => Promise<NetworkTestResult> {
  // One at a time: they share the session whose proxy is being set.
  let queue: Promise<unknown> = Promise.resolve()

  const ask = async (url: string, timeoutMs: number): Promise<{ ok: boolean; ms?: number }> => {
    const start = deps.now()
    try {
      const response = await deps.fetch(url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(timeoutMs)
      })
      // Any answer below 500 means the site was reached (Kick may refuse a bare request).
      return response.status < 500 && response.status !== 407
        ? { ok: true, ms: Math.round(Math.max(0, deps.now() - start)) }
        : { ok: false }
    } catch {
      return { ok: false }
    }
  }

  return ({ proxy, connectionQuality }) => {
    const run = queue.then(async (): Promise<NetworkTestResult> => {
      try {
        await deps.applyProxy(proxy)
      } catch {
        return { twitch: { ok: false }, kick: { ok: false } }
      }
      const timeout = requestTimeoutMs(connectionQuality)
      const [twitch, kick] = await Promise.all([
        ask(deps.sites.twitch, timeout),
        ask(deps.sites.kick, timeout)
      ])
      return { twitch, kick }
    })
    queue = run.catch(() => undefined)
    return run
  }
}
