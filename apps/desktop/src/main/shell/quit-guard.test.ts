import type { Logger } from '@tdc/kernel'
import { describe, expect, it, vi } from 'vitest'
import { createQuitGuard } from './quit-guard'

function setup(options: { games?: string[]; asks?: boolean; canAsk?: boolean } = {}) {
  const logger = { error: vi.fn() } as unknown as Logger
  const deps = {
    collecting: vi.fn(() => options.games ?? ['Rust']),
    askBeforeQuit: vi.fn(() => options.asks ?? true),
    stopAsking: vi.fn(),
    ask: vi.fn(() => options.canAsk ?? true),
    quit: vi.fn(),
    logger
  }
  return { guard: createQuitGuard(deps), ...deps }
}

describe('quitting', () => {
  it('asks while something is being collected', () => {
    const { guard, ask } = setup()
    expect(guard.holds()).toBe(true)
    expect(ask).toHaveBeenCalledWith({ games: ['Rust'] })
  })

  it.each([
    ['nothing is collected', { games: [] }],
    ['the setting is off', { asks: false }],
    ['no window can ask', { canAsk: false }]
  ])('just quits when %s', (_name, options) => {
    expect(setup(options).guard.holds()).toBe(false)
  })

  it('never blocks a second try', () => {
    const { guard } = setup()
    guard.holds()
    expect(guard.holds()).toBe(false)
  })

  it('asks again after Keep running, and saves nothing', () => {
    const { guard, stopAsking, quit } = setup()
    guard.holds()
    expect(guard.answer({ quit: false, dontAskAgain: true })).toBe(false)
    expect(stopAsking).not.toHaveBeenCalled()
    expect(quit).not.toHaveBeenCalled()
    expect(guard.holds()).toBe(true)
  })

  it('quits on Quit, saving "Don’t ask again"', () => {
    const { guard, stopAsking, quit } = setup()
    guard.holds()
    expect(guard.answer({ quit: true, dontAskAgain: true })).toBe(true)
    expect(stopAsking).toHaveBeenCalled()
    expect(quit).toHaveBeenCalled()
    expect(guard.holds()).toBe(false)
  })

  it('never holds a shutdown or an update install', () => {
    const { guard, ask } = setup()
    guard.allow()
    expect(guard.holds()).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })

  it('quits when asking fails', () => {
    const { guard, ask } = setup()
    ask.mockImplementation(() => {
      throw new Error('gone')
    })
    expect(guard.holds()).toBe(false)
  })
})
