// After "Link account": look for the link every 30 seconds for 3 minutes, and whenever the app's
// window gets the focus. After that the normal refresh of campaigns finds it.
import type { LinkCheckView } from '@tdc/ipc-contract'
import type { Clock, Logger, Scheduler } from '@tdc/kernel'

export const LINK_CHECK_EVERY_MS = 30_000
export const LINK_CHECKS = 6
/** How long a found link stays listed, for its row to say so and leave. */
export const LINKED_SHOWN_MS = 15_000

export interface LinkChecks {
  /** The user pressed Link account or Check again. */
  start(game: string): void
  /** The app's window got the focus. */
  focused(): void
  /** A normal refresh ran: `linked` says whether a game is linked now. */
  refreshed(linked: (game: string) => boolean): void
  list(): LinkCheckView[]
  stop(): void
}

interface Entry {
  view: LinkCheckView
  control: AbortController
  looking: boolean
}

export function createLinkChecks(deps: {
  /**
   * Looks once. True when the game is linked; then `claiming` and `claimed` count the drops
   * claimed because of it.
   */
  check: (
    game: string,
    progress: (claiming: number, claimed: number) => void,
    signal: AbortSignal
  ) => Promise<boolean>
  clock: Clock
  scheduler: Scheduler
  logger: Logger
  onChange: () => void
}): LinkChecks {
  const { check, clock, scheduler, logger, onChange } = deps
  const entries = new Map<string, Entry>()

  const update = (entry: Entry, patch: Partial<LinkCheckView>): void => {
    if (entry.control.signal.aborted && patch.state !== 'linked') return
    entry.view = { ...entry.view, ...patch }
    onChange()
  }

  /** Lists a found link for a moment, then forgets it. */
  const linked = (entry: Entry): void => {
    entry.control.abort()
    entry.control = new AbortController()
    update(entry, { state: 'linked' })
    void scheduler
      .sleep(LINKED_SHOWN_MS, entry.control.signal)
      .then(() => {
        entries.delete(entry.view.game)
        onChange()
      })
      .catch(() => undefined)
  }

  const look = async (entry: Entry): Promise<void> => {
    if (entry.looking || entry.view.state === 'linked') return
    entry.looking = true
    const { signal } = entry.control
    let counted: Partial<LinkCheckView> = {}
    try {
      const found = await check(
        entry.view.game,
        (claiming, claimed) => {
          counted = { claiming, claimed }
          update(entry, { state: 'linked', ...counted })
        },
        signal
      )
      if (signal.aborted) return
      update(entry, { checkedAt: clock.now().toISOString(), ...counted })
      if (found) linked(entry)
    } catch (error) {
      if (!signal.aborted) logger.warn('Checking a link failed', { error: String(error) })
    } finally {
      entry.looking = false
    }
  }

  const run = async (entry: Entry): Promise<void> => {
    const { signal } = entry.control
    for (let i = 0; i < LINK_CHECKS; i++) {
      await scheduler.sleep(LINK_CHECK_EVERY_MS, signal)
      await look(entry)
      if (signal.aborted) return
    }
    update(entry, { state: 'notYet' })
  }

  return {
    start(game) {
      const before = entries.get(game)
      before?.control.abort()
      const entry: Entry = {
        view: { game, state: 'checking', startedAt: clock.now().toISOString() },
        control: new AbortController(),
        looking: false
      }
      entries.set(game, entry)
      onChange()
      // "Check again" looks at once; the first press has only just opened the site.
      if (before?.view.state === 'notYet') void look(entry)
      run(entry).catch(() => undefined)
    },
    focused() {
      for (const entry of entries.values()) void look(entry)
    },
    refreshed(isLinked) {
      for (const entry of entries.values()) {
        if (entry.view.state !== 'linked' && !entry.looking && isLinked(entry.view.game)) {
          linked(entry)
        }
      }
    },
    list: () => [...entries.values()].map((e) => e.view),
    stop() {
      for (const entry of entries.values()) entry.control.abort()
      entries.clear()
    }
  }
}
