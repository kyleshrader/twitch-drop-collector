// Reordering Up next. A move in an automatic sort is remembered on top of it; in a custom order it
// changes the order itself. These only shuffle IDs: main builds the queue again from what's saved.

export type Direction = -1 | 1

/** Moves `moving` (in their order) to just before `before`, or to the end. */
export function placeBefore(
  order: readonly string[],
  moving: readonly string[],
  before: string | undefined
): string[] {
  const set = new Set(moving)
  const rest = order.filter((id) => !set.has(id))
  const at = before === undefined ? -1 : rest.indexOf(before)
  if (at === -1) return [...rest, ...moving]
  return [...rest.slice(0, at), ...moving, ...rest.slice(at)]
}

/** Moves `moving` to just after the last of `after`. */
export function placeAfter(
  order: readonly string[],
  moving: readonly string[],
  after: readonly string[]
): string[] {
  const set = new Set(moving)
  const rest = order.filter((id) => !set.has(id))
  const last = Math.max(-1, ...after.map((id) => rest.indexOf(id)))
  if (last === -1) return [...rest, ...moving]
  return [...rest.slice(0, last + 1), ...moving, ...rest.slice(last + 1)]
}

/** Where a one-place step puts a campaign: before the one above, or after the one below. */
export function stepTarget(
  rows: readonly string[],
  id: string,
  direction: Direction
): { above: string; after: boolean } | undefined {
  const at = rows.indexOf(id)
  const above = rows[at + direction]
  return at < 0 || above === undefined ? undefined : { above, after: direction > 0 }
}

/** The order with a campaign put before or after another. */
export const dropAt = (
  order: readonly string[],
  id: string,
  target: string,
  after: boolean
): string[] =>
  id === target
    ? [...order]
    : after
      ? placeAfter(order, [id], [target])
      : placeBefore(order, [id], target)

/** A move made by hand replaces the campaign's earlier one, and comes last. */
export const addMove = <M extends { id: string }>(moves: readonly M[], move: M): M[] => [
  ...moves.filter((m) => m.id !== move.id),
  move
]

/** Collect now in a custom order: the campaign goes to the very top. */
export const toTop = (order: readonly string[], campaignId: string): string[] =>
  placeBefore(order, [campaignId], order[0])
