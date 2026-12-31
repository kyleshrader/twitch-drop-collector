import { describe, expect, it } from 'vitest'
import type { CampaignTimes } from '../library/queue'
import type { PlatformCampaign } from '../platform'
import { chipOf, dropLines, earlierCampaigns } from './model'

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

  it('names the state it is in', () => {
    expect(chipOf(c, times, NOW)).toEqual({ text: 'Collecting', tone: 'on' })
    expect(chipOf(c, { ...times, state: 'queued', warning: true }, NOW)?.tone).toBe('warn')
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
