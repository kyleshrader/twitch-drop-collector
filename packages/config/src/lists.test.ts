import { describe, expect, it } from 'vitest'
import { withLists, withTwitchNames } from './lists'
import { DEFAULT_SETTINGS, SettingsPatch, type ListSettings } from './schema'
import { loadSettingsFile } from './stored'

const settingsWith = (lists: Partial<ListSettings>) =>
  withLists({ ...DEFAULT_SETTINGS, lists: { ...DEFAULT_SETTINGS.lists, ...lists } })
const group = (id: string, ...games: string[]) => ({ id, name: id, games })

describe('withLists', () => {
  it('ranks games by group, then by their order in it, on both platforms', () => {
    const s = settingsWith({
      groups: [group('b', 'Rust', 'Apex'), group('a', 'Dota 2')],
      exclude: ['Hunt']
    })
    expect(s.mining.priority).toEqual(['Rust', 'Apex', 'Dota 2'])
    expect(s.kickMining.priority).toEqual(['Rust', 'Apex', 'Dota 2'])
    expect(s.mining.exclude).toEqual(['Hunt'])
    expect(s.kickMining.exclude).toEqual(['Hunt'])
  })

  it('never mines a game on the platform it is not collected on', () => {
    const s = settingsWith({
      groups: [group('a', 'Rust', 'Apex')],
      onlyOn: [
        { game: 'Rust', platform: 'kick' },
        { game: 'Not listed', platform: 'twitch' }
      ]
    })
    expect(s.mining.priority).toEqual(['Apex'])
    expect(s.mining.exclude).toEqual(['Rust'])
    expect(s.kickMining.priority).toEqual(['Rust', 'Apex'])
    expect(s.kickMining.exclude).toEqual(['Not listed'])
  })

  it('keeps each game once, however it is spelled; excluded wins', () => {
    const s = settingsWith({
      groups: [group('a', 'Rust', 'Pokémon GO'), group('b', 'RUST', 'Pokemon: Go', 'Hunt')],
      exclude: ['Hunt']
    })
    expect(s.lists.groups.map((g) => g.games)).toEqual([['Rust', 'Pokémon GO'], []])
  })
})

describe('version 1 files', () => {
  it('turns both platforms’ lists into one group', () => {
    const { settings, problems } = loadSettingsFile({
      version: 1,
      settings: {
        mining: { priority: ['Rust', 'Apex'], exclude: ['Hunt', 'Dota 2'] },
        kickMining: { priority: ['RUST', 'Dota 2'], exclude: ['Apex'] }
      }
    })
    expect(problems).toEqual([])
    expect(settings.lists.groups).toEqual([
      { id: 'priority', name: 'Priority', games: ['Rust', 'Apex', 'Dota 2'] }
    ])
    expect(settings.lists.exclude).toEqual(['Hunt'])
    // What each platform mined, it still mines.
    expect(settings.mining.priority).toEqual(['Rust', 'Apex'])
    expect(settings.mining.exclude).toEqual(['Hunt', 'Dota 2'])
    expect(settings.kickMining.priority).toEqual(['Rust', 'Dota 2'])
    expect(settings.kickMining.exclude).toEqual(['Hunt', 'Apex'])
  })

  it('copes with a file that has no lists, or broken ones', () => {
    expect(loadSettingsFile({ version: 1, settings: {} }).settings).toEqual(DEFAULT_SETTINGS)
    const odd = loadSettingsFile({ version: 1, settings: { mining: { priority: ['A', 5, ' '] } } })
    expect(odd.settings.mining.priority).toEqual(['A'])
  })
})

describe('withTwitchNames', () => {
  it('spells listed games as Twitch does, and says when nothing changes', () => {
    const lists = {
      groups: [group('a', 'arc raiders', 'Rust')],
      exclude: [],
      onlyOn: [{ game: 'arc raiders', platform: 'twitch' as const }]
    }
    const next = withTwitchNames(lists, ['ARC Raiders', 'Rust'])
    expect(next?.groups[0]!.games).toEqual(['ARC Raiders', 'Rust'])
    expect(next?.onlyOn[0]!.game).toBe('ARC Raiders')
    expect(withTwitchNames(next!, ['ARC Raiders', 'Rust'])).toBeUndefined()
  })
})

it('a patch can’t set what a platform mines directly', () => {
  expect(SettingsPatch.safeParse({ mining: { priority: ['Rust'] } }).success).toBe(false)
  expect(SettingsPatch.safeParse({ kickMining: { exclude: ['Rust'] } }).success).toBe(false)
})
