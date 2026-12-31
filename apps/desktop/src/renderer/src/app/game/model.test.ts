import { describe, expect, it } from 'vitest'
import type { CampaignTimes } from '../library/queue'
import type { PlatformCampaign } from '../platform'
import { dropLines, earlierCampaigns, liveCampaigns, rowOf, type RowInput } from './model'

const NOW = Date.parse('2026-12-29T14:00:00Z')

const drop = (id: string, requiredMinutes: number, minutes: number, claimed = false) => ({
  id,
  name: id,
  requiredMinutes,
  minutes,
  claimed
})

const campaign = (id: string, endsAt: string): PlatformCampaign =>
  ({
    platform: 'twitch',
    id,
    state: 'active',
    linked: true,
    badgesEmotes: false,
    startsAt: '2026-12-01T00:00:00Z',
    endsAt,
    drops: [drop('a', 60, 60, true), drop('b', 120, 79), drop('c', 180, 79)]
  }) as unknown as PlatformCampaign

const times: CampaignTimes = {
  state: 'collecting',
  start: 0,
  finish: 101,
  warning: false,
  current: 'b',
  due: new Map([
    ['b', 41],
    ['c', 101]
  ])
}

describe('a campaign on the game page', () => {
  const c = campaign('x', '2027-01-07T00:00:00Z')

  it('gives each drop its own minutes and where it stands', () => {
    const lines = dropLines(c, times, NOW)
    expect(lines.map((l) => [l.state, l.minutes])).toEqual([
      ['claimed', '60 / 60 min'],
      ['current', '19 / 60 min'],
      ['waiting', '0 / 60 min']
    ])
    expect(lines[0]!.status).toBe('Claimed')
    expect(lines[1]!.status).toBe('41 m left')
    expect(lines[2]!.status).toMatch(/^Due /)
  })

  it('lists each past campaign once, newest first, leaving out the running ones', () => {
    const older = campaign('old', '2026-10-01T00:00:00Z')
    const newer = campaign('new', '2026-11-01T00:00:00Z')
    expect(earlierCampaigns([older, c], [newer, older], [c]).map((x) => x.id)).toEqual([
      'new',
      'old'
    ])
  })
})

describe('a campaign’s row', () => {
  const c = campaign('x', '2027-01-07T00:00:00Z')
  const base: RowInput = {
    campaign: c,
    times: undefined,
    notMined: undefined,
    now: NOW,
    channel: 'coldsnap',
    game: 'Rust',
    platformName: 'Kick',
    excluded: false,
    notSet: false,
    platformOff: false,
    expired: false,
    skipped: false,
    never: false,
    owedUntil: undefined,
    inGroup: true,
    enableUnlinked: true,
    enableBadges: true,
    priorityOnly: false
  }
  const queued: CampaignTimes = { ...times, state: 'queued', start: 60 }
  const unlinked = { ...c, linked: false }
  const of = (more: Partial<RowInput>) => rowOf({ ...base, ...more })

  it('says what it is doing and offers the button for it', () => {
    expect(of({ times })).toMatchObject({
      why: 'Watching coldsnap',
      channels: 'change',
      collectNow: false
    })
    expect(of({ times: queued })).toMatchObject({ state: 'next', collectNow: true })
    expect(of({})).toMatchObject({ state: 'nolive', channels: 'watch', collectNow: false })
    expect(of({ campaign: { ...c, state: 'upcoming' } }).state).toBe('soon')
  })

  it('warns about not finishing only in a priority group', () => {
    const late = { ...queued, warning: true }
    const soon = { ...c, endsAt: new Date(NOW + 199 * 60_000).toISOString() }
    expect(of({ campaign: soon, times: late }).why).toBe('Ends 2 h 19 m after it starts')
    expect(of({ times: late, inGroup: false }).state).toBe('next')
  })

  it('says when it ends before its turn', () => {
    const over = { ...c, endsAt: new Date(NOW + 60_000 * 60).toISOString() }
    expect(of({ campaign: over, times: { ...queued, warning: true } }).why).toBe(
      'Ends before its turn'
    )
  })

  it('says the session expired where it would say what it is doing', () => {
    expect(of({ expired: true, times }).chip).toEqual({ text: 'Session expired', tone: 'warn' })
    const all = { ...c, drops: [{ ...c.drops[0]!, claimed: true }] }
    expect(of({ expired: true, campaign: all }).state).toBe('done')
    expect(of({ expired: true, excluded: true }).fix).toBe('include')
  })

  it('says why it isn’t collected, with the fix', () => {
    expect(of({ excluded: true, times }).fix).toBe('include')
    expect(of({ platformOff: true })).toMatchObject({
      why: 'Collecting on Kick is off for Rust',
      fix: 'turnOn'
    })
    expect(of({ skipped: true }).fix).toBe('includeAgain')
    expect(of({ campaign: unlinked, enableUnlinked: false }).fix).toBe('settings')
    expect(of({ priorityOnly: true, notSet: true }).why).toBe('Not set games are off')
    expect(of({ notMined: 'cantFinish' })).toMatchObject({ state: 'cant', fix: 'settings' })
    expect(of({ campaign: unlinked, never: true }).fix).toBe('askAgain')
    expect(of({ campaign: unlinked, notMined: 'noProgress' }).fix).toBe('link')
    expect(of({ campaign: unlinked, owedUntil: '2026-12-30T18:00:00Z' }).fix).toBe('linkOwed')
  })

  it('tags an unlinked campaign unless the row already says so', () => {
    expect(of({ campaign: unlinked, times: queued }).unlinked).toBe(true)
    expect(of({ campaign: unlinked, never: true }).unlinked).toBe(false)
  })

  it('keeps an ended one in sight while its drops wait for the link', () => {
    const waiting = {
      ...campaign('w', '2026-12-29T10:00:00Z'),
      linked: false,
      claimUntil: '2026-12-30T10:00:00Z',
      drops: [{ ...drop('a', 60, 60), awaitsConnection: true }]
    } as PlatformCampaign
    expect(liveCampaigns([waiting], new Map(), NOW).map((x) => x.id)).toEqual(['w'])
  })
})
