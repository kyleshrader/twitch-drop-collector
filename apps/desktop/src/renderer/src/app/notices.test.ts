import type { CampaignView, DropView, MinerView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import type { Lists } from './lists'
import type { NewGame } from './new-games'
import { buildNotices, type Memory, type NoticeInput } from './notices'
import { platformState } from './sources'

const NOW = new Date(2026, 11, 29, 14, 6).getTime()
const HOUR = 3_600_000
const at = (hours: number): string => new Date(NOW + hours * HOUR).toISOString()
const lists = {
  groups: [{ id: 'g', name: 'Favorites', games: ['Palia'] }],
  exclude: [],
  added: [],
  skipOn: []
} as unknown as Lists

const drop = (over: Partial<DropView> = {}): DropView =>
  ({
    id: 'd',
    name: 'Bear',
    minutes: 60,
    requiredMinutes: 60,
    claimed: false,
    awaitsConnection: false,
    startsAt: at(-48),
    endsAt: at(48),
    ...over
  }) as DropView
const campaign = (over: Partial<CampaignView> = {}): CampaignView =>
  ({
    id: 'c',
    name: 'Harvest',
    game: 'Palia',
    state: 'active',
    linked: false,
    startsAt: at(-48),
    endsAt: at(48),
    badgesEmotes: false,
    drops: [drop()],
    ...over
  }) as CampaignView
const memory = (over: Partial<Memory> = {}): Memory => ({
  seenAt: () => NOW,
  dismissed: {},
  retries: {},
  newGamesOpened: 0,
  ...over
})
const signedIn = {
  status: 'signedIn',
  user: { id: '1', login: 'a' },
  verified: true
} as const
const input = (miner: Partial<MinerView>, over: Partial<NoticeInput> = {}): NoticeInput => ({
  sources: [
    platformState('twitch', signedIn, {
      status: 'idle',
      wanted: [],
      channels: [],
      campaigns: [],
      ...miner
    })
  ],
  lists,
  updates: undefined,
  updateMode: 'notify',
  issues: { twitch: undefined, kick: undefined },
  toSort: [],
  memory: memory(),
  now: NOW,
  ...over
})

const late = campaign({ endsAt: at(5) })
const queue = {
  currentNeedMinutes: 0,
  excluded: [],
  order: [],
  pieces: [
    {
      entries: [
        {
          campaignId: 'c',
          needMinutes: 180,
          startsInMinutes: 161,
          warning: { savedAtTop: true, moveAbove: { campaignId: 'o', game: 'Overwatch' } }
        }
      ]
    }
  ]
} as unknown as NonNullable<MinerView['queue']>

describe('notifications', () => {
  it('warns that a grouped game won’t finish, until the numbers change', () => {
    const miner = { campaigns: [late], queue }
    expect(buildNotices(input(miner))).toMatchObject([
      { kind: 'wontFinish', detail: 'Needs 3 h, ends 2 h 19 m after it starts' }
    ])
    const key = 'wont:twitch:c'
    const dismissed = (after: number): NoticeInput =>
      input(miner, { memory: memory({ dismissed: { [key]: [180, after] } }) })
    expect(buildNotices(dismissed(141))).toEqual([])
    expect(buildNotices(dismissed(200))).toHaveLength(1)
  })

  it('says nothing about a game in no priority group', () => {
    const miner = { campaigns: [late], queue }
    const none = { ...lists, groups: [] } as Lists
    expect(buildNotices(input(miner, { lists: none }))).toEqual([])
  })

  it('asks for a link once nothing more can be earned, and louder on the last day', () => {
    const owed = drop({ id: 'a', awaitsConnection: true })
    const earning = campaign({ drops: [owed, drop({ id: 'b', minutes: 0 })] })
    expect(buildNotices(input({ campaigns: [earning] }))).toEqual([])
    const done = campaign({ drops: [owed] })
    expect(buildNotices(input({ campaigns: [done] }))).toMatchObject([
      { kind: 'link', title: '1 drop is ready in Palia' }
    ])
    const closing = campaign({ drops: [owed], endsAt: at(-20), claimUntil: at(4) })
    expect(buildNotices(input({ campaigns: [closing] }))).toMatchObject([
      { kind: 'linkLast', title: 'Last day for 1 drop in Palia' }
    ])
  })

  it('follows a claim tried again', () => {
    const failed = campaign({ drops: [drop({ claimFailed: { at: at(-1) } as never })] })
    const retry = (phase: 'work' | 'again'): NoticeInput =>
      input(
        { campaigns: [failed] },
        {
          memory: memory({
            retries: {
              'claim:twitch:d': {
                phase,
                platform: 'twitch',
                dropId: 'd',
                drop: 'Bear',
                game: 'Palia',
                at: NOW
              }
            }
          })
        }
      )
    expect(buildNotices(retry('work'))[0]?.buttons).toMatchObject([{ busy: true }])
    expect(buildNotices(retry('again'))[0]).toMatchObject({ title: 'Still couldn’t claim Bear' })
  })

  it('holds all new games in one, until the page is opened', () => {
    const game = (name: string, hours: number): NewGame => ({
      game: name,
      since: at(-hours),
      platforms: ['twitch'],
      campaigns: [],
      sorted: false
    })
    const toSort = ['A', 'B', 'C', 'D'].map((name, i) => game(name, i + 1))
    expect(buildNotices(input({}, { toSort }))).toMatchObject([
      { title: '4 new games', detail: 'A, B and 2 more' }
    ])
    const opened = memory({ newGamesOpened: NOW })
    expect(buildNotices(input({}, { toSort, memory: opened }))).toEqual([])
  })

  it('tells of an update only when it isn’t installing itself', () => {
    const updates = { status: 'available', currentVersion: '1', version: '2' } as never
    expect(buildNotices(input({}, { updates }))).toMatchObject([{ kind: 'update' }])
    expect(buildNotices(input({}, { updates, updateMode: 'auto' }))).toEqual([])
  })
})
