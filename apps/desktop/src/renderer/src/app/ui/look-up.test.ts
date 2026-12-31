import { describe, expect, it, vi } from 'vitest'
import { lookLinks, matchOf } from './look-up'

describe('looking a game up', () => {
  const kinds = (match: Parameters<typeof lookLinks>[1]) =>
    lookLinks('Hunt: Showdown', match).map((l) => l.kind)

  it('views an exact match, searches when unsure, and offers only trailers for none', () => {
    expect(kinds({ game: 'x', result: 'exact', appId: 10 })).toEqual(['view', 'trailers'])
    expect(kinds({ game: 'x', result: 'unsure' })).toEqual(['find', 'trailers'])
    expect(kinds(undefined)).toEqual(['find', 'trailers'])
    expect(kinds({ game: 'x', result: 'none' })).toEqual(['trailers'])
    expect(lookLinks('Hunt: Showdown', undefined)[1]?.url).toBe(
      'https://www.youtube.com/results?search_query=Hunt%3A%20Showdown%20trailer'
    )
  })

  it('asks about a page of games together, 20 at a time', async () => {
    const lookup = vi.fn(async (games: string[]) =>
      games.map((game) => ({ game, result: 'none' as const }))
    )
    const names = Array.from({ length: 21 }, (_, i) => `Game ${i}`)
    const found = await Promise.all(names.map((name) => matchOf(name, lookup)))
    expect(lookup.mock.calls.map(([games]) => games.length)).toEqual([20, 1])
    expect(found[20]).toEqual({ game: 'Game 20', result: 'none' })
  })
})
