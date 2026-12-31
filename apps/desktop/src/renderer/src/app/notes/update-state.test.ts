import { describe, expect, it } from 'vitest'
import { offeredVersion, updateButtons, updateCard, updateLine, updateState } from './update-state'

type UpdateView = Parameters<typeof updateState>[0]

const view = (patch: Partial<UpdateView>): UpdateView => ({
  status: 'upToDate',
  currentVersion: '46.0.0',
  dismissed: false,
  skipped: false,
  ...patch
})
const now = new Date(2026, 11, 30, 12).getTime()
const today = new Date(2026, 11, 30, 9, 12).getTime()
const labels = (u: UpdateView): string[] => updateButtons(updateState(u)).map((b) => b.label)

describe('the app update', () => {
  it('tells a failed download from a failed check', () => {
    expect(updateState(view({ status: 'error', failedAt: 'download' }))).toBe('failed')
    expect(updateState(view({ status: 'error', failedAt: 'check' }))).toBe('checkFailed')
  })
  it('offers a skipped version again, but not to the bell', () => {
    const skipped = view({ status: 'available', version: '46.1.0', skipped: true })
    expect(updateCard(skipped, now).title).toBe('46.1.0 is skipped')
    expect(labels(skipped)).toEqual(['Download anyway'])
  })
  it('words the card and the row', () => {
    const available = view({ status: 'available', version: '46.1.0', lastChecked: today })
    expect(updateCard(available, now).detail).toBe('You have 46.0.0. Checked today, 9:12 AM')
    expect(labels(available)).toEqual(['Skip this version', 'Download'])
    expect(updateLine(view({ lastChecked: today }), now)).toBe('Checked today, 9:12 AM')
    const loading = view({ status: 'downloading', version: '46.1.0', percent: 41.6 })
    expect(updateLine(loading, now)).toBe('Downloading 46.1.0, 42%')
  })
  it('knows which newer version there is', () => {
    expect(offeredVersion(view({ status: 'ready', version: '46.1.0' }))).toBe('46.1.0')
    expect(offeredVersion(view({ status: 'upToDate', version: '46.1.0' }))).toBeUndefined()
  })
})
