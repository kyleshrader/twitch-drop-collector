import { describe, expect, it } from 'vitest'
import { longDay, shortDay, shortVersion } from './format'

describe('release notes formats', () => {
  it('writes a release day as it is', () => {
    expect(longDay('2026-12-28')).toBe('December 28')
    expect(shortDay('2026-12-09')).toBe('Dec 9')
  })
  it('drops a version’s last zero only', () => {
    expect(shortVersion('46.0.0')).toBe('46.0')
    expect(shortVersion('45.1.0')).toBe('45.1')
    expect(shortVersion('10.0.1')).toBe('10.0.1')
    expect(shortVersion('1.0.0-beta.1')).toBe('1.0.0-beta.1')
  })
})
