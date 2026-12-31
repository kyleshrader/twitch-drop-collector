import type { MinerView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import type { PlatformState } from '../sources'
import { miniLanes, startClock } from './model'

const idle: MinerView = { status: 'idle', wanted: [], channels: [], campaigns: [] }
const signedIn = { status: 'signedIn', user: { id: '1', login: 'a' }, verified: true } as const
const source = (platform: 'twitch' | 'kick', over: Partial<PlatformState>): PlatformState => ({
  platform,
  auth: signedIn,
  miner: idle,
  signedIn: true,
  ...over
})
const running = { twitch: false, kick: false }

describe('the mini player’s lanes', () => {
  it('waits for both sessions', () => {
    expect(
      miniLanes([source('twitch', {}), source('kick', { auth: undefined })], running)
    ).toBeUndefined()
  })

  it('has one for each signed-in platform, and one for an expired session', () => {
    const out = { status: 'signedOut' } as const
    const kick = source('kick', { auth: out, signedIn: false })
    expect(miniLanes([source('twitch', {}), kick], running)).toHaveLength(1)
    const expired = source('kick', { auth: { ...out, message: 'Expired' }, signedIn: false })
    const lanes = miniLanes([source('twitch', {}), expired], running)!
    expect(lanes[1]).toMatchObject({ message: 'Expired', canPause: false })
  })

  it('says why there is nothing to show', () => {
    const [lane] = miniLanes([source('twitch', {})], running)!
    expect(lane).toMatchObject({ message: 'Nothing to collect on Twitch', canPause: true })
    const [paused] = miniLanes([source('twitch', {})], { ...running, twitch: true })!
    expect(paused).toMatchObject({ message: 'Paused', paused: true })
  })
})

it('names the weekday only from a day away', () => {
  const now = new Date(2026, 11, 29, 14, 6).getTime()
  expect(startClock(641, now)).toBe('12:47 AM')
  expect(startClock(1440, now)).toBe('Wed 2:06 PM')
})
