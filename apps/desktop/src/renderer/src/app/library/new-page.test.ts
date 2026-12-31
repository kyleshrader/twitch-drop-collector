import { describe, expect, it } from 'vitest'
import { EXCLUDED, NOT_SET, putGames, type Lists } from '../lists'
import { barText, campaignLine, dayOf, doneText, unsortGames } from './new-page'

const NOW = new Date(2026, 11, 30, 12).getTime()
const at = (hours: number): string => new Date(NOW + hours * 3_600_000).toISOString()

const lists: Lists = {
  groups: [{ id: 'must', name: 'Must have', games: ['Rust'] }],
  exclude: [],
  added: ['Palia'],
  skipOn: [],
  neverLink: [],
  sorted: []
}

describe('New games', () => {
  it('heads each day by name', () => {
    expect(dayOf(at(-1), NOW)).toBe('Today')
    expect(dayOf(at(-24), NOW)).toBe('Yesterday')
    expect(dayOf(at(-72), NOW)).toBe('Sunday')
  })

  it('writes a campaign on one line, amber under a day', () => {
    const campaign = {
      startsAt: at(-10),
      endsAt: at(21 + 2 / 3),
      drops: [{ requiredMinutes: 60 }, { requiredMinutes: 120 }]
    } as never
    expect(campaignLine(campaign, NOW)).toEqual({
      drops: 2,
      summary: '2 drops, 2 h',
      end: 'ends in 21 h',
      soon: true
    })
  })

  it('says what a choice did', () => {
    expect(doneText('must', 'Must have')).toBe('Added to Must have')
    expect(doneText(NOT_SET, 'Not set')).toBe('Left in Not set')
    expect(barText(4, EXCLUDED, 'Excluded')).toBe('4 games won’t be collected')
  })

  it('takes a choice back, keeping what was there before it', () => {
    const put = putGames(lists, ['Palia', 'Caliber'], 'must')
    const back = unsortGames(put, ['Palia', 'Caliber'], new Set(['palia']))
    expect(back.groups[0]!.games).toEqual(['Rust'])
    expect(back.sorted).toEqual([])
    const notSet = unsortGames(putGames(lists, ['Caliber'], NOT_SET), ['Caliber'], new Set())
    expect(notSet.added).toEqual(['Palia'])
  })
})
