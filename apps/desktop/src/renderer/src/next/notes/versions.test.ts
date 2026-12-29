import { describe, expect, it } from 'vitest'
import packageJson from '../../../../../package.json'
import { unseenNotes, VERSION_NOTES, type VersionNotes } from './versions'

describe('version notes', () => {
  it('has notes for this version, at the top', () => {
    expect(VERSION_NOTES[0]?.version).toBe(packageJson.version)
  })

  it('has a date for every version already released', () => {
    const dates = VERSION_NOTES.slice(1).map((n) => n.date)
    expect(dates.every((d) => /^\d{4}-\d\d-\d\d$/.test(d ?? ''))).toBe(true)
    expect(dates).toEqual([...dates].sort().reverse())
  })
})

describe('unseenNotes', () => {
  const all: VersionNotes[] = ['3.0.0', '2.0.0', '1.0.0'].map((version) => ({
    version,
    intro: '',
    changes: []
  }))
  const shown = (seen: string, current: string): string[] =>
    unseenNotes(seen, current, all).map((n) => n.version)

  it('shows every version since the last one seen, newest first', () => {
    expect(shown('1.0.0', '3.0.0')).toEqual(['3.0.0', '2.0.0'])
    expect(shown('1.0.0', '2.0.0')).toEqual(['2.0.0'])
  })
  it('shows nothing twice, or after going back to an older version', () => {
    expect(shown('3.0.0', '3.0.0')).toEqual([])
    expect(shown('3.0.0', '2.0.0')).toEqual([])
  })
  it('shows only the newest when the last one seen isn’t known', () => {
    expect(shown('', '3.0.0')).toEqual(['3.0.0'])
  })
})
