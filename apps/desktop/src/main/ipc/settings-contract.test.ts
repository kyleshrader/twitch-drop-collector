// The IPC transport schema mirrors @tdc/config's schema. These assertions fail the typecheck when
// a field is added to one and not the other; the runtime checks catch rule differences
// (enums, ranges) that types alone can't see.
import { DEFAULT_SETTINGS, Settings, SettingsPatch } from '@tdc/config'
import { gameKey as sharedGameKey, SettingsPatchInput, SettingsView } from '@tdc/ipc-contract'
import { gameKey } from '@tdc/kernel'
import { describe, expect, expectTypeOf, it } from 'vitest'

it('both copies of gameKey agree', () => {
  for (const name of ['Rust', 'Pokémon GO', 'Counter-Strike 2', '???', '原神', ' ELDEN RING ']) {
    expect(sharedGameKey(name)).toBe(gameKey(name))
  }
})

describe('settings transport schema', () => {
  it('has the same type as the config schema', () => {
    expectTypeOf<SettingsView>().toEqualTypeOf<Settings>()
    expectTypeOf<SettingsPatchInput>().toEqualTypeOf<SettingsPatch>()
  })

  it('accepts and rejects the same values', () => {
    const samples: unknown[] = [
      DEFAULT_SETTINGS,
      { ...DEFAULT_SETTINGS, general: { ...DEFAULT_SETTINGS.general, theme: 'neon' } },
      { ...DEFAULT_SETTINGS, network: { proxy: 'socks5://127.0.0.1:1080', connectionQuality: 6 } },
      { ...DEFAULT_SETTINGS, network: { proxy: 'ftp://x', connectionQuality: 1 } },
      { ...DEFAULT_SETTINGS, network: { proxy: '', connectionQuality: 7 } },
      { ...DEFAULT_SETTINGS, mining: { ...DEFAULT_SETTINGS.mining, priority: ['  '] } },
      ...[7000, 7001].map((n) => ({
        ...DEFAULT_SETTINGS,
        kickMining: {
          ...DEFAULT_SETTINGS.kickMining,
          exclude: Array.from({ length: n }, () => 'A')
        }
      })),
      {
        ...DEFAULT_SETTINGS,
        updates: { mode: 'auto', prereleases: true, skippedVersion: '1.2.3' }
      },
      { ...DEFAULT_SETTINGS, updates: { mode: 'auto', prereleases: true, skippedVersion: 'v1' } },
      { ...DEFAULT_SETTINGS, updates: { ...DEFAULT_SETTINGS.updates, mode: 'always' } },
      { ...DEFAULT_SETTINGS, queue: { ...DEFAULT_SETTINGS.queue, layout: 'channels' } },
      { ...DEFAULT_SETTINGS, queue: { ...DEFAULT_SETTINGS.queue, layout: 'grid' } },
      { ...DEFAULT_SETTINGS, queue: { ...DEFAULT_SETTINGS.queue, baseSort: 'custom' } },
      { ...DEFAULT_SETTINGS, queue: { ...DEFAULT_SETTINGS.queue, focus: 'x'.repeat(101) } }
    ]
    for (const sample of samples) {
      expect(SettingsView.safeParse(sample).success).toBe(Settings.safeParse(sample).success)
    }

    const patches: unknown[] = [
      { general: { theme: 'dark' } },
      { general: { theme: 'neon' } },
      { general: { ui: 'next' } }, // the UI setting is gone: rejected
      { general: { ui: 'fancy' } },
      { network: { connectionQuality: 0 } },
      { logging: { level: 'trace' } },
      { updates: { skippedVersion: '2.0.0-beta.1' } },
      { updates: { skippedVersion: '../2.0.0' } },
      { queue: { order: ['a', 'b'], sort: 'custom' } },
      { queue: { order: [''] } },
      // The rules Twitch settled aren't settings any more.
      { queue: { split: 'byChannels' } },
      { queue: { paused: true, focus: '' } },
      { lists: { groups: [{ id: 'a', name: 'A', games: ['Rust'] }], exclude: [] } },
      { lists: { groups: [{ id: 'a', name: ' ', games: [] }] } },
      { lists: { groups: [{ id: '', name: 'A', games: [] }] } },
      { lists: { skipOn: [{ game: 'Rust', platform: 'youtube' }] } },
      { lists: { skipOn: Array.from({ length: 2000 }, () => ({ game: 'A', platform: 'kick' })) } },
      { lists: { skipOn: Array.from({ length: 2001 }, () => ({ game: 'A', platform: 'kick' })) } },
      { lists: { onlyOn: [] } },
      { mining: { priority: ['Rust'] } },
      { general: { unknown: true } },
      { other: {} }
    ]
    for (const patch of patches) {
      expect(SettingsPatchInput.safeParse(patch).success).toBe(
        SettingsPatch.safeParse(patch).success
      )
    }
  })
})
