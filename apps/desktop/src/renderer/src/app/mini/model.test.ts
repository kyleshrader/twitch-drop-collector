import type { AuthStateView, CampaignView, DropView, MinerView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import type { Lists } from '../lists'
import type { Platform } from '../platform'
import { platformState, type PlatformState } from '../sources'
import { halfOf, halvesOf, startClock } from './model'

const NOW = new Date(2026, 11, 29, 14, 6).getTime()
const lists = { groups: [], exclude: [], added: [], skipOn: [] } as unknown as Lists
const idle: MinerView = { status: 'idle', wanted: [], channels: [], campaigns: [] }
const signedIn: AuthStateView = {
  status: 'signedIn',
  user: { id: '1', login: 'a' },
  verified: true
}
const source = (
  platform: Platform,
  auth: AuthStateView = signedIn,
  miner: MinerView = idle
): PlatformState => platformState(platform, auth, miner)
const running = { twitch: false, kick: false }

const drop = (over: Partial<DropView>): DropView =>
  ({
    id: 'd',
    name: 'Bear',
    minutes: 38,
    requiredMinutes: 60,
    claimed: false,
    awaitsConnection: false,
    startsAt: new Date(NOW).toISOString(),
    endsAt: new Date(NOW + 86_400_000).toISOString(),
    ...over
  }) as DropView
const campaign = (over: Partial<CampaignView>): CampaignView =>
  ({
    id: 'c',
    name: 'Harvest',
    game: 'Palia',
    state: 'active',
    linked: false,
    startsAt: new Date(NOW - 1000).toISOString(),
    endsAt: new Date(NOW + 86_400_000).toISOString(),
    badgesEmotes: false,
    drops: [drop({})],
    ...over
  }) as CampaignView

describe('a platform’s half', () => {
  it('waits for both sessions', () => {
    const kick = platformState('kick', undefined, undefined)
    expect(halvesOf([source('twitch'), kick], running, lists, NOW)).toBeUndefined()
  })

  it('is left out signed out, and kept when the session expired', () => {
    const out = source('kick', { status: 'signedOut' })
    expect(halvesOf([source('twitch'), out], running, lists, NOW)).toHaveLength(1)
    const expired = source('kick', { status: 'signedOut', reason: 'expired' })
    expect(halfOf(expired, false, lists, NOW)).toMatchObject({ kind: 'idle', why: 'expired' })
  })

  it('says why there is nothing to show', () => {
    expect(halfOf(source('twitch'), false, lists, NOW)).toMatchObject({
      kind: 'idle',
      why: 'empty',
      paused: false
    })
    expect(halfOf(source('twitch'), true, lists, NOW)).toMatchObject({ paused: true })
  })

  it('counts the finished drops waiting for a link', () => {
    const waiting = campaign({
      drops: [drop({ id: 'a', awaitsConnection: true }), drop({ id: 'b', awaitsConnection: true })]
    })
    const state = source('twitch', signedIn, { ...idle, campaigns: [waiting] })
    expect(halfOf(state, false, lists, NOW)?.owed?.count).toBe(2)
  })
})

it('names the weekday only from a day away', () => {
  const now = new Date(2026, 11, 29, 14, 6).getTime()
  expect(startClock(641, now)).toBe('12:47 AM')
  expect(startClock(1440, now)).toBe('Wed 2:06 PM')
})
