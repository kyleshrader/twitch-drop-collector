import type { SteamView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { importStage, steamRow } from './connection'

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

describe('what Import from Steam shows', () => {
  const withGames = (status: SteamView['connecting']['status'], readAt: string): SteamView => ({
    account: { name: 'Player', readAt, games: [{ appId: 1, name: 'Rust', minutes: 0 }] },
    connecting: { status }
  })

  it('connects first, then shows the list', () => {
    expect(importStage(view('idle'), undefined)).toBe('connect')
    expect(importStage(view('browser'), undefined)).toBe('waiting')
    expect(importStage(view('reading'), undefined)).toBe('reading')
    expect(importStage(view('private'), undefined)).toBe('private')
    expect(importStage(view('failed'), undefined)).toBe('connect')
    expect(importStage(withGames('idle', 'a'), undefined)).toBe('list')
    expect(importStage(view('idle', 'a'), undefined)).toBe('nothing')
  })

  it('hides the old list after asking for another profile, until a new one arrives', () => {
    expect(importStage(withGames('idle', 'a'), 'a')).toBe('connect')
    expect(importStage(withGames('cancelled', 'a'), 'a')).toBe('connect')
    expect(importStage(withGames('failed', 'b'), 'a')).toBe('connect')
    expect(importStage(withGames('idle', 'b'), 'a')).toBe('list')
  })
})
