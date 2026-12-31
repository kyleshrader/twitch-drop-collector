import type { Logger } from '@tdc/kernel'
import { describe, expect, it, vi } from 'vitest'
import { comparableName, createSteamLookup, LOOKUP_KEPT_MS } from './lookup'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function setup(items: Record<string, { id: number; name: string; type?: string }[]>) {
  const fetch = vi.fn(async (address: string) => {
    const url = new URL(address)
    if (url.pathname === '/api/storesearch/') {
      return json({ items: items[url.searchParams.get('term')!] ?? [] })
    }
    const id = url.searchParams.get('appids')!
    return json({ [id]: { success: true, data: { short_description: 'Hunt &amp; survive' } } })
  })
  let now = 0
  let data: unknown
  const store = { read: async () => data, write: async (next: unknown) => void (data = next) }
  const make = () =>
    createSteamLookup({
      fetch,
      store: 'https://store.test',
      cache: store,
      clock: { now: () => new Date(now) },
      logger: { warn: vi.fn() } as unknown as Logger,
      sleep: async () => undefined
    })
  return { lookup: make(), make, fetch, later: (ms: number) => (now += ms) }
}

describe('looking a game up on Steam', () => {
  it('compares names without case, punctuation or trademarks', () => {
    expect(comparableName('Tom Clancy’s Rainbow Six® Siege')).toBe(
      comparableName('tom clancys rainbow six siege')
    )
    expect(comparableName('NARAKA: BLADEPOINT™')).toBe('naraka bladepoint')
  })

  it('is exact only for one result with the same name', async () => {
    const { lookup, fetch } = setup({
      Rust: [
        { id: 1, name: 'RUST', type: 'app' },
        { id: 2, name: 'Rust Soundtrack', type: 'app' }
      ],
      Doom: [
        { id: 3, name: 'DOOM' },
        { id: 4, name: 'Doom' }
      ],
      Palia: [{ id: 5, name: 'Palia Friends' }]
    })
    expect(await lookup.find(['Rust', 'Doom', 'Palia', 'Nothing'])).toEqual([
      { game: 'Rust', result: 'exact', appId: 1, description: 'Hunt & survive' },
      { game: 'Doom', result: 'unsure' },
      { game: 'Palia', result: 'unsure' },
      { game: 'Nothing', result: 'none' }
    ])
    // The description is asked for the exact match only.
    expect(fetch).toHaveBeenCalledTimes(5)
  })

  it('keeps an answer for 30 days, also over a restart', async () => {
    const { lookup, make, fetch, later } = setup({ Rust: [] })
    await lookup.find(['Rust'])
    later(LOOKUP_KEPT_MS - 1)
    await make().find(['Rust'])
    expect(fetch).toHaveBeenCalledTimes(1)
    later(1)
    await make().find(['Rust'])
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('leaves out what Steam could not be asked, and stops after "slow down"', async () => {
    const { lookup, fetch } = setup({})
    fetch.mockResolvedValueOnce(json({}, 429))
    expect(await lookup.find(['A', 'B'])).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
