import { describe, expect, it } from 'vitest'
import packageJson from '../../../../../package.json'
import { popupNotes, unseenNotes, VERSION_NOTES, type VersionNotes } from './versions'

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

describe('popupNotes', () => {
  const version = (v: string, changes = ['x']): VersionNotes => ({ version: v, intro: '', changes })
  const all = [version('3.0.0'), version('2.1.0', []), version('2.0.0'), version('1.0.0')]

  it('shows the installed version, and the ones skipped on the way', () => {
    const popup = popupNotes('1.0.0', '3.0.0', all)
    expect(popup?.notes.version).toBe('3.0.0')
    expect(popup?.since).toBe('1.0.0')
    expect(popup?.also.map((n) => n.version)).toEqual(['2.0.0'])
  })
  it('stays closed for a version without notes', () => {
    expect(popupNotes('1.0.0', '2.1.0', all)).toBeUndefined()
    expect(popupNotes('3.0.0', '3.0.0', all)).toBeUndefined()
  })
})
