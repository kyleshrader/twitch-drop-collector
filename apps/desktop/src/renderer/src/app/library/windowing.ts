// Which rows of a long list are worth drawing. Thousands of covers at once make scrolling choppy.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type FocusEvent,
  type RefObject
} from 'react'

/** Rows drawn beyond the view, in pixels, so that a scroll or an arrow key finds them there. */
const SPARE_PX = 400
/** Drawn before the row height is known. */
export const FIRST_ITEMS = 60

export type Segment = { from: number; to: number } | { skipped: number }

/**
 * The rows to draw, with the ones left out between them: those in view, the first and the last
 * (Home, End and the Tab stop), and the ones beside each kept row (the focused one).
 */
export function segmentsOf(
  rows: number,
  view: { first: number; last: number },
  keep: readonly number[] = []
): Segment[] {
  if (rows <= 0) return []
  const wanted = new Set<number>([0, rows - 1])
  const from = Math.max(0, Math.min(view.first, rows - 1))
  const to = Math.max(from, Math.min(view.last, rows - 1))
  for (let row = from; row <= to; row++) wanted.add(row)
  for (const row of keep) {
    for (let near = row - 1; near <= row + 1; near++) {
      if (near >= 0 && near < rows) wanted.add(near)
    }
  }
  const segments: Segment[] = []
  let next = 0
  for (const row of [...wanted].sort((a, b) => a - b)) {
    const last = segments.at(-1)
    if (row === next && last && 'from' in last) {
      last.to = row + 1
    } else {
      if (row > next) segments.push({ skipped: row - next })
      segments.push({ from: row, to: row + 1 })
    }
    next = row + 1
  }
  return segments
}

const scrollerOf = (el: HTMLElement): HTMLElement | null => {
  for (let at = el.parentElement; at; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at
  }
  return null
}

export interface Drawn {
  /** In items, not rows. */
  segments: readonly Segment[]
  /** How tall the space standing in for `rows` skipped rows is. */
  space: (rows: number) => number
  onFocus: (event: FocusEvent) => void
  onBlur: (event: FocusEvent) => void
}

/**
 * The items of a grid (or a one-column list) to draw. Each drawn item's root carries data-at with
 * its index, and all rows are as tall as each other.
 */
export function useWindowed(
  container: RefObject<HTMLElement | null>,
  count: number,
  keepItem?: number
): Drawn {
  const [size, setSize] = useState({ cols: 1, pitch: 0, gap: 0 })
  const [view, setView] = useState({ first: 0, last: -1 })
  const [focused, setFocused] = useState<number>()

  const measure = useCallback(() => {
    const el = container.current
    if (!el) return
    const item = el.querySelector<HTMLElement>('[data-at]')
    const scroller = scrollerOf(el)
    if (!item || !scroller || item.offsetHeight === 0) return
    const style = getComputedStyle(el)
    const grid = style.display === 'grid'
    const cols = grid ? Math.max(1, style.gridTemplateColumns.split(' ').length) : 1
    const gap = parseFloat(style.rowGap) || 0
    const pitch = item.offsetHeight + gap
    const top = scroller.getBoundingClientRect().top - el.getBoundingClientRect().top
    const first = Math.floor((top - SPARE_PX) / pitch)
    const last = Math.floor((top + scroller.clientHeight + SPARE_PX) / pitch)
    setSize((was) =>
      was.cols === cols && was.pitch === pitch && was.gap === gap ? was : { cols, pitch, gap }
    )
    setView((was) => (was.first === first && was.last === last ? was : { first, last }))
  }, [container])

  // After every draw: a section above may have opened or closed, which moves this one.
  useLayoutEffect(measure)
  useEffect(() => {
    const el = container.current
    if (!el) return
    const scroller = scrollerOf(el)
    scroller?.addEventListener('scroll', measure, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if (scroller) observer.observe(scroller)
    return () => {
      scroller?.removeEventListener('scroll', measure)
      observer.disconnect()
    }
  }, [container, measure])

  const { cols, pitch, gap } = size
  const rows = Math.ceil(count / cols)
  const keep = [focused, keepItem]
    .filter((n): n is number => n !== undefined && n >= 0 && n < count)
    .map((n) => Math.floor(n / cols))
  const segments: Segment[] =
    pitch === 0
      ? count > 0
        ? [{ from: 0, to: Math.min(count, FIRST_ITEMS) }]
        : []
      : segmentsOf(rows, view, keep).map((s) =>
          'skipped' in s ? s : { from: s.from * cols, to: Math.min(count, s.to * cols) }
        )
  return {
    segments,
    space: (skipped) => Math.max(0, skipped * pitch - gap),
    onFocus: (event) => {
      const at = (event.target as HTMLElement).closest<HTMLElement>('[data-at]')?.dataset['at']
      if (at !== undefined) setFocused(Number(at))
    },
    onBlur: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined)
    }
  }
}
