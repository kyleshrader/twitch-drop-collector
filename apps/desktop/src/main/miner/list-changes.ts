// Which games changed lists between two versions of a platform's settings, for the History page.
import type { Settings } from '@tdc/config'

type Lists = Pick<Settings['mining'], 'priority' | 'exclude'>

export function listChanges(next: Lists, previous: Lists): { game: string; list: string }[] {
  // Looked up in sets: the lists hold thousands of games.
  const listOf = ({ priority, exclude }: Lists): ((game: string) => string) => {
    const ranked = new Set(priority)
    const excluded = new Set(exclude)
    return (game) => (ranked.has(game) ? 'priority' : excluded.has(game) ? 'excluded' : 'notSet')
  }
  const after = listOf(next)
  const before = listOf(previous)
  const games = new Set([next, previous].flatMap((l) => [...l.priority, ...l.exclude]))
  return [...games].flatMap((game) =>
    after(game) === before(game) ? [] : [{ game, list: after(game) }]
  )
}
