import { describe, expect, it } from 'vitest'
import {
  ago,
  dateBucket,
  dateRange,
  dropLeft,
  duration,
  hoursMinutes,
  progressText,
  timeWatched
} from './format'

// Local times, so the test holds in any time zone. Wednesday 18 November 2026, 15:00.
const NOW = new Date(2026, 10, 18, 15, 0).getTime()
const at = (month: number, day: number, hour = 12): string =>
  new Date(2026, month, day, hour).toISOString()

describe('a drop’s progress', () => {
  it('is in minutes, and in whole hours from 10', () => {
    expect(progressText(38.7, 60)).toBe('38 / 60 min')
    expect(progressText(90, 599)).toBe('90 / 599 min')
    expect(progressText(119, 15_000)).toBe('1 / 250 h')
    expect(dropLeft(14_881)).toBe('248 h')
    expect(dropLeft(185)).toBe('3 h 5 m')
  })
})

describe('date headings', () => {
  it('sorts times into today, yesterday, this and last week, this and last month, older', () => {
    expect(dateBucket(at(10, 18, 1), NOW)).toBe('today')
    expect(dateBucket(at(10, 17, 23), NOW)).toBe('yesterday')
    // The week starts on Monday 16 November.
    expect(dateBucket(at(10, 16, 9), NOW)).toBe('thisWeek')
    expect(dateBucket(at(10, 15), NOW)).toBe('lastWeek')
    expect(dateBucket(at(10, 9), NOW)).toBe('lastWeek')
    expect(dateBucket(at(10, 8), NOW)).toBe('thisMonth')
    expect(dateBucket(at(9, 1), NOW)).toBe('lastMonth')
    expect(dateBucket(at(8, 30), NOW)).toBe('older')
  })

  it('lets yesterday win over last week on a Monday', () => {
    const monday = new Date(2026, 10, 16, 10).getTime()
    expect(dateBucket(at(10, 15), monday)).toBe('yesterday')
    expect(dateBucket(at(10, 14), monday)).toBe('lastWeek')
  })
})

describe('durations', () => {
  it('writes hours and minutes without zeros', () => {
    expect(hoursMinutes(22)).toBe('22 m')
    expect(hoursMinutes(180)).toBe('3 h')
    expect(hoursMinutes(604)).toBe('10 h 4 m')
    expect(hoursMinutes(3000)).toBe('50 h')
  })

  it('counts an ending in whole hours from 10 hours and whole days from 48', () => {
    expect(duration(599)).toBe('9 h 59 m')
    expect(duration(26 * 60 + 50)).toBe('26 h')
    expect(duration(3 * 1440 - 1)).toBe('2 d')
    expect(duration(9 * 1440)).toBe('9 d')
  })

  it('writes time watched in days and hours', () => {
    expect(timeWatched(8 * 1440 + 4 * 60 + 5)).toBe('8 d 4 h')
    expect(timeWatched(22 * 60)).toBe('22 h')
  })

  it('writes how long ago, and date ranges', () => {
    expect(ago(at(10, 18, 13), NOW)).toBe('2 h ago')
    expect(dateRange(at(11, 17), at(11, 31))).toBe('Dec 17 – Dec 31')
  })
})
