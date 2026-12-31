import { DEFAULT_SETTINGS } from '@tdc/config'
import { describe, expect, it } from 'vitest'
import {
  MARVEL,
  NOW,
  RUST,
  campaign,
  channel,
  drop,
  hoursFromNow,
  preferences,
  stream
} from '../domain/builders.test-support'
import { activeCampaign, pickChannel, queuePriority } from '../domain/selection'
import type { Campaign, Game, MiningPreferences } from '../domain/types'
import {
  buildQueue,
  neededMinutes,
  normaliseOrder,
  pruneMoves,
  queueOptions,
  type QueueOptions
} from './queue'

const ROCKET: Game = { id: '30921', name: 'Rocket League' }
const DEFAULT_OPTIONS = queueOptions(DEFAULT_SETTINGS.queue)

// Tests start from the most permissive rules and set the rule they're about.
const options = (overrides: Partial<QueueOptions> = {}): QueueOptions => ({
  ...DEFAULT_OPTIONS,
  layout: 'games',
  split: 'free',
  campaignProgress: 'separate',
  ...overrides
})
const prefs = (overrides: Partial<MiningPreferences> = {}): MiningPreferences =>
  preferences({ priorityMode: 'endingSoonest', ...overrides })
const ctx = { now: NOW, preferences: { enableBadgesEmotes: false, enableUnlinked: true } }

const unlinkedOff = { now: NOW, preferences: { ...ctx.preferences, enableUnlinked: false } }

/** A campaign needing `need` hours, ending in `ends` hours. */
function camp(id: string, game: Game, need: number, ends: number, extra: Partial<Campaign> = {}) {
  return campaign({
    id,
    name: id,
    game,
    endsAt: hoursFromNow(ends),
    drops: [drop({ id: `${id}-d`, requiredMinutes: need * 60, endsAt: hoursFromNow(ends) })],
    ...extra
  })
}
const acl = (...logins: string[]): Campaign['allowedChannels'] =>
  logins.map((login) => ({ id: `id-${login}`, login }))

const ids = (q: ReturnType<typeof buildQueue>): string[][] =>
  q.pieces.map((p) => p.entries.map((e) => e.campaign.id))

describe('membership', () => {
  it('queues running campaigns with something left, and lists excluded games apart', () => {
    const q = buildQueue({
      campaigns: [
        camp('rust', RUST, 2, 10),
        camp('rocket', ROCKET, 1, 5),
        camp('ended', RUST, 1, -1),
        camp('upcoming', RUST, 1, 30, { startsAt: hoursFromNow(5) }),
        camp('done', RUST, 1, 10, {
          drops: [drop({ requiredMinutes: 60, realMinutes: 60, claimed: true })]
        }),
        camp('marvel', MARVEL, 1, 10)
      ],
      preferences: prefs({ exclude: ['Marvel Rivals'] }),
      options: options({ sort: 'ending' }),
      ctx
    })
    expect(ids(q)).toEqual([['rocket'], ['rust']])
    expect(q.excluded.map((p) => p.entries.map((e) => e.campaign.id))).toEqual([['marvel']])
  })

  it('keeps campaigns the miner skips, saying why, after the mined ones', () => {
    const q = buildQueue({
      campaigns: [camp('unlinked', ROCKET, 1, 2, { linked: false }), camp('rust', RUST, 3, 40)],
      preferences: prefs(),
      options: options({ sort: 'ending' }),
      ctx: unlinkedOff
    })
    expect(ids(q)).toEqual([['rust'], ['unlinked']])
    const unlinked = q.pieces[1]!.entries[0]!
    expect(unlinked).toMatchObject({ mined: false, notMined: 'notLinked' })
    expect(unlinked.startsInMinutes).toBeUndefined()
    expect(q.rank.has('unlinked')).toBe(false)
  })

  it('marks Not set games as not mined when only priority games are mined', () => {
    const q = buildQueue({
      campaigns: [camp('rust', RUST, 1, 10), camp('rocket', ROCKET, 1, 10)],
      preferences: prefs({ priority: ['Rust'], priorityMode: 'priorityOnly' }),
      options: options(),
      ctx
    })
    expect(q.pieces.map((p) => [p.game.name, p.list, p.entries[0]!.notMined])).toEqual([
      ['Rust', 'priority', undefined],
      ['Rocket League', 'notSet', 'priorityOnly']
    ])
  })
})

describe('layouts', () => {
  const campaigns = [
    camp('rust-x', RUST, 2, 10, { allowedChannels: acl('x') }),
    camp('rust-y', RUST, 2, 20, { allowedChannels: acl('y') }),
    camp('rust-x2', RUST, 1, 30, { allowedChannels: acl('x') }),
    camp('rocket', ROCKET, 1, 50)
  ]
  const build = (layout: QueueOptions['layout']) =>
    buildQueue({
      campaigns,
      preferences: prefs(),
      options: options({ layout, sort: 'ending' }),
      ctx
    })

  it('games: one card per game, campaigns ending soonest first', () => {
    expect(ids(build('games'))).toEqual([['rust-x', 'rust-y', 'rust-x2'], ['rocket']])
  })

  it('campaigns: one card per campaign', () => {
    expect(ids(build('campaigns'))).toEqual([['rust-x'], ['rust-y'], ['rust-x2'], ['rocket']])
  })

  // What a game's campaigns do to the collecting order, with the split rule the app uses.
  it.each([
    ['priority', [], ['long', 'short', 'rocket'], ['long', 'rocket', 'short']],
    ['priority', ['Rust', ROCKET.name], ['long', 'short', 'rocket'], ['long', 'short', 'rocket']],
    ['ending', [], ['long', 'short', 'rocket'], ['long', 'rocket', 'short']],
    ['spare', [], ['long', 'short', 'rocket'], ['long', 'rocket', 'short']],
    ['custom', [], ['short', 'rocket', 'long'], ['short', 'rocket', 'long']]
  ] as const)('sorted by %s, with %j grouped', (sort, priority, byGame, byCampaign) => {
    const order = (layout: QueueOptions['layout']): string[] =>
      buildQueue({
        campaigns: [
          camp('long', RUST, 5, 10, { allowedChannels: acl('x') }),
          camp('short', RUST, 1, 40, { allowedChannels: acl('y') }),
          camp('rocket', ROCKET, 2, 20)
        ],
        preferences: prefs({ priority }),
        options: {
          ...DEFAULT_OPTIONS,
          layout,
          sort,
          order: ['short', 'rocket', 'long']
        },
        ctx
      }).order
    expect(order('games')).toEqual(byGame)
    expect(order('campaigns')).toEqual(byCampaign)
  })
})

describe('sorting', () => {
  const campaigns = [
    camp('rust', RUST, 5, 10),
    camp('rocket', ROCKET, 1, 30),
    camp('marvel', MARVEL, 3, 20)
  ]
  const build = (sort: QueueOptions['sort'], extra: Partial<MiningPreferences> = {}) =>
    ids(buildQueue({ campaigns, preferences: prefs(extra), options: options({ sort }), ctx }))

  it('orders Not set soonest to end first, or by least time to spare', () => {
    expect(build('priority')).toEqual([['rust'], ['marvel'], ['rocket']])
    expect(build('ending')).toEqual([['rust'], ['marvel'], ['rocket']])
    // Spare: rust 10-5=5, marvel 20-3=17, rocket 30-1=29.
    expect(build('spare')).toEqual([['rust'], ['marvel'], ['rocket']])
  })

  it('puts Priority games first: in list order for the priority sort, as a group otherwise', () => {
    const priority = ['Marvel Rivals', 'Rust']
    expect(build('priority', { priority })).toEqual([['marvel'], ['rust'], ['rocket']])
    expect(build('ending', { priority })).toEqual([['rust'], ['marvel'], ['rocket']])
  })
})

describe('custom order', () => {
  const campaigns = [
    camp('rust-x', RUST, 2, 10, { allowedChannels: acl('x') }),
    camp('rocket', ROCKET, 1, 50),
    camp('rust-y', RUST, 2, 20, { allowedChannels: acl('y') })
  ]
  const custom = (overrides: Partial<QueueOptions>) =>
    buildQueue({
      campaigns,
      preferences: prefs(),
      options: options({ sort: 'custom', ...overrides }),
      ctx
    })

  it('keeps the stored order exactly, so a game splits around another', () => {
    const q = custom({ order: ['rust-x', 'rocket', 'rust-y'] })
    expect(ids(q)).toEqual([['rust-x'], ['rocket'], ['rust-y']])
    expect(q.pieces.map((p) => p.split)).toEqual([true, false, true])
    expect(q.order).toEqual(['rust-x', 'rocket', 'rust-y'])
    expect([...q.rank]).toEqual([
      ['rust-x', 0],
      ['rocket', 1],
      ['rust-y', 2]
    ])
  })

  it('merges pieces of a game that end up next to each other', () => {
    expect(ids(custom({ order: ['rocket', 'rust-y', 'rust-x'] }))).toEqual([
      ['rocket'],
      ['rust-y', 'rust-x']
    ])
  })

  it('slots new campaigns in by time remaining, or at the end, tagged New', () => {
    // rust-y ends in 20 h: after rust-x (10 h), before rocket (50 h).
    const slotted = custom({ order: ['rust-x', 'rocket'] })
    expect(slotted.order).toEqual(['rust-x', 'rust-y', 'rocket'])
    expect(
      slotted.pieces.flatMap((p) => p.entries.filter((e) => e.isNew).map((e) => e.campaign.id))
    ).toEqual(['rust-y'])

    expect(custom({ order: ['rust-x', 'rocket'], newInCustom: 'end' }).order).toEqual([
      'rust-x',
      'rocket',
      'rust-y'
    ])
  })

  it('drops campaigns that left the queue', () => {
    expect(custom({ order: ['gone', 'rust-y', 'rocket', 'rust-x'] }).order).toEqual([
      'rust-y',
      'rocket',
      'rust-x'
    ])
  })

  it('split rules keep what must stay together at the first one’s place', () => {
    const order = ['rust-x', 'rocket', 'rust-y']
    expect(ids(custom({ order, split: 'never' }))).toEqual([['rust-x', 'rust-y'], ['rocket']])
    const sameChannels = [
      camp('a', RUST, 1, 10, { allowedChannels: acl('x') }),
      camp('b', ROCKET, 1, 10),
      camp('c', RUST, 1, 10, { allowedChannels: acl('x') }),
      camp('d', RUST, 1, 10, { allowedChannels: acl('y') })
    ]
    expect(normaliseOrder(sameChannels, 'byChannels').map((c) => c.id)).toEqual([
      'a',
      'c',
      'b',
      'd'
    ])
    expect(normaliseOrder(sameChannels, 'free').map((c) => c.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('Collect now', () => {
  it('ranks the focus campaign first in an automatic sort', () => {
    const q = buildQueue({
      campaigns: [camp('rust', RUST, 1, 10), camp('rocket', ROCKET, 5, 30)],
      preferences: prefs(),
      options: options({ sort: 'priority', focus: 'rocket' }),
      ctx
    })
    expect(ids(q)).toEqual([['rocket'], ['rust']])
    expect(q.pieces[0]!.focus).toBe(true)
  })

  it('ignores a focus that is no longer queued or not mined', () => {
    const q = buildQueue({
      campaigns: [camp('rust', RUST, 1, 10), camp('rocket', ROCKET, 5, 30, { linked: false })],
      preferences: prefs(),
      options: options({ focus: 'rocket' }),
      ctx: unlinkedOff
    })
    expect(ids(q)[0]).toEqual(['rust'])
  })
})

describe('estimates', () => {
  it('needs the longest drop chain, or every drop in turn', () => {
    const c = campaign({
      drops: [
        drop({ id: 'a', requiredMinutes: 60, realMinutes: 30 }),
        drop({ id: 'b', requiredMinutes: 120, realMinutes: 30 })
      ]
    })
    expect(neededMinutes(c, 'together', NOW)).toBe(90)
    expect(neededMinutes(c, 'oneAtATime', NOW)).toBe(120)
  })

  it('plays the queue forward after the current campaign and warns about misses', () => {
    const current = camp('current', RUST, 2, 100)
    const q = buildQueue({
      campaigns: [current, camp('first', ROCKET, 3, 10), camp('late', MARVEL, 4, 7)],
      preferences: prefs(),
      options: options({ sort: 'custom', order: ['current', 'first', 'late'] }),
      ctx,
      current
    })
    expect(ids(q)).toEqual([['first'], ['late']])
    expect(q.currentNeedMinutes).toBe(120)
    const [first, late] = q.pieces.map((p) => p.entries[0]!)
    expect(first).toMatchObject({ startsInMinutes: 120, needMinutes: 180 })
    expect(first!.warning).toBeUndefined()
    // Starts after 5 h, needs 4 h, ends in 7 h; at the top (after Current's 2 h) it would make it.
    expect(late).toMatchObject({ startsInMinutes: 300, warning: { savedAtTop: true } })
  })

  it('says when even the top wouldn’t save it', () => {
    const q = buildQueue({
      campaigns: [camp('rocket', ROCKET, 1, 2), camp('rust', RUST, 9, 5)],
      preferences: prefs(),
      options: options({ sort: 'ending' }),
      ctx
    })
    expect(q.pieces[1]!.entries[0]!.warning).toEqual({ savedAtTop: false, dropsIfFirst: 0 })
  })

  it('with campaigns progressing together, credits same-game campaigns on a shared channel', () => {
    const campaigns = [
      camp('rust-a', RUST, 3, 100),
      camp('rocket', ROCKET, 1, 100),
      camp('rust-b', RUST, 4, 100),
      camp('rust-other', RUST, 2, 100, { allowedChannels: acl('z') })
    ]
    const order = ['rust-a', 'rocket', 'rust-b', 'rust-other']
    const build = (campaignProgress: QueueOptions['campaignProgress']) =>
      buildQueue({
        campaigns,
        preferences: prefs(),
        options: options({ sort: 'custom', order, campaignProgress }),
        ctx
      }).pieces.flatMap((p) => p.entries)

    const separate = build('separate')
    expect(separate.map((e) => e.startsInMinutes)).toEqual([0, 180, 240, 480])
    const together = build('together')
    // rust-b got rust-a's 3 h. Nothing says rust-a or rust-b are watched on channel z.
    expect(together.map((e) => e.startsInMinutes)).toEqual([0, 180, 240, 300])
    // Each one starts when the one before it finishes.
    expect(together.slice(0, -1).map((e) => e.finishesInMinutes)).toEqual([180, 240, 300])
    expect(together[2]!.progressesWith).toEqual(['rust-a'])
    expect(together[3]!.progressesWith).toEqual([])
  })
})

describe('the miner follows the queue', () => {
  it('ranks channels and the progressing campaign by queue position', () => {
    const x = channel({ id: 'id-x', login: 'x', aclBased: true, stream: stream({ game: RUST }) })
    const rocketChannel = channel({ id: 'r', login: 'r', stream: stream({ game: ROCKET }) })
    const campaigns = [
      camp('rust-x', RUST, 2, 10, { allowedChannels: acl('x') }),
      camp('rocket', ROCKET, 1, 50),
      camp('rust-any', RUST, 1, 60)
    ]
    const q = buildQueue({
      campaigns,
      preferences: prefs(),
      options: options({ sort: 'custom', order: ['rocket', 'rust-x', 'rust-any'] }),
      ctx
    })
    const wanted = [RUST, ROCKET]
    expect(queuePriority(x, campaigns, q.rank, ctx)).toBe(1)
    expect(queuePriority(rocketChannel, campaigns, q.rank, ctx)).toBe(0)
    // Game priority alone would pick Rust; the queue puts Rocket League first.
    expect(pickChannel({ channels: [x, rocketChannel], campaigns, wanted, ctx }).channel?.id).toBe(
      'id-x'
    )
    expect(
      pickChannel({ channels: [x, rocketChannel], campaigns, wanted, ctx, rank: q.rank }).channel
        ?.id
    ).toBe('r')
    // On x both Rust campaigns progress; the queue ranks rust-x higher, minutes alone rust-any.
    expect(activeCampaign(x, campaigns, wanted, ctx)?.id).toBe('rust-any')
    expect(activeCampaign(x, campaigns, wanted, ctx, q.rank)?.id).toBe('rust-x')
  })
})

describe('the recommended rules (the defaults)', () => {
  it('keep same-channel campaigns together, split by channel list, and share watch time', () => {
    const campaigns = [
      camp('rust-a', RUST, 3, 100),
      camp('rocket', ROCKET, 1, 100),
      camp('rust-b', RUST, 4, 100),
      camp('rust-x', RUST, 2, 100, { allowedChannels: acl('x') })
    ]
    const q = buildQueue({
      campaigns,
      preferences: prefs(),
      options: {
        ...DEFAULT_OPTIONS,
        layout: 'games',
        sort: 'custom',
        order: ['rust-a', 'rocket', 'rust-x', 'rust-b']
      },
      ctx
    })
    // rust-b accepts the same channels as rust-a, so it can't be held back behind Rocket League;
    // rust-x has its own channel list, so it can.
    expect(ids(q)).toEqual([['rust-a', 'rust-b'], ['rocket'], ['rust-x']])
    // Watching rust-a's channels counts for rust-b (4 h - 3 h = 1 h left) and for rust-x
    // (channel x streams Rust, which rust-a accepts too).
    const entries = q.pieces.flatMap((p) => p.entries)
    expect(entries.map((e) => [e.campaign.id, e.startsInMinutes])).toEqual([
      ['rust-a', 0],
      ['rust-b', 180],
      ['rocket', 240],
      ['rust-x', 300]
    ])
    expect(entries[1]!.progressesWith).toEqual(['rust-a'])
  })
})

describe('one-off moves in an automatic sort', () => {
  const campaigns = [
    camp('rust', RUST, 1, 100),
    camp('rocket', ROCKET, 2, 100),
    camp('marvel', MARVEL, 3, 100)
  ]
  const build = (overrides: Partial<QueueOptions>, list: Campaign[] = campaigns) =>
    buildQueue({ campaigns: list, preferences: prefs(), options: options(overrides), ctx })

  it('keeps the sort, with the one campaign moved up, in the order, rank and estimates', () => {
    const q = build({ moves: [{ id: 'marvel', above: 'rocket' }] })
    expect(q.order).toEqual(['rust', 'marvel', 'rocket'])
    expect(ids(q)).toEqual([['rust'], ['marvel'], ['rocket']])
    expect([...q.rank.keys()]).toEqual(['rust', 'marvel', 'rocket'])
    expect(q.pieces.map((p) => p.entries[0]!.startsInMinutes)).toEqual([0, 60, 240])
  })

  it('applies moves in order, only ever up, and only between queued campaigns', () => {
    expect(
      build({
        moves: [
          { id: 'marvel', above: 'rocket' },
          { id: 'marvel', above: 'rust' },
          { id: 'rust', above: 'rocket' },
          { id: 'rocket', above: 'gone' },
          { id: 'gone', above: 'rust' }
        ]
      }).order
    ).toEqual(['marvel', 'rust', 'rocket'])
  })

  it('is ignored in a custom order, and Collect now still goes first', () => {
    const moves = [{ id: 'marvel', above: 'rust' }]
    expect(build({ sort: 'custom', order: ['rust', 'rocket', 'marvel'], moves }).order).toEqual([
      'rust',
      'rocket',
      'marvel'
    ])
    expect(build({ focus: 'rocket', moves }).order).toEqual(['rocket', 'marvel', 'rust'])
  })

  it('moves a same-channel group together, and puts nothing inside another one', () => {
    const list = [
      camp('a1', RUST, 1, 100, { allowedChannels: acl('x') }),
      camp('a2', RUST, 1, 101, { allowedChannels: acl('x') }),
      camp('b1', ROCKET, 3, 100, { allowedChannels: acl('y') }),
      camp('b2', ROCKET, 3, 101, { allowedChannels: acl('y') })
    ]
    const split = 'byChannels'
    expect(build({ split, moves: [{ id: 'b2', above: 'a2' }] }, list).order).toEqual([
      'b1',
      'b2',
      'a1',
      'a2'
    ])
    expect(build({ split, moves: [{ id: 'b2', above: 'b1' }] }, list).order).toEqual([
      'a1',
      'a2',
      'b2',
      'b1'
    ])
  })

  it('forgets moves whose campaigns are over, once a list has loaded', () => {
    const moves = [
      { id: 'rust', above: 'rocket' },
      { id: 'rust', above: 'ended' },
      { id: 'claimed', above: 'rust' },
      { id: 'unlisted-over', above: 'rust' },
      { id: 'unknown', above: 'rust' }
    ]
    const list = [
      ...campaigns,
      camp('ended', RUST, 1, -1),
      camp('claimed', RUST, 1, 10, { drops: [drop({ claimed: true })] })
    ]
    const ends = new Map([['unlisted-over', hoursFromNow(-2)]])
    // A listed campaign that's over still marks the place a move points at.
    expect(pruneMoves(moves, list, NOW, ends)).toEqual([moves[0], moves[1], moves[4]])
    expect(pruneMoves(moves, [], NOW, ends)).toEqual(moves)
  })
})

describe('where a late campaign would fit', () => {
  // Grouped a (1 h) and b (2 h), then Not set late (3 h), which ends in 4.5 h.
  const campaigns = [
    camp('a', RUST, 1, 100),
    camp('b', ROCKET, 2, 100),
    camp('late', MARVEL, 3, 4.5)
  ]
  const late = (q: ReturnType<typeof buildQueue>) =>
    q.pieces.flatMap((p) => p.entries).find((e) => e.campaign.id === 'late')!
  const build = (list: Campaign[], overrides: Partial<QueueOptions> = {}, current?: Campaign) =>
    buildQueue({
      campaigns: list,
      preferences: prefs({ priority: ['Rust', ROCKET.name] }),
      options: options(overrides),
      ctx,
      ...(current ? { current } : {})
    })

  it('names the closest place higher where it finishes, and that move works', () => {
    const q = build(campaigns)
    expect(late(q).warning).toEqual({
      savedAtTop: true,
      dropsIfFirst: 1,
      moveAbove: { campaignId: 'b', game: 'Rocket League' }
    })
    const moved = build(campaigns, { moves: [{ id: 'late', above: 'b' }] })
    expect(moved.order).toEqual(['a', 'late', 'b'])
    expect(late(moved).warning).toBeUndefined()
  })

  it('has no place when none works, and never goes above the current campaign or Collect now', () => {
    const current = camp('current', RUST, 2, 100)
    const q = build([current, ...campaigns], {}, current)
    expect(late(q).warning).toEqual({ savedAtTop: false, dropsIfFirst: 0 })
    expect(late(build(campaigns, { focus: 'a' })).warning?.moveAbove?.campaignId).toBe('b')
    expect(late(build(campaigns, { focus: 'b' })).warning).toEqual({
      savedAtTop: true,
      dropsIfFirst: 1
    })
  })

  it('counts the watch time campaigns share', () => {
    // late gets rust-a's hour, so it only has to get past rocket.
    const list = [
      camp('rust-a', RUST, 1, 100, { allowedChannels: acl('x') }),
      camp('rocket', ROCKET, 2, 100),
      camp('late', RUST, 3, 3.5)
    ]
    const options = {
      layout: 'campaigns',
      campaignProgress: 'together',
      sort: 'custom',
      order: ['rust-a', 'rocket', 'late']
    } as const
    const q = build(list, { ...options, order: [...options.order] })
    expect(late(q).warning?.moveAbove?.campaignId).toBe('rocket')
    const moved = build(list, { ...options, order: ['rust-a', 'late', 'rocket'] })
    expect(late(moved).warning).toBeUndefined()
  })

  it('stays quick with a long queue', () => {
    const list = Array.from({ length: 100 }, (_, i) =>
      camp(`c${i}`, { id: `g${i % 10}`, name: `Game ${i % 10}` }, 1 + (i % 5), 40 + (i % 7), {
        allowedChannels: acl(`x${i % 4}`)
      })
    )
    const started = performance.now()
    buildQueue({ campaigns: list, preferences: prefs(), options: { ...DEFAULT_OPTIONS }, ctx })
    expect(performance.now() - started).toBeLessThan(500)
  })
})

describe('unlinked campaigns', () => {
  const HUNT: Game = { id: '1', name: 'Hunt' }
  // Ending soonest first: the reverse of the order expected below.
  const four = [
    camp('notSet-unlinked', HUNT, 1, 10, { linked: false }),
    camp('notSet-linked', MARVEL, 1, 20),
    camp('grouped-unlinked', ROCKET, 1, 30, { linked: false }),
    camp('grouped-linked', RUST, 1, 40)
  ]
  const priority = ['Rocket League', 'Rust']
  const build = (
    extra: Partial<MiningPreferences> = {},
    over: Partial<QueueOptions> = {},
    campaigns = four
  ) => {
    const preferences = prefs({ priority, ...extra })
    return buildQueue({
      campaigns,
      preferences,
      options: options(over),
      ctx: { now: NOW, preferences }
    })
  }
  const mined = (q: ReturnType<typeof buildQueue>): string[] =>
    q.pieces.flatMap((p) => p.entries.filter((e) => e.mined).map((e) => e.campaign.id))

  it('keeps a grouped game’s place, and puts Not set and unlinked last of all', () => {
    const q = build({}, { sort: 'priority' })
    expect(mined(q)).toEqual([
      'grouped-unlinked',
      'grouped-linked',
      'notSet-linked',
      'notSet-unlinked'
    ])
    expect(q.rank.get('notSet-unlinked')).toBe(3)
    const last = q.pieces.at(-1)!.entries[0]!
    expect([last.startsInMinutes, last.finishesInMinutes]).toEqual([180, 240])
  })

  it.each(['priority', 'ending', 'spare'] as const)(
    'puts Not set and unlinked last when sorted by %s',
    (sort) => {
      expect(mined(build({}, { sort })).at(-1)).toBe('notSet-unlinked')
    }
  )

  it('orders the grouped ones by end, linked or not', () => {
    expect(mined(build({}, { sort: 'ending' })).slice(0, 2)).toEqual([
      'grouped-unlinked',
      'grouped-linked'
    ])
  })

  it('skips unlinked campaigns with their setting off', () => {
    const q = build({ enableUnlinked: false })
    expect(mined(q)).toEqual(['grouped-linked', 'notSet-linked'])
    const skipped = q.pieces.flatMap((p) => p.entries).filter((e) => !e.mined)
    expect(skipped.map((e) => e.notMined)).toEqual(['notLinked', 'notLinked'])
  })

  it('skips what can’t finish with that off, but not what is only late in line', () => {
    const list = [
      camp('first', HUNT, 3, 30),
      camp('late', MARVEL, 3, 4),
      camp('never', ROCKET, 9, 2)
    ]
    const order: Partial<QueueOptions> = { sort: 'custom', order: ['first', 'late', 'never'] }
    expect(mined(build({}, order, list))).toEqual(['first', 'late', 'never'])
    const q = build({ enableUnfinishable: false }, order, list)
    expect(mined(q)).toEqual(['first', 'late'])
    expect(q.pieces.flatMap((p) => p.entries).find((e) => !e.mined)?.notMined).toBe('cantFinish')
  })

  it('skips Not set games, linked or not, when those aren’t collected', () => {
    const q = build({ priorityMode: 'priorityOnly' })
    expect(mined(q)).toEqual(['grouped-unlinked', 'grouped-linked'])
    expect(q.rank.has('notSet-unlinked')).toBe(false)
  })

  it('doesn’t let a Not set game’s unlinked campaign ride ahead with its linked one', () => {
    const q = build({}, {}, [
      camp('marvel-linked', MARVEL, 1, 10),
      camp('marvel-unlinked', MARVEL, 1, 11, {
        linked: false,
        allowedChannels: acl('x')
      }),
      camp('hunt', HUNT, 1, 30)
    ])
    expect(mined(q)).toEqual(['marvel-linked', 'hunt', 'marvel-unlinked'])
  })

  it.each([{ linked: false }, { linked: true, linkUnknown: true }])(
    'leaves a campaign that could not be progressed, saying so: %j',
    (link) => {
      const q = build({}, {}, [camp('quiet', HUNT, 1, 10, { ...link, stalled: true })])
      expect(q.pieces[0]!.entries[0]).toMatchObject({ mined: false, notMined: 'noProgress' })
      expect(q.rank.has('quiet')).toBe(false)
    }
  )

  it('lets Collect now, a move and a custom order place one anywhere', () => {
    expect(mined(build({}, { focus: 'notSet-unlinked' }))[0]).toBe('notSet-unlinked')
    const moves = [{ id: 'notSet-unlinked', above: 'grouped-linked' }]
    expect(mined(build({}, { sort: 'priority', moves }))[1]).toBe('notSet-unlinked')
    const order = ['notSet-unlinked', 'grouped-linked', 'grouped-unlinked', 'notSet-linked']
    expect(mined(build({}, { sort: 'custom', order }))).toEqual(order)
  })

  it('places new ones by end date or at the end of a custom order, linked or not', () => {
    const order = ['grouped-linked', 'grouped-unlinked']
    expect(mined(build({}, { sort: 'custom', order }))).toEqual([
      'notSet-unlinked',
      'notSet-linked',
      ...order
    ])
    expect(mined(build({}, { sort: 'custom', order, newInCustom: 'end' }))).toEqual([
      ...order,
      'notSet-unlinked',
      'notSet-linked'
    ])
  })

  it('drops what only waits for a link from the queue and its estimates', () => {
    const waiting = camp('waiting', HUNT, 1, 10, {
      linked: false,
      drops: [
        drop({ id: 'a', realMinutes: 60 }),
        drop({ id: 'b', requiredMinutes: 600, preconditionIds: ['a'] })
      ]
    })
    const q = build({}, {}, [waiting, camp('after', MARVEL, 1, 40)])
    expect(q.order).toEqual(['after'])
  })
})

describe('what the user left out', () => {
  const campaigns = [camp('rust', RUST, 1, 10), camp('rocket', ROCKET, 1, 20)]
  const build = (extra: Partial<MiningPreferences>) =>
    buildQueue({ campaigns, preferences: prefs(extra), options: options(), ctx })

  it.each([
    ['platformOff', { platformOff: ['Rust'], exclude: ['Rust'] }],
    ['neverLink', { neverLink: ['Rust'] }],
    ['skipped', { skipped: ['rust'] }]
  ] as const)('lists it as %s and never watches it', (reason, extra) => {
    const q = build(extra)
    const rust = q.pieces.flatMap((p) => p.entries).find((e) => e.campaign.id === 'rust')!
    expect(rust).toMatchObject({ mined: false, notMined: reason })
    expect(q.rank.has('rust')).toBe(false)
    expect(q.excluded).toEqual([])
  })
})

describe('Collect now', () => {
  it('puts the campaign first and the one it stopped next', () => {
    const q = buildQueue({
      campaigns: [camp('a', RUST, 1, 10), camp('b', ROCKET, 1, 20), camp('c', MARVEL, 1, 30)],
      preferences: prefs(),
      options: options({ sort: 'ending', focus: 'c', interrupted: 'b' }),
      ctx
    })
    expect(q.order).toEqual(['c', 'b', 'a'])
  })
})

describe('a campaign that can’t finish', () => {
  // Drops of 1 h and 3 h in a campaign ending in 2 h: only the first can still be given.
  const short = camp('short', RUST, 1, 2, {
    drops: [
      drop({ id: 'one', requiredMinutes: 60, endsAt: hoursFromNow(2) }),
      drop({ id: 'two', requiredMinutes: 180, endsAt: hoursFromNow(2) })
    ]
  })

  it('takes only the time of the drops it can still give', () => {
    const q = buildQueue({
      campaigns: [short, camp('next', ROCKET, 1, 30)],
      preferences: prefs(),
      options: options({ sort: 'ending' }),
      ctx
    })
    expect(q.pieces[1]!.entries[0]!.startsInMinutes).toBe(60)
    expect(q.pieces[0]!.entries[0]!.warning).toMatchObject({ dropsIfFirst: 1 })
  })
})

describe('a move whose target has gone', () => {
  const list = [camp('a', RUST, 1, 10), camp('c', MARVEL, 1, 30)]

  it('points at what followed the target, or goes after what came before it', () => {
    const moves = [{ id: 'a', above: 'gone' }]
    expect(pruneMoves(moves, list, NOW, new Map(), { positions: ['a', 'gone', 'c'] })).toEqual([
      { id: 'a', above: 'c' }
    ])
    expect(pruneMoves(moves, list, NOW, new Map(), { positions: ['c', 'a', 'gone'] })).toEqual([
      { id: 'a', above: 'c', after: true }
    ])
  })

  it('forgets a move whose campaign was skipped', () => {
    const moves = [{ id: 'a', above: 'c' }]
    expect(pruneMoves(moves, list, NOW, new Map(), { skipped: ['a'] })).toEqual([])
  })
})
