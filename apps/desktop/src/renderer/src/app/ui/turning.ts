// What turning items share: the reduced-motion setting, and one observer that pauses whatever is
// out of sight. A hidden window pauses everything.
import { useSyncExternalStore } from 'react'

const query = (): MediaQueryList => window.matchMedia('(prefers-reduced-motion: reduce)')

export const useReducedMotion = (): boolean =>
  useSyncExternalStore(
    (changed) => {
      const list = query()
      list.addEventListener('change', changed)
      return () => list.removeEventListener('change', changed)
    },
    () => query().matches
  )

const watched = new Map<Element, boolean>()
let observer: IntersectionObserver | undefined

/** Marks an element with data-still while it shouldn't move, and pauses or plays its video. */
function set(element: Element): void {
  const still = document.hidden || !watched.get(element)
  element.toggleAttribute('data-still', still)
  const video = element.querySelector('video')
  if (!video) return
  if (still) video.pause()
  else void video.play().catch(() => {})
}

/** A ref: watches the element for as long as it's there. */
export function watchTurning(element: Element | null): (() => void) | undefined {
  if (!element) return undefined
  if (!observer) {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!watched.has(entry.target)) continue
        watched.set(entry.target, entry.isIntersecting)
        set(entry.target)
      }
    })
    document.addEventListener('visibilitychange', () => watched.forEach((_, el) => set(el)))
  }
  watched.set(element, false)
  element.toggleAttribute('data-still', true)
  observer.observe(element)
  return () => {
    watched.delete(element)
    observer!.unobserve(element)
  }
}
