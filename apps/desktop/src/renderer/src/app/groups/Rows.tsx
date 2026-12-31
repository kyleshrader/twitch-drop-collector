// The tiles or rows of one section. A group can hold thousands of games, so above a size only
// those near what's in view are in the page, with empty room kept for the others.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import styles from './Groups.module.css'

/** Up to this many are all drawn. */
const ALL_UP_TO = 120
const MIN_TILE = 94
const GAP = 12
const LINE_HEIGHT = 40
/** Rows drawn beyond the view, each way. */
const SPARE = 4

interface Range {
  first: number
  end: number
  columns: number
  rowHeight: number
}

export function Rows(props: {
  count: number
  list: boolean
  render: (index: number) => ReactNode
  /** While something is dragged: what's drawn stays, or the drag would lose its source. */
  keep: boolean
  /** An index to scroll to and draw. */
  reveal: number | undefined
}): ReactNode {
  const { count, list, render, keep, reveal } = props
  const windowed = count > ALL_UP_TO
  const box = useRef<HTMLDivElement>(null)
  const [range, setRange] = useState<Range>()
  const kept = useRef(keep)
  useLayoutEffect(() => {
    kept.current = keep
  })

  useLayoutEffect(() => {
    const el = box.current
    const scroller = el?.closest<HTMLElement>('[data-scroll]')
    if (!windowed || !el || !scroller) return
    const measure = (): void => {
      const width = el.clientWidth
      const columns = list ? 1 : Math.max(1, Math.floor((width + GAP) / (MIN_TILE + GAP)))
      const rowHeight = list
        ? LINE_HEIGHT
        : ((width - (columns - 1) * GAP) / columns) * (4 / 3) + GAP
      const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top
      const rows = Math.ceil(count / columns)
      let first = Math.min(rows, Math.max(0, Math.floor(-top / rowHeight) - SPARE))
      let end = Math.min(
        rows,
        Math.max(0, Math.ceil((scroller.clientHeight - top) / rowHeight) + SPARE)
      )
      setRange((was) => {
        if (kept.current && was && was.columns === columns) {
          first = Math.min(first, was.first)
          end = Math.max(end, was.end)
        }
        return was?.first === first &&
          was.end === end &&
          was.columns === columns &&
          was.rowHeight === rowHeight
          ? was
          : { first, end, columns, rowHeight }
      })
    }
    measure()
    const resized = new ResizeObserver(measure)
    resized.observe(el)
    // Sections above grow and shrink, which moves this one without a scroll.
    if (scroller.firstElementChild) resized.observe(scroller)
    scroller.addEventListener('scroll', measure, { passive: true })
    return () => {
      resized.disconnect()
      scroller.removeEventListener('scroll', measure)
    }
  })

  // Scrolls to the asked one once, as soon as the sizes are known.
  const revealed = useRef<number>(undefined)
  useLayoutEffect(() => {
    if (reveal === undefined) {
      revealed.current = undefined
      return
    }
    const el = box.current
    const scroller = el?.closest<HTMLElement>('[data-scroll]')
    if (!el || !scroller || revealed.current === reveal) return
    if (!windowed) {
      el.children[reveal]?.scrollIntoView({ block: 'nearest' })
    } else if (range) {
      const row = Math.floor(reveal / range.columns)
      const top =
        el.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        row * range.rowHeight
      if (top < 0 || top + range.rowHeight > scroller.clientHeight) {
        scroller.scrollTop += top - (scroller.clientHeight - range.rowHeight) / 2
      }
    } else return
    revealed.current = reveal
  })

  const className = list ? undefined : styles['tiles']
  const cell = (i: number): ReactNode => render(i)
  if (!windowed) {
    return (
      <div ref={box} className={className}>
        {Array.from({ length: count }, (_, i) => cell(i))}
      </div>
    )
  }
  const columns = range?.columns ?? 1
  const from = (range?.first ?? 0) * columns
  const to = range ? Math.min(count, range.end * columns) : 0
  const rows = Math.ceil(count / columns)
  const height = range?.rowHeight ?? LINE_HEIGHT
  const last = list ? 0 : GAP
  return (
    <div
      ref={box}
      className={className}
      style={{
        paddingTop: (range?.first ?? 0) * height,
        paddingBottom: Math.max(
          0,
          (rows - (range?.end ?? 0)) * height - (range?.end === rows ? 0 : last)
        )
      }}
    >
      {Array.from({ length: Math.max(0, to - from) }, (_, i) => cell(from + i))}
    </div>
  )
}
