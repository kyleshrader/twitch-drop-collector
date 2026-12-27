// A small hash router: back and forward work (mouse back button, Alt+←), a reload keeps the page,
// and notifications, popovers and tests can open a page by its address.
import { useEffect, useSyncExternalStore } from 'react'

export type Route =
  /** `target`: a campaign or drop id to scroll to (from a notification). */
  | { page: 'drops'; target?: string }
  /** `view: 'drops'` shows claimed drops as a gallery instead of the campaigns. */
  | { page: 'library'; gameId?: string; group?: string; view?: 'drops' }
  | { page: 'history' }
  | { page: 'settings' }
  | { page: 'updates' }
  /** Signs that Twitch changed its API; `issueId` opens one issue's expected vs actual. */
  | { page: 'twitchApi'; issueId?: string }

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/')
  // A Library address ends in /drops for the gallery: #/library/drops, #/library/<id>/drops.
  const view = parts[0] === 'library' && parts.length > 1 && parts.at(-1) === 'drops'
  const [page, id, group] = view ? parts.slice(0, -1) : parts
  if (page === 'library') {
    // #/library/group/<key> shows one heading's games; #/library/<id> shows one game.
    const shown = view ? { view: 'drops' as const } : {}
    if (id === 'group' && group) return { page, group: decodeURIComponent(group), ...shown }
    return id ? { page, gameId: decodeURIComponent(id), ...shown } : { page, ...shown }
  }
  if (page === 'settings' || page === 'updates' || page === 'history') return { page }
  if (page === 'twitch-api') {
    return id ? { page: 'twitchApi', issueId: decodeURIComponent(id) } : { page: 'twitchApi' }
  }
  if (page === 'drops' && id) return { page, target: decodeURIComponent(id) }
  return { page: 'drops' }
}

export function routeHref(route: Route): string {
  if (route.page === 'twitchApi') {
    return route.issueId ? `#/twitch-api/${encodeURIComponent(route.issueId)}` : '#/twitch-api'
  }
  if (route.page === 'library') {
    const end = route.view === 'drops' ? '/drops' : ''
    if (route.gameId) return `#/library/${encodeURIComponent(route.gameId)}${end}`
    if (route.group) return `#/library/group/${encodeURIComponent(route.group)}${end}`
    return `#/library${end}`
  }
  if (route.page === 'drops' && route.target) {
    return `#/drops/${encodeURIComponent(route.target)}`
  }
  return `#/${route.page}`
}

const subscribe = (onChange: () => void): (() => void) => {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return parseRoute(hash)
}

export function navigate(route: Route): void {
  window.location.hash = routeHref(route)
}

/** Back on Alt+← and the mouse's back button, forward on Alt+→ and its forward button. */
export function useHistoryKeys(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!event.altKey) return
      if (event.key === 'ArrowLeft') window.history.back()
      else if (event.key === 'ArrowRight') window.history.forward()
    }
    const onMouse = (event: MouseEvent): void => {
      if (event.button === 3) window.history.back()
      else if (event.button === 4) window.history.forward()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  }, [])
}
