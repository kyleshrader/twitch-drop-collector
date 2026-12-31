import { createManualTime } from '@tdc/kernel/testing'
import { describe, expect, it, vi } from 'vitest'
import { createLinkChecks, LINK_CHECK_EVERY_MS, LINKED_SHOWN_MS } from './link-checks'

function setup() {
  const time = createManualTime()
  const state = { linked: false }
  const check = vi.fn(async (_game: string, progress: (a: number, b: number) => void) => {
    if (state.linked) progress(2, 2)
    return state.linked
  })
  const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  const links = createLinkChecks({
    check,
    clock: time.clock,
    scheduler: time.scheduler,
    logger,
    onChange: () => {}
  })
  return { time, state, check, links }
}

describe('link checks', () => {
  it('looks every 30 seconds for three minutes, then says not yet', async () => {
    const { time, check, links } = setup()
    links.start('Rust')
    expect(check).not.toHaveBeenCalled()
    for (let i = 0; i < 6; i++) await time.advance(LINK_CHECK_EVERY_MS)
    expect(check).toHaveBeenCalledTimes(6)
    expect(links.list()).toMatchObject([{ game: 'Rust', state: 'notYet' }])
    await time.advance(LINK_CHECK_EVERY_MS)
    expect(check).toHaveBeenCalledTimes(6)
  })

  it('looks when the window gets the focus, and lists a found link for a moment', async () => {
    const { time, state, links } = setup()
    links.start('Rust')
    state.linked = true
    links.focused()
    await time.advance(0)
    expect(links.list()).toMatchObject([{ state: 'linked', claiming: 2, claimed: 2 }])
    await time.advance(LINKED_SHOWN_MS)
    expect(links.list()).toEqual([])
  })

  it('takes a link the normal refresh found', async () => {
    const { links } = setup()
    links.start('Rust')
    links.refreshed(() => true)
    expect(links.list()).toMatchObject([{ state: 'linked' }])
    links.stop()
  })
})
