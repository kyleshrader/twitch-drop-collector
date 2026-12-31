import { DEFAULT_SETTINGS } from '@tdc/config'
import { describe, expect, it } from 'vitest'
import { platformPreferences } from './preferences'

describe('a platform’s preferences', () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    lists: {
      ...DEFAULT_SETTINGS.lists,
      exclude: ['Palia'],
      skipOn: [
        { game: 'Rust', platform: 'twitch' as const },
        { game: 'Palia', platform: 'twitch' as const }
      ],
      neverLink: [{ game: 'Hunt', platform: 'kick' as const }]
    },
    queue: { ...DEFAULT_SETTINGS.queue, skipped: ['c1'] }
  }

  it('has what the user left out there, an excluded game not counting as switched off', () => {
    expect(platformPreferences(settings, 'twitch')).toMatchObject({
      platformOff: ['Rust'],
      neverLink: [],
      skipped: ['c1']
    })
    expect(platformPreferences(settings, 'kick')).toMatchObject({
      platformOff: [],
      neverLink: ['Hunt'],
      skipped: []
    })
  })
})
