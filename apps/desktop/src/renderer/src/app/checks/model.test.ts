import { describe, expect, it } from 'vitest'
import {
  answeredRate,
  days,
  daysSummary,
  expectedAndGot,
  fieldLine,
  problemEffect,
  problemTitle,
  reportText
} from './model'

type Health = Parameters<typeof days>[0]
type Issue = Parameters<typeof problemTitle>[1]

const day = (date: string, ok: number, failed = 0, outage = false) => ({ date, ok, failed, outage })
const health: Health = {
  days: [
    day('2026-12-11', 0),
    day('2026-12-12', 406, 6),
    day('2026-12-13', 0, 30, true),
    day('2026-12-14', 400)
  ],
  outages: [
    {
      startAt: new Date(2026, 11, 13, 8).toISOString(),
      endAt: new Date(2026, 11, 13, 11).toISOString(),
      ongoing: false,
      endpoints: []
    }
  ]
}

const issue: Issue = {
  id: 'a',
  severity: 'warning',
  source: 'gql',
  endpoint: 'Inventory',
  kind: 'shape',
  summary: 'The response doesn’t match what the app expects (1 difference)',
  checks: [
    {
      path: 'dropCampaignsInProgress.0.endAt',
      message: 'Invalid input',
      expected: { type: 'string' },
      actual: 1799344800
    }
  ],
  firstAt: '2026-12-30T13:00:00.000Z',
  lastAt: '2026-12-30T13:52:00.000Z',
  count: 3
}

describe('the last 30 days', () => {
  it('words each day', () => {
    expect(days(health).map((d) => d.label)).toEqual([
      'December 11, not checked',
      'December 12, 6 of 412 failed',
      'December 13, didn’t answer for 3 h',
      'December 14, all answered'
    ])
    expect(daysSummary('twitch', health)).toBe(
      'Some requests failed on December 12. Twitch didn’t answer on December 13'
    )
  })
  it('never rounds a failure up to 100%', () => {
    expect(answeredRate(health)).toBe('95.7%')
    expect(answeredRate({ days: [day('2026-12-14', 99999, 1)], outages: [] })).toBe('99.9%')
    expect(answeredRate({ days: [day('2026-12-14', 0)], outages: [] })).toBeUndefined()
  })
})

describe('a problem', () => {
  it('words what changed', () => {
    expect(problemTitle('twitch', issue)).toBe('Inventory changed')
    expect(problemEffect('twitch', issue)).toBe('Collecting still works, but it could stop')
    expect(fieldLine(issue.checks[0]!)).toBe(
      'dropCampaignsInProgress[0].endAt is a number. It should be text'
    )
    expect(expectedAndGot(issue.checks[0]!)).toEqual({
      expected: '{\n  "endAt": "text"\n}',
      got: '{\n  "endAt": 1799344800\n}'
    })
  })
  it('words a field that may also be null', () => {
    const check = { ...issue.checks[0]!, expected: { type: ['string', 'null'] } }
    expect(fieldLine(check)).toBe('dropCampaignsInProgress[0].endAt is a number. It should be text')
  })
  it('words a refused search', () => {
    const search = { ...issue, endpoint: 'SearchGames', kind: 'http', severity: 'error' } as const
    expect(problemTitle('twitch', search)).toBe('Search games failed')
    expect(problemEffect('twitch', search)).toBe('You can’t add games from Twitch')
  })
  it('puts it all in the copied report', () => {
    expect(reportText('twitch', issue)).toContain('Twitch: Inventory changed')
    expect(reportText('twitch', issue)).toContain('"endAt": 1799344800')
  })
})
