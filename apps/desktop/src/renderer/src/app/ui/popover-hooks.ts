// What every popover does: closes on a click outside and on Escape, and stays in the window.
import { useEffect, useLayoutEffect, type RefObject } from 'react'

/** Space kept between a popover and the window's edge. */
const EDGE = 8

export function useDismiss(
  wrap: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void
): void {
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent): void => {
      if (!wrap.current?.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      // Focus goes back to the button when it was inside.
      if (wrap.current?.contains(document.activeElement)) {
        const opener = wrap.current.querySelector<HTMLElement>('button[aria-expanded="true"]')
        ;(opener ?? wrap.current.querySelector<HTMLElement>('button'))?.focus()
      }
      close()
    }
    // Tabbing on past the last item.
    const onFocus = (event: FocusEvent): void => {
      if (!wrap.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('focusin', onFocus)
    }
  })
}

/** Moves a shown panel sideways, or gives it a height, so none of it is outside the window. */
export function useFit(panel: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    const el = panel.current
    if (!open || !el) return
    el.style.translate = ''
    el.style.maxHeight = ''
    // Where it sits once the opening animation is done.
    const box = el.getBoundingClientRect()
    const past = Math.max(0, box.right - (window.innerWidth - EDGE))
    const short = Math.max(0, EDGE - box.left)
    if (past > 0 || short > 0) el.style.translate = `${short > 0 ? short : -past}px 0`
  }, [panel, open])
}

/**
 * Keeps a menu or panel inside the window: above or below its button, whichever has room, and
 * scrolling when neither has enough.
 */
export function useFitHeight(panel: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    const el = panel.current
    const anchor = el?.parentElement
    if (!open || !el || !anchor) return
    const top = el.offsetTop
    const up = top < 0
    const at = anchor.getBoundingClientRect()
    const height = el.scrollHeight + 2
    const gap = up ? -top - el.offsetHeight : top - anchor.offsetHeight
    const below = window.innerHeight - at.bottom - gap - EDGE
    const above = at.top - gap - EDGE
    const flip = up ? height > above && below > above : height > below && above > below
    if (flip) {
      el.style.top = up ? `${anchor.offsetHeight + gap}px` : 'auto'
      el.style.bottom = up ? 'auto' : `${anchor.offsetHeight + gap}px`
    }
    const room = up !== flip ? above : below
    if (height > room) el.style.maxHeight = `${Math.max(120, room)}px`
  }, [panel, open])
}
