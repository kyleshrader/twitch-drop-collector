import { describe, expect, it } from 'vitest'
import type { SettingsView } from '@tdc/ipc-contract'
import { miningPatch, queueOf, queuePatch } from './data'
import { PLATFORM_INFO } from './platform'

describe('platform addresses', () => {
  it('open channels and games on their own platform', () => {
    expect(PLATFORM_INFO.twitch.channelUrl('SomeOne')).toBe('https://www.twitch.tv/someone')
    expect(PLATFORM_INFO.kick.channelUrl('rustykick')).toBe('https://kick.com/rustykick')
    expect(PLATFORM_INFO.twitch.gameUrl({ name: 'Rust', slug: 'rust' })).toBe(
      'https://www.twitch.tv/directory/category/rust'
    )
    expect(PLATFORM_INFO.twitch.gameUrl({ name: 'Rob & Run' })).toBe(
      'https://www.twitch.tv/search?term=Rob%20%26%20Run&type=categories'
    )
    expect(PLATFORM_INFO.kick.gameUrl({ name: 'Rust', slug: 'rust' })).toBe(
      'https://kick.com/category/rust'
    )
  })
})

describe('platform settings', () => {
  it('each platform has its own queue and mining options', () => {
    const settings = {
      queue: { paused: true },
      kickQueue: { paused: false }
    } as unknown as SettingsView
    expect(queueOf(settings, 'twitch').paused).toBe(true)
    expect(queueOf(settings, 'kick').paused).toBe(false)
    expect(queuePatch('twitch', { paused: true })).toEqual({ queue: { paused: true } })
    expect(queuePatch('kick', { paused: true })).toEqual({ kickQueue: { paused: true } })
    expect(miningPatch('kick', { priorityMode: 'priorityOnly' })).toEqual({
      kickMining: { priorityMode: 'priorityOnly' }
    })
  })
})
