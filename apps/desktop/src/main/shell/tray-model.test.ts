import type { AuthStateView, MinerView } from '@tdc/ipc-contract'
import { describe, expect, it } from 'vitest'
import { collectingGames, platformStatus, type PlatformInput } from './platform-state'
import { paintBadge, timeLeft, trayContent, type TrayState } from './tray-model'

const signedIn: AuthStateView = {
  status: 'signedIn',
  user: { id: '1', login: 'me' },
  verified: true
}
const base: MinerView = { status: 'idle', wanted: [], channels: [], campaigns: [] }

const drop = (id: string, minutes: number, requiredMinutes: number) => ({
  id,
  name: id,
  minutes,
  requiredMinutes,
  claimed: false,
  awaitsConnection: false,
  rewards: [],
  startsAt: '2026-12-01T00:00:00Z',
  endsAt: '2027-01-01T00:00:00Z'
})

const watching = (game: string): MinerView => ({
  ...base,
  status: 'watching',
  active: { campaignId: 'c', campaign: 'Drops', game, drop: drop('b', 98, 120) },
  campaigns: [
    {
      id: 'c',
      name: 'Drops',
      game,
      gameId: 'g',
      state: 'active',
      linked: true,
      startsAt: '2026-12-01T00:00:00Z',
      endsAt: '2027-01-01T00:00:00Z',
      allowListed: false,
      allowedChannels: [],
      badgesEmotes: false,
      drops: [drop('a', 60, 60), drop('b', 98, 120)]
    }
  ]
})

const on = (miner: MinerView, auth: AuthStateView = signedIn): PlatformInput => ({ auth, miner })
const out = on(base, { status: 'signedOut' })
const state = (patch: Partial<TrayState> = {}): TrayState => ({
  twitch: on(watching('Black Desert')),
  kick: out,
  miniOpen: false,
  ...patch
})
const labels = (s: TrayState): string[] =>
  trayContent(s).menu.map((item) => (item.kind === 'separator' ? '—' : item.label))

describe('the tray menu', () => {
  it('has the design’s items in order', () => {
    expect(labels(state({ readyVersion: '46.1.0' }))).toEqual([
      'Open Stream Drop Collector',
      'Mini player',
      '—',
      'Twitch: Black Desert, 22 m',
      'Pause Twitch',
      '—',
      'Sign in to Kick',
      '—',
      'Restart to install 46.1.0',
      'Settings',
      'Quit'
    ])
  })

  it('checks Mini player while it shows', () => {
    const item = trayContent(state({ miniOpen: true })).menu[1]
    expect(item).toMatchObject({ label: 'Mini player', checked: true })
  })

  it.each<[string, PlatformInput, string[]]>([
    ['paused', on({ ...base, userPaused: true }), ['Twitch: paused', 'Resume Twitch']],
    ['offline', on({ ...base, status: 'paused' }), ['Twitch: offline', 'Pause Twitch']],
    [
      'a problem',
      on({ ...base, status: 'error', problem: { since: 'x' } }),
      ['Twitch: trying again', 'Pause Twitch']
    ],
    [
      'expired',
      on(base, { status: 'signedOut', reason: 'expired' }),
      ['Twitch: session expired', 'Sign in to Twitch']
    ],
    ['nothing to collect', on(base), ['Twitch: nothing to collect']],
    [
      'nothing to watch',
      on({
        ...watching('Rust'),
        status: 'idle',
        active: undefined,
        queue: {
          pieces: [
            {
              key: 'k',
              game: 'Rust',
              list: 'priority',
              split: false,
              focus: false,
              entries: [
                {
                  campaignId: 'c',
                  needMinutes: 1,
                  isNew: false,
                  mined: true,
                  progressesWith: []
                }
              ]
            }
          ],
          excluded: [],
          order: ['c'],
          currentNeedMinutes: 0
        }
      }),
      ['Twitch: nothing to watch', 'Pause Twitch']
    ]
  ])('says why a platform is stopped: %s', (_name, twitch, expected) => {
    expect(labels(state({ twitch })).slice(3, 3 + expected.length)).toEqual(expected)
  })
})

describe('the tooltip', () => {
  it('has a line per signed-in platform', () => {
    expect(trayContent(state({ kick: on(watching('Rust')) })).tooltip).toBe(
      'Stream Drop Collector\nTwitch: Black Desert, 22 m\nKick: Rust, 22 m'
    )
    expect(trayContent(state({ twitch: out })).tooltip).toBe('Stream Drop Collector')
  })

  it('cuts each game at 30 and the whole at 127', () => {
    const long = on(watching('A Game With A Very Long Name Indeed, Volume Two'))
    const { tooltip } = trayContent(state({ twitch: long, kick: long }))
    expect(tooltip.split('\n')[1]).toBe('Twitch: A Game With A Very Long Name…, 22 m')
    expect(tooltip.length).toBeLessThanOrEqual(127)
  })
})

describe('what is being collected', () => {
  it('names each game once, only while watching', () => {
    expect(collectingGames([on(watching('Rust')), on(watching('Rust'))])).toEqual(['Rust'])
    expect(collectingGames([on({ ...watching('Rust'), userPaused: true }), out])).toEqual([])
    expect(platformStatus(on(base, { status: 'restoring' }))).toEqual({ kind: 'checking' })
  })
})

describe('time left', () => {
  it('leaves out zeros', () => {
    expect([22, 180, 604].map(timeLeft)).toEqual(['22 m', '3 h', '10 h 4 m'])
  })
})

describe('the badge', () => {
  it('is painted in the bottom right corner only', () => {
    const size = 32
    const bitmap = new Uint8Array(size * size * 4)
    paintBadge(bitmap, size, [1, 2, 3])
    const at = (x: number, y: number) => [...bitmap.slice((y * size + x) * 4).slice(0, 4)]
    expect(at(0, 0)).toEqual([0, 0, 0, 0])
    expect(at(24, 24)).toEqual([3, 2, 1, 255])
  })
})
