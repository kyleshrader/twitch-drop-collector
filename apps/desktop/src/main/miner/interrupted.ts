// Collect now stops what was being collected; that campaign is next in line. This works out what
// to save as `queue.interrupted` after a settings change.
import type { Settings } from '@tdc/config'

type Queue = Settings['queue']

/** The new value of `interrupted`, or undefined to leave it. `current` is being collected now. */
export function interruptedAfter(
  next: Queue,
  previous: Queue,
  current: string | undefined
): string | undefined {
  if (next.focus !== previous.focus) {
    // Canceling keeps it: the interrupted campaign goes back to the front.
    if (next.focus === '') return undefined
    const stopped = current && current !== next.focus ? current : previous.focus
    return stopped === next.interrupted ? undefined : stopped
  }
  // Arranging the queue by hand says what comes next.
  const arranged =
    next.sort !== previous.sort ||
    JSON.stringify([next.order, next.moves]) !== JSON.stringify([previous.order, previous.moves])
  return arranged && next.interrupted !== '' ? '' : undefined
}
