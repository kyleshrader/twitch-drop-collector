// A grid or list that draws only the items near the view, with space left where the others go.
import { useRef, type ReactNode } from 'react'
import { useWindowed } from './windowing'

export function Windowed<T>(props: {
  items: readonly T[]
  className?: string | undefined
  /** How arrow keys move in it (keyboard.ts). */
  keys?: 'grid' | 'list'
  /** An item that is always drawn: the current one. */
  keep?: number | undefined
  /** The item's root element carries data-at={at}. */
  children: (item: T, at: number) => ReactNode
}): ReactNode {
  const { items, children } = props
  const ref = useRef<HTMLDivElement>(null)
  const drawn = useWindowed(ref, items.length, props.keep)
  // One list of siblings, so an item that stays isn't taken out and put back (it may have focus).
  const out: ReactNode[] = []
  let next = 0
  for (const s of drawn.segments) {
    if ('skipped' in s) {
      out.push(
        <div
          key={`space:${next}:${s.skipped}`}
          aria-hidden="true"
          style={{ gridColumn: '1 / -1', height: drawn.space(s.skipped), flex: 'none' }}
        />
      )
    } else {
      for (let at = s.from; at < s.to; at++) out.push(children(items[at]!, at))
      next = s.to
    }
  }
  return (
    <div
      ref={ref}
      className={props.className}
      data-keys={props.keys}
      onFocus={drawn.onFocus}
      onBlur={drawn.onBlur}
    >
      {out}
    </div>
  )
}
