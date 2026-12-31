import { describe, expect, it, vi } from 'vitest'
import { createNetworkTest } from './network-test'

const sites = { twitch: 'https://twitch.test', kick: 'https://kick.test' }

describe('Test connection', () => {
  it('asks each site once through the given proxy', async () => {
    const fetch = vi.fn(async (url: string) =>
      url === sites.kick ? Promise.reject(new Error('down')) : new Response(null, { status: 403 })
    )
    const applyProxy = vi.fn(async () => undefined)
    let at = 0
    const test = createNetworkTest({ fetch, applyProxy, sites, now: () => (at += 100) })
    const result = await test({ proxy: 'http://proxy.test:8080', connectionQuality: 1 })
    expect(applyProxy).toHaveBeenCalledWith('http://proxy.test:8080')
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(result).toMatchObject({ twitch: { ok: true }, kick: { ok: false } })
    expect(result.twitch.ms).toBeGreaterThan(0)
  })

  it('answers no for both when the proxy cannot be used', async () => {
    const fetch = vi.fn()
    const test = createNetworkTest({
      fetch,
      applyProxy: async () => Promise.reject(new Error('bad')),
      sites,
      now: () => 0
    })
    expect(await test({ proxy: '', connectionQuality: 1 })).toEqual({
      twitch: { ok: false },
      kick: { ok: false }
    })
    expect(fetch).not.toHaveBeenCalled()
  })
})
