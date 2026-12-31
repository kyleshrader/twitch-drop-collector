// Dragging with a lifted copy under the pointer, as designed, in place of the system's drag
// picture.
import { useEffect, useRef, type DragEvent, type RefObject } from 'react'

export type Drag = { game: string } | { group: string }

export interface Point {
  x: number
  y: number
  /** Where in the lifted copy the pointer holds it. */
  dx: number
  dy: number
}

/** A transparent picture: the lifted copy is drawn by the page. */
const BLANK = new Image()
BLANK.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

export function startDrag(event: DragEvent, text: string, lifted: boolean): void {
  event.stopPropagation()
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', text)
  if (lifted) event.dataTransfer.setDragImage(BLANK, 0, 0)
}

/** Keeps `ghost` under the pointer, from `start`, without redrawing the page. */
export function useFollow(
  active: boolean,
  start: RefObject<Point>
): RefObject<HTMLDivElement | null> {
  const ghost = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!active) return
    const put = (x: number, y: number): void => {
      const el = ghost.current
      if (!el) return
      el.style.left = `${x - Math.min(start.current.dx, el.offsetWidth - 8)}px`
      el.style.top = `${y - Math.min(start.current.dy, el.offsetHeight - 8)}px`
    }
    put(start.current.x, start.current.y)
    const follow = (event: globalThis.DragEvent): void => put(event.clientX, event.clientY)
    document.addEventListener('dragover', follow, true)
    return () => document.removeEventListener('dragover', follow, true)
  }, [active, start])
  return ghost
}
