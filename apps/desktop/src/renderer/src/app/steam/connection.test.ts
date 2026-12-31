import type { SteamView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { importReady, steamRow } from './connection'

const NOW = Date.parse('2026-12-30T12:00:00.000Z')
const view = (
  status: SteamView['connecting']['status'],
  readAt?: string,
  retryAt?: string
): SteamView => ({
  ...(readAt ? { account: { name: 'Player', readAt, games: [] } } : {}),
  connecting: { status, ...(retryAt ? { retryAt } : {}) }
})

describe('the Steam row', () => {
  it.each([
    ['idle', 'normal'],
    ['cancelled', 'normal'],
    ['browser', 'browser'],
    ['reading', 'reading'],
    ['private', 'private'],
    ['failed', 'failed']
  ] as const)('shows %s as %s', (status, kind) => {
    expect(steamRow(view(status), NOW)).toEqual({ kind })
  })

  it('counts down the wait in whole minutes, then is as usual', () => {
    const busy = view('busy', undefined, '2026-12-30T12:01:30.000Z')
    expect(steamRow(busy, NOW)).toEqual({ kind: 'busy', minutes: 2 })
    expect(steamRow(busy, NOW + 89_000)).toEqual({ kind: 'busy', minutes: 1 })
    expect(steamRow(busy, NOW + 90_000)).toEqual({ kind: 'normal' })
  })

  it('is as usual before it’s known', () => {
    expect(steamRow(undefined, NOW)).toEqual({ kind: 'normal' })
  })
})

describe('opening the import window once connected', () => {
  it('waits for a list newer than the one there was', () => {
    expect(importReady({ after: '' }, view('browser'))).toBe(false)
    expect(importReady({ after: '' }, view('idle'))).toBe(false)
    expect(importReady({ after: '' }, view('idle', 'b'))).toBe(true)
    expect(importReady({ after: 'a' }, view('idle', 'a'))).toBe(false)
    expect(importReady({ after: 'a' }, view('reading', 'b'))).toBe(false)
    expect(importReady({ after: 'a' }, view('idle', 'b'))).toBe(true)
  })

  it('opens nothing that wasn’t asked for', () => {
    expect(importReady(null, view('idle', 'b'))).toBe(false)
  })
})
