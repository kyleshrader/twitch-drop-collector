import { describe, expect, it } from 'vitest'
import { withLists, withTwitchNames } from './lists'
import { DEFAULT_SETTINGS, SettingsPatch, type ListSettings } from './schema'
import { loadSettingsFile, toSettingsFile } from './stored'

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
      skipOn: [
        { game: 'Rust', platform: 'twitch' },
        { game: 'Not listed', platform: 'kick' }
      ]
    })
    expect(s.mining.priority).toEqual(['Apex'])
    expect(s.mining.exclude).toEqual(['Rust'])
    expect(s.kickMining.priority).toEqual(['Rust', 'Apex'])
    expect(s.kickMining.exclude).toEqual(['Not listed'])
  })

  it('skips a game on both platforms without moving it', () => {
    const s = settingsWith({
      groups: [group('a', 'Rust', 'Apex')],
      skipOn: [
        { game: 'RUST', platform: 'twitch' },
        { game: 'rust', platform: 'kick' },
        { game: 'Rust', platform: 'kick' }
      ]
    })
    expect(s.lists.groups[0]!.games).toEqual(['Rust', 'Apex'])
    expect(s.lists.exclude).toEqual([])
    expect(s.lists.skipOn).toHaveLength(2)
    expect(s.mining).toMatchObject({ priority: ['Apex'], exclude: ['RUST'] })
    expect(s.kickMining).toMatchObject({ priority: ['Apex'], exclude: ['Rust'] })
  })

  it('leaves out every skipped game, however many, in a file that loads again', () => {
    const games = (n: number, name: string): string[] =>
      Array.from({ length: n }, (_, i) => `${name} ${i}`)
    const s = settingsWith({
      exclude: games(500, 'Excluded'),
      skipOn: games(2000, 'Skipped').map((game) => ({ game, platform: 'kick' as const }))
    })
    expect(s.kickMining.exclude).toHaveLength(2500)
    expect(loadSettingsFile(toSettingsFile(s))).toEqual({ settings: s, problems: [] })
  })

  it('keeps each game once, however it is spelled; excluded wins', () => {
    const s = settingsWith({
      groups: [group('a', 'Rust', 'Pokémon GO'), group('b', 'RUST', 'Pokemon: Go', 'Hunt')],
      exclude: ['Hunt']
    })
    expect(s.lists.groups.map((g) => g.games)).toEqual([['Rust', 'Pokémon GO'], []])
  })
})

describe('games added without a group', () => {
  it('keeps each once, unless it’s in a group or excluded, and ranks none of them', () => {
    const s = settingsWith({
      groups: [group('a', 'Rust')],
      exclude: ['Hunt'],
      added: ['RUST', 'hunt', 'Apex', 'apex', 'Dota 2']
    })
    expect(s.lists.added).toEqual(['Apex', 'Dota 2'])
    expect(s.mining.priority).toEqual(['Rust'])
    expect(s.mining.exclude).toEqual(['Hunt'])
    expect(s.kickMining).toMatchObject({ priority: ['Rust'], exclude: ['Hunt'] })
  })

  it('is empty in a file saved without it, with nothing reported', () => {
    const lists = { groups: [group('a', 'Rust')], exclude: [], skipOn: [] }
    const { settings, problems } = loadSettingsFile({ version: 3, settings: { lists } })
    expect(problems).toEqual([])
    expect(settings.lists).toEqual({ ...lists, added: [], neverLink: [], sorted: [] })
  })
})

describe('a file saved before the newest settings', () => {
  it('keeps every value and gets defaults only for the new ones', () => {
    const lists = {
      groups: [group('a', 'Rust', 'Apex'), group('b', 'Hunt')],
      exclude: ['Palia'],
      added: ['Dota 2'],
      skipOn: [{ game: 'Hunt', platform: 'kick' as const }]
    }
    const queue = {
      paused: true,
      sort: 'custom',
      order: ['c1', 'c2'],
      moves: [{ id: 'c1', above: 'c2' }],
      focus: 'c2',
      linkedFirst: false
    }
    const { settings, problems } = loadSettingsFile({
      version: 3,
      settings: { lists, queue, general: { launchAtLogin: true } }
    })
    expect(problems).toEqual([])
    expect(settings.lists).toEqual({ ...lists, neverLink: [], sorted: [] })
    expect(settings.queue).toEqual({
      ...DEFAULT_SETTINGS.queue,
      paused: true,
      sort: 'custom',
      order: ['c1', 'c2'],
      moves: [{ id: 'c1', above: 'c2' }],
      focus: 'c2'
    })
    expect(settings.queue).toMatchObject({ skipped: [], interrupted: '' })
    expect(settings.general).toEqual({ ...DEFAULT_SETTINGS.general, launchAtLogin: true })
    expect(settings.general.askBeforeQuit).toBe(true)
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

  it('skips a ranked game that both platforms excluded on both', () => {
    const { settings } = loadSettingsFile({
      version: 1,
      settings: {
        mining: { priority: ['Rust'], exclude: ['Rust'] },
        kickMining: { priority: [], exclude: ['rust'] }
      }
    })
    expect(settings.lists.groups[0]!.games).toEqual(['Rust'])
    expect(settings.mining).toMatchObject({ priority: [], exclude: ['Rust'] })
    expect(settings.kickMining).toMatchObject({ priority: [], exclude: ['rust'] })
  })

  it('copes with a file that has no lists, or broken ones', () => {
    expect(loadSettingsFile({ version: 1, settings: {} }).settings).toEqual(DEFAULT_SETTINGS)
    const odd = loadSettingsFile({ version: 1, settings: { mining: { priority: ['A', 5, ' '] } } })
    expect(odd.settings.mining.priority).toEqual(['A'])
  })
})

describe('version 2 files', () => {
  const groups = [group('a', 'Rust', 'Apex'), group('b', 'Hunt')]
  const load = (lists: unknown, version: unknown = 2) =>
    loadSettingsFile({ version, settings: { lists } })

  it('turns "only on one" into a skip on the other, keeping the rest', () => {
    const { settings, problems } = load({
      groups,
      exclude: ['Palia'],
      onlyOn: [
        { game: 'Rust', platform: 'twitch' },
        { game: 'Hunt', platform: 'kick' }
      ]
    })
    expect(problems).toEqual([])
    expect(settings.lists).toEqual({
      groups,
      exclude: ['Palia'],
      added: [],
      skipOn: [
        { game: 'Rust', platform: 'kick' },
        { game: 'Hunt', platform: 'twitch' }
      ],
      neverLink: [],
      sorted: []
    })
    // What each platform mined, it still mines.
    expect(settings.mining).toMatchObject({
      priority: ['Rust', 'Apex'],
      exclude: ['Palia', 'Hunt']
    })
    expect(settings.kickMining).toMatchObject({
      priority: ['Apex', 'Hunt'],
      exclude: ['Palia', 'Rust']
    })
  })

  it('reads a game listed twice by its last entry, as version 2 did', () => {
    const { settings } = load({
      onlyOn: [
        { game: 'Rust', platform: 'twitch' },
        { game: 'RUST', platform: 'kick' }
      ]
    })
    expect(settings.lists.skipOn).toEqual([{ game: 'RUST', platform: 'twitch' }])
  })

  it('keeps skips from a file with both keys, the old one deciding for its own games', () => {
    const { settings, problems } = load({
      groups,
      onlyOn: [{ game: 'Rust', platform: 'twitch' }],
      skipOn: [
        { game: 'rust', platform: 'twitch' },
        { game: 'Hunt', platform: 'kick' }
      ]
    })
    expect(problems).toEqual([])
    expect(settings.lists.skipOn).toEqual([
      { game: 'Rust', platform: 'kick' },
      { game: 'Hunt', platform: 'kick' }
    ])
  })

  it('takes only the new key from a current file with both', () => {
    const skipOn = [{ game: 'Hunt', platform: 'kick' as const }]
    const { settings } = load({ groups, skipOn, onlyOn: [{ game: 'Rust', platform: 'kick' }] }, 3)
    expect(settings.lists).toEqual({
      groups,
      exclude: [],
      added: [],
      skipOn,
      neverLink: [],
      sorted: []
    })
  })

  it.each([
    [
      [
        { game: 'Rust', platform: 'twitch' },
        { game: 'Apex', platform: 'youtube' }
      ]
    ],
    ['Rust'],
    [null]
  ])('resets and reports an invalid list (%j), keeping the groups', (onlyOn) => {
    const { settings, problems } = load({ groups, exclude: ['Palia'], onlyOn })
    expect(problems).toEqual(['lists.skipOn was invalid and has been reset to its default'])
    expect(settings.lists).toEqual({
      groups,
      exclude: ['Palia'],
      added: [],
      skipOn: [],
      neverLink: [],
      sorted: []
    })
  })

  it('isn’t taken for a current file when its version is missing', () => {
    const onlyOn = [{ game: 'Rust', platform: 'twitch' }]
    const { settings, problems } = load({ groups, onlyOn }, 'two')
    expect(problems).toEqual(['unknown settings version "two"; reading as version 2'])
    expect(settings.lists.skipOn).toEqual([{ game: 'Rust', platform: 'kick' }])
  })

  it.each([undefined, null, 'x', {}])('copes with %j for the lists', (lists) => {
    expect(load(lists).settings).toEqual(DEFAULT_SETTINGS)
  })
})

describe('withTwitchNames', () => {
  it('spells listed games as Twitch does, and says when nothing changes', () => {
    const lists = {
      groups: [group('a', 'arc raiders', 'Rust')],
      exclude: [],
      added: ['ARC raiders 2'],
      skipOn: [{ game: 'arc raiders', platform: 'twitch' as const }],
      neverLink: [{ game: 'arc raiders', platform: 'kick' as const }],
      sorted: []
    }
    const next = withTwitchNames(lists, ['ARC Raiders', 'Rust', 'Arc Raiders 2'])
    expect(next?.added).toEqual(['Arc Raiders 2'])
    expect(next?.groups[0]!.games).toEqual(['ARC Raiders', 'Rust'])
    expect(next?.skipOn[0]!.game).toBe('ARC Raiders')
    expect(withTwitchNames(next!, ['ARC Raiders', 'Rust', 'Arc Raiders 2'])).toBeUndefined()
  })
})

it('a patch can’t set what a platform mines directly', () => {
  expect(SettingsPatch.safeParse({ mining: { priority: ['Rust'] } }).success).toBe(false)
  expect(SettingsPatch.safeParse({ kickMining: { exclude: ['Rust'] } }).success).toBe(false)
})
