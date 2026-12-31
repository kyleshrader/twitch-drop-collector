import { gameKey, type DropView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { EXCLUDED, NOT_SET } from '../lists'
import type { PlatformCampaign } from '../platform'
import {
  activeOn,
  applyFilters,
  breakdown,
  findGame,
  gamesOf,
  withClaims,
  groupGames,
  nameId,
  platformsOf,
  statusOf,
  tileState
} from './library'

// Wednesday 18 November 2026, 15:00 local time.
const NOW = new Date(2026, 10, 18, 15, 0).getTime()
const day = (d: number): string => new Date(2026, 10, d, 12).toISOString()

const drop = (overrides: Partial<DropView> = {}): DropView => ({
  id: 'd',
  name: 'Drop',
  minutes: 0,
  requiredMinutes: 60,
  claimed: false,
  awaitsConnection: false,
  rewards: [],
  startsAt: day(1),
  endsAt: day(30),
  ...overrides
})

const campaign = (
  id: string,
  game: string,
  overrides: Partial<PlatformCampaign> = {}
): PlatformCampaign => ({
  platform: 'twitch',
  id,
  name: id,
  game,
  gameId: `g-${game}`,
  state: 'active',
  linked: true,
  startsAt: day(1),
  endsAt: day(30),
  allowListed: false,
  allowedChannels: [],
  badgesEmotes: false,
  drops: [drop()],
  ...overrides
})

const campaigns = [
  campaign('rust-1', 'Rust', {
    firstSeenAt: day(18),
    drops: [drop({ claimed: true, claimedAt: day(17) })]
  }),
  campaign('rust-2', 'Rust', { state: 'expired', firstSeenAt: day(2) }),
  campaign('rocket', 'Rocket League', {
    firstSeenAt: day(10),
    drops: [drop({ claimed: true, claimedAt: day(3) })]
  }),
  campaign('marvel', 'Marvel Rivals', { drops: [drop({ awaitsConnection: true })] })
]
const places: Record<string, string> = { 'Marvel Rivals': EXCLUDED, Rust: 'must-have' }
const placeOf = (game: string): string => places[game] ?? NOT_SET
const lists = { groups: ['must-have', 'empty'], placeOf, rank: () => undefined }

describe('library games', () => {
  it('counts every campaign seen, with what each listed one is now', () => {
    const [marvel, rocket, rust] = gamesOf(campaigns, { seen: { twitch: { 'g-Rust': 5 } } })
    expect(rust).toMatchObject({ seen: 5, lastSeenAt: day(18), lastClaimedAt: day(17) })
    expect(breakdown(rust!)).toEqual({ counts: { completed: 1, missed: 1 }, unlisted: 3 })
    // Never fewer than Twitch lists, even before the history has them.
    expect(rocket!.seen).toBe(1)
    expect(breakdown(marvel!).counts).toEqual({ unclaimed: 1 })
  })

  it('filters by excluded, active, recently claimed and unclaimed', () => {
    const games = gamesOf(campaigns)
    const names = (filters: string[]): string[] =>
      applyFilters(games, new Set(filters as never[]), placeOf, NOW).map((g) => g.name)
    expect(names(['hideExcluded'])).toEqual(['Rocket League', 'Rust'])
    expect(names(['recentlyClaimed'])).toEqual(['Rust'])
    expect(names(['unclaimed'])).toEqual(['Marvel Rivals'])
    expect(names(['active', 'hideExcluded'])).toEqual(['Rocket League', 'Rust'])
  })

  it('groups by recently claimed under date headings, never-claimed last', () => {
    const groups = groupGames(gamesOf(campaigns), 'claimed', lists, NOW)
    expect(groups.map((g) => [g.key, g.games.map((x) => x.name)])).toEqual([
      ['yesterday', ['Rust']],
      ['thisMonth', ['Rocket League']],
      ['neverClaimed', ['Marvel Rivals']]
    ])
  })

  it('groups by recently seen, with games seen before the history as older', () => {
    const groups = groupGames(gamesOf(campaigns), 'seen', lists, NOW)
    expect(groups.map((g) => [g.key, g.games.map((x) => x.name)])).toEqual([
      ['today', ['Rust']],
      ['lastWeek', ['Rocket League']],
      ['older', ['Marvel Rivals']]
    ])
  })

  it('groups by list and account', () => {
    const games = gamesOf(campaigns)
    expect(groupGames(games, 'list', lists, NOW).map((g) => g.key)).toEqual([
      'must-have',
      NOT_SET,
      EXCLUDED
    ])
    expect(groupGames(games, 'account', lists, NOW).map((g) => g.key)).toEqual(['linked'])
  })
})

describe('activeOn', () => {
  it('names only the platforms with a campaign running now', () => {
    const [game] = gamesOf(campaigns)
    const [first] = game!.campaigns
    const on = (...states: ['twitch' | 'kick', 'active' | 'upcoming' | 'expired'][]) =>
      activeOn({
        ...game!,
        campaigns: states.map(([platform, state]) => ({ ...first!, platform, state }))
      })
    expect(on(['kick', 'active'], ['twitch', 'active'], ['twitch', 'active'])).toEqual([
      'twitch',
      'kick'
    ])
    expect(on(['twitch', 'expired'], ['kick', 'upcoming'])).toEqual([])
  })
})

describe('games without campaigns', () => {
  it('adds listed games that have no campaigns, once, with art from searches', () => {
    const boxArtUrl = 'https://static-cdn.jtvnw.net/ttv-boxart/1.jpg'
    const known = { twitch: new Map([['robrun', { boxArtUrl, slug: 'rob-run' }]]) }
    const games = gamesOf(campaigns, { listed: ['RUST', 'Rob Run', 'Rob Run'], known })
    const rob = games.filter((g) => g.name === 'Rob Run')
    expect(rob).toEqual([
      {
        id: nameId('Rob Run'),
        key: 'robrun',
        name: 'Rob Run',
        boxArtUrl,
        on: { twitch: { slug: 'rob-run' } },
        campaigns: [],
        seen: 0
      }
    ])
    // Rust has campaigns: listing it doesn't add a second Rust.
    expect(games.filter((g) => g.name === 'Rust')).toHaveLength(1)
    expect(groupGames(games, 'list', lists, NOW)[0]?.games.map((g) => g.name)).toEqual(['Rust'])
  })

  it('finds a game by id, or by name for one only a search knows', () => {
    const games = gamesOf(campaigns)
    expect(findGame(games, 'g-Rust')?.name).toBe('Rust')
    expect(findGame(games, nameId('Pebble Dash'))).toMatchObject({ name: 'Pebble Dash', seen: 0 })
    expect(findGame(games, nameId('RUST'))?.id).toBe('g-Rust')
    expect(findGame(games, 'g-unknown')).toBeUndefined()
    expect(findGame(games, 'name:')).toBeUndefined()
  })
})

describe('campaign status', () => {
  it('tells an ended campaign with some drops claimed from one with none', () => {
    const ended = (claimed: boolean[]): PlatformCampaign =>
      campaign('c', 'Rust', {
        state: 'expired',
        drops: claimed.map((c, i) => drop({ id: `d${i}`, claimed: c }))
      })
    expect(statusOf(ended([true, true, true]))).toBe('completed')
    expect(statusOf(ended([true, true, true, false]))).toBe('partial')
    expect(statusOf(ended([false, false]))).toBe('missed')
  })

  it('calls a running campaign with every drop claimed completed', () => {
    const running = (claimed: boolean[]): PlatformCampaign =>
      campaign('c', 'Rust', {
        state: 'active',
        drops: claimed.map((c, i) => drop({ id: `d${i}`, claimed: c }))
      })
    expect(statusOf(running([true, true]))).toBe('completed')
    expect(statusOf(running([true, false]))).toBe('active')
    expect(statusOf(running([]))).toBe('active')
  })
})

describe('recently seen', () => {
  it('orders games under a heading by when their campaigns end, soonest first', () => {
    const seenToday = (
      id: string,
      game: string,
      endsAt: string,
      state: PlatformCampaign['state']
    ) => campaign(id, game, { firstSeenAt: day(18), endsAt, state })
    const games = gamesOf([
      seenToday('a', 'Later', day(28), 'active'),
      seenToday('b', 'Sooner', day(20), 'active'),
      seenToday('c', 'Sooner', day(29), 'upcoming'),
      seenToday('d', 'Ended long ago', day(2), 'expired'),
      seenToday('e', 'Ended lately', day(12), 'expired'),
      seenToday('f', 'Upcoming', day(25), 'upcoming')
    ])
    const [today] = groupGames(games, 'seen', lists, NOW)
    expect(today?.key).toBe('today')
    expect(today?.games.map((g) => g.name)).toEqual([
      'Sooner',
      'Upcoming',
      'Later',
      'Ended lately',
      'Ended long ago'
    ])
  })

  it('counts the campaigns seen for a game on a list that has none now', () => {
    const games = gamesOf([], {
      seen: { twitch: { g7: 4 } },
      listed: ['Palia', 'Rust'],
      known: { twitch: new Map([[gameKey('Palia'), { id: 'g7' }]]) }
    })
    expect(games.map((g) => [g.name, g.seen])).toEqual([
      ['Palia', 4],
      ['Rust', 0]
    ])
  })
})

describe('both platforms', () => {
  const kick = (id: string, game: string, more: Partial<PlatformCampaign> = {}) =>
    campaign(id, game, { platform: 'kick', gameId: '7', ...more })

  it('shows a game once, by Twitch’s name, with both platforms’ campaigns', () => {
    const [arc, gta] = gamesOf(
      [
        kick('k1', 'Arc Raiders'),
        campaign('t1', 'ARC Raiders'),
        kick('k2', 'GTA', { gameId: '8' })
      ],
      { seen: { twitch: { 'g-ARC Raiders': 3 }, kick: { '7': 2 } } }
    )
    expect(arc).toMatchObject({ id: 'g-ARC Raiders', name: 'ARC Raiders', seen: 5 })
    expect(platformsOf(arc!)).toEqual(['twitch', 'kick'])
    // Kick's IDs are its own: they can't be mistaken for one of Twitch's.
    expect(gta!.id).toBe('kick:8')
    expect(findGame([arc!, gta!], 'kick:7')).toBe(arc)
  })

  it('says what matters most about a game on its tile', () => {
    const state = (...list: PlatformCampaign[]) => tileState(gamesOf(list)[0]!, false)
    expect(state(campaign('a', 'Rust', { linked: false }))).toEqual({ kind: 'notLinked' })
    expect(state(campaign('a', 'Rust', { linked: false }), kick('b', 'Rust'))).toEqual({
      kind: 'active',
      count: 2
    })
    expect(state(campaign('a', 'Rust', { state: 'upcoming' }))).toEqual({
      kind: 'starts',
      at: day(1)
    })
    expect(state(campaign('a', 'Rust', { state: 'expired' }))).toEqual({ kind: 'none' })
  })
})

describe('claimed drops', () => {
  it('count for a game whose campaigns no longer say when it was claimed', () => {
    const games = withClaims(gamesOf(campaigns), [
      { game: 'Marvel Rivals', claimedAt: day(5) },
      { game: 'marvel rivals', claimedAt: day(2) },
      { game: 'Rust', claimedAt: day(30) }
    ])
    const at = (name: string) => games.find((g) => g.name === name)?.lastClaimedAt
    expect(at('Marvel Rivals')).toBe(day(5) > day(2) ? day(5) : day(2))
    expect(at('Rust')).toBe(day(30) > day(17) ? day(30) : day(17))
  })
})
