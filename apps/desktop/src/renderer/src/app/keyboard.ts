// The new UI's keyboard: app shortcuts, and arrow keys in lists.
//
// Shortcuts are declared where their control is drawn, with aria-keyshortcuts (which screen
// readers announce too); this file finds the control and presses or focuses it:
//   Alt+1      Library
//   Alt+2      Drops
//   Alt+3      History
//   Ctrl+F     the page's search (the Library's, from a page without one)
//   F1         the arrow menu
// None of them works while a question is open. A game's menu (Shift+F10, the menu key) is the
// browser's context menu event, handled where the game is drawn.
// Back and forward (Alt+←/→, mouse buttons 4/5) are in router.ts; refreshing (Ctrl+R, F5) is
// handled in main, which keeps the window itself from reloading.
//
// Lists are marked with data-keys:
//   "list"   one Tab stop; ↑/↓ (and ←/→) move between its links and buttons; Home/End
//   "row"    the same, for a row of buttons (←/→)
//   "grid"   one Tab stop; ←/→ move along, ↑/↓ to the row above or below
//   "cards"  ↑/↓ move to the same control in the card above or below (cards are its
//            [data-key-card] children); Tab still goes through each card's controls
//   "menu"   ↑/↓ move between its items; no Tab stop of its own (a popover)
// In a "list", "row" or "grid" the Tab stop is the item last focused, else the current or
// pressed one, else the first.
// A control that removes itself hands focus on: to the next row's same control, else the
// previous row's, else the section heading.
import { useEffect } from 'react'
import { navigate, type Route } from './router'

type Kind = 'list' | 'row' | 'grid' | 'cards' | 'menu'
const ROVING: ReadonlySet<Kind> = new Set(['list', 'row', 'grid'])

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]'

const visible = (el: HTMLElement): boolean =>
  el.getClientRects().length > 0 && !el.closest('[hidden], [inert]')

/** The container an element's arrow keys belong to: the nearest one. */
const containerOf = (el: Element): HTMLElement | null => el.closest<HTMLElement>('[data-keys]')

const kindOf = (container: HTMLElement): Kind => container.dataset['keys'] as Kind

/** A container's own items: its focusable elements that aren't inside a nested container. */
export function itemsOf(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) =>
      containerOf(el) === container &&
      visible(el) &&
      el.dataset['keyCard'] === undefined &&
      !el.matches('input, select, textarea')
  )
}

/** Which item holds the Tab stop. */
function activeItem(items: readonly HTMLElement[]): HTMLElement | undefined {
  return (
    items.find((el) => el.dataset['keyActive'] !== undefined) ??
    items.find((el) => el.getAttribute('aria-current') === 'page') ??
    items.find((el) => el.getAttribute('aria-pressed') === 'true') ??
    items[0]
  )
}

/** Gives each roving container exactly one Tab stop. */
export function updateTabStops(root: ParentNode = document): void {
  for (const container of root.querySelectorAll<HTMLElement>('[data-keys]')) {
    if (!ROVING.has(kindOf(container))) continue
    const items = itemsOf(container)
    const active = activeItem(items)
    for (const el of items) {
      const tabIndex = el === active ? '0' : '-1'
      if (el.getAttribute('tabindex') !== tabIndex) el.setAttribute('tabindex', tabIndex)
    }
  }
}

/** The item nearest `from` in the row above (-1) or below (1), in a wrapped grid. */
function gridNeighbour(
  items: readonly HTMLElement[],
  from: HTMLElement,
  direction: -1 | 1
): HTMLElement | undefined {
  const box = from.getBoundingClientRect()
  const centre = box.left + box.width / 2
  const rows = items
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box: b }) => (direction > 0 ? b.top > box.bottom - 2 : b.bottom < box.top + 2))
  if (rows.length === 0) return undefined
  const rowTop =
    direction > 0
      ? Math.min(...rows.map((r) => r.box.top))
      : Math.max(...rows.map((r) => r.box.top))
  const row = rows.filter((r) => Math.abs(r.box.top - rowTop) < 2)
  return row.reduce((best, r) =>
    Math.abs(r.box.left + r.box.width / 2 - centre) <
    Math.abs(best.box.left + best.box.width / 2 - centre)
      ? r
      : best
  ).el
}

/**
 * Where an arrow key moves focus from `el`, or undefined to leave the key alone. A key the
 * nearest list doesn't use (↑ in a row of buttons inside a card) goes to the list around it.
 */
export function arrowTarget(el: HTMLElement, key: string): HTMLElement | undefined {
  for (let c = containerOf(el); c; c = c.parentElement ? containerOf(c.parentElement) : null) {
    const target = targetIn(c, el, key)
    if (target) return target
    // A menu keeps its keys: ↑ past the first item doesn't leave the popover.
    if (kindOf(c) === 'menu') return undefined
  }
  return undefined
}

/** The card (a [data-key-card]) of `container` that holds `el`. */
const cardIn = (container: HTMLElement, el: HTMLElement): HTMLElement | undefined => {
  for (let card = el.closest<HTMLElement>('[data-key-card]'); card;) {
    if (card.parentElement && containerOf(card.parentElement) === container) return card
    card = card.parentElement?.closest<HTMLElement>('[data-key-card]') ?? null
  }
  return undefined
}

function targetIn(container: HTMLElement, el: HTMLElement, key: string): HTMLElement | undefined {
  const kind = kindOf(container)

  if (kind === 'cards') {
    if (key !== 'ArrowUp' && key !== 'ArrowDown') return undefined
    // Cards nested in a card (a campaign row in a game's card) are cards of the same list.
    const card = el.closest<HTMLElement>('[data-key-card]')
    if (!card || !cardIn(container, card)) return undefined
    const cards = [...container.querySelectorAll<HTMLElement>('[data-key-card]')].filter(
      (c) => cardIn(container, c) !== undefined && visible(c)
    )
    const next = cards[cards.indexOf(card) + (key === 'ArrowUp' ? -1 : 1)]
    if (!next) return undefined
    // A card's own controls, not those of cards nested in it.
    const controls = (c: HTMLElement): HTMLElement[] =>
      [...c.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (x) => visible(x) && x.closest('[data-key-card]') === c && !x.matches('[data-key-card]')
      )
    const index = controls(card).indexOf(el)
    const targets = controls(next)
    return targets[Math.max(0, Math.min(index, targets.length - 1))] ?? next
  }

  const items = itemsOf(container)
  const index = items.indexOf(el)
  if (index < 0) return undefined
  if (key === 'Home') return items[0]
  if (key === 'End') return items.at(-1)
  const back = key === 'ArrowUp' || key === 'ArrowLeft'
  const forward = key === 'ArrowDown' || key === 'ArrowRight'
  if (kind === 'row' && (key === 'ArrowUp' || key === 'ArrowDown')) return undefined
  if (kind === 'grid' && (key === 'ArrowUp' || key === 'ArrowDown')) {
    return gridNeighbour(items, el, key === 'ArrowUp' ? -1 : 1)
  }
  if (back) return items[index - 1]
  if (forward) return items[index + 1]
  return undefined
}

/** Which of a list's places takes over from the one at `from`: that place or the next, else before. */
export function heir(usable: readonly boolean[], from: number): number | undefined {
  for (let i = from; i < usable.length; i++) if (usable[i]) return i
  for (let i = Math.min(from, usable.length) - 1; i >= 0; i--) if (usable[i]) return i
  return undefined
}

/** A node's controls, itself included. */
function controlsIn(node: HTMLElement): HTMLElement[] {
  const all = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)]
  if (node.matches(FOCUSABLE)) all.unshift(node)
  return all.filter((el) => visible(el) && el.dataset['keyCard'] === undefined)
}

const ROW = '[data-key-card], [data-testid="notice"], li, tr'

/** How many boxes out a removed row looks for a neighbour. */
const LEVELS = 3
/** How many places of focus are remembered. */
const TRAIL = 6

/** Where the focused control sat, noted while it is still there. */
interface Place {
  el: HTMLElement
  route: string
  /** The popover it was in: gone with it, what opened it takes over. */
  popover: Element | null
  /** The row it was in, and where that row sat among the rows of the boxes around it. */
  row: { node: HTMLElement; column: number; lists: { box: HTMLElement; at: number }[] } | undefined
  around: { node: HTMLElement; column: number }[]
}

function placeOfFocus(el: HTMLElement): Place {
  const around: Place['around'] = []
  for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
    around.push({ node, column: controlsIn(node).indexOf(el) })
  }
  const node = el.closest<HTMLElement>(ROW)
  // Cards can sit in sections of their own: the boxes around those count as their list too.
  const lists: { box: HTMLElement; at: number }[] = []
  for (let box = node?.parentElement; box && lists.length < LEVELS; box = box.parentElement) {
    lists.push({ box, at: [...box.querySelectorAll(ROW)].indexOf(node!) })
  }
  return {
    el,
    route: location.hash,
    popover: el.closest('[role="dialog"]'),
    row: node ? { node, column: controlsIn(node).indexOf(el), lists } : undefined,
    around
  }
}

/** The control of `node` that matches `like`: by place among those of its kind, else by place. */
function focusControl(node: HTMLElement, column: number, like: HTMLElement): boolean {
  const controls = controlsIn(node)
  const atPlace = controls[Math.max(0, Math.min(column, controls.length - 1))]
  const target =
    atPlace?.className === like.className
      ? atPlace
      : (controls.find((c) => c.className === like.className) ?? atPlace)
  target?.focus()
  return target !== undefined
}

/** Still there, in the page or a popover: the window's frame is near nothing. */
const inPage = (node: HTMLElement): boolean =>
  node.isConnected && node.closest('main, [role="dialog"]') !== null

/** Puts focus back near a control that is gone or can no longer hold it. */
function handOn({ el, row, around }: Place): boolean {
  if (row) {
    if (row.node.isConnected && focusControl(row.node, row.column, el)) return true
    for (const { box, at } of row.lists) {
      if (!box.isConnected) continue
      const rows = [...box.querySelectorAll<HTMLElement>(ROW)]
      const next = heir(
        rows.map((r) => controlsIn(r).length > 0),
        at
      )
      if (next !== undefined && focusControl(rows[next]!, row.column, el)) return true
    }
  } else {
    // Not in a list: whatever took its place beside it.
    const near = around.slice(0, 2).find((a) => inPage(a.node))
    if (near && focusControl(near.node, near.column, el)) return true
  }
  for (const { node } of around) {
    const heading = inPage(node) ? node.querySelector<HTMLElement>('h1, h2, h3') : null
    if (!heading) continue
    const target = heading.querySelector<HTMLElement>('button') ?? heading
    if (target === heading) heading.tabIndex = -1
    target.focus()
    return true
  }
  return false
}

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'])

/** Fields keep their own arrow keys (moving the caret, changing a select). */
const isField = (el: Element): boolean =>
  el.matches('input, select, textarea, [contenteditable="true"]')

/** The key combination of an event, in aria-keyshortcuts' spelling ("Control+F", "Alt+1"). */
export function shortcutOf(event: KeyboardEvent): string {
  const key = event.code.startsWith('Digit')
    ? event.code.slice('Digit'.length)
    : event.key.length === 1
      ? event.key.toUpperCase()
      : event.key
  return [
    event.ctrlKey ? 'Control' : '',
    event.altKey ? 'Alt' : '',
    event.shiftKey ? 'Shift' : '',
    event.metaKey ? 'Meta' : '',
    key
  ]
    .filter(Boolean)
    .join('+')
}

const SEARCH = 'Control+F'

/** Pages a shortcut opens when nothing on screen declares it. */
const FALLBACK: Readonly<Record<string, Route>> = {
  [SEARCH]: { page: 'library' },
  'Alt+1': { page: 'library' },
  'Alt+2': { page: 'drops' },
  'Alt+3': { page: 'history' }
}

function withShortcut(shortcut: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[aria-keyshortcuts]')].find(
    (el) =>
      visible(el) && (el.getAttribute('aria-keyshortcuts') ?? '').split(' ').includes(shortcut)
  )
}

function press(el: HTMLElement): void {
  el.focus()
  if (isField(el)) {
    if (el instanceof HTMLInputElement) el.select()
  } else {
    el.click()
  }
}

/** Opens the page's search, or the Library's from a page without one. */
export function openSearch(): void {
  const here = withShortcut(SEARCH)
  if (here) press(here)
  else openWith(SEARCH, { page: 'library' })
}

/** Opens a page, then presses its control for `shortcut` once the page is drawn. */
function openWith(shortcut: string, route: Route): void {
  navigate(route)
  let tries = 0
  const retry = (): void => {
    const el = withShortcut(shortcut)
    if (el) press(el)
    else if (++tries < 20) requestAnimationFrame(retry)
  }
  requestAnimationFrame(retry)
}

/** A menu opened with the mouse leaves focus outside it: ↑ and ↓ step in. */
function enterMenu(from: HTMLElement, key: string): boolean {
  if (key === 'ArrowLeft' || key === 'ArrowRight') return false
  if (from !== document.body && from.getAttribute('aria-expanded') !== 'true') return false
  const menu = [...document.querySelectorAll<HTMLElement>('[data-keys="menu"]')]
    .filter(visible)
    .at(-1)
  if (!menu || menu.contains(from)) return false
  const items = itemsOf(menu)
  const item = key === 'ArrowUp' || key === 'End' ? items.at(-1) : items[0]
  item?.focus()
  return item !== undefined
}

export function useKeyboard(): void {
  useEffect(() => {
    let frame = 0
    // A few back, so closing a menu that took the focus still leads to what opened it.
    let places: Place[] = []
    const keepFocus = (): void => {
      // A button that disables itself can still be the active element when this runs.
      const now = document.activeElement
      if (now && now !== document.body && !now.matches(':disabled')) return
      const place = places.find((p) => !p.popover || p.popover.isConnected)
      if (!place || place.route !== location.hash) return
      if (place.el.isConnected && !place.el.matches(':disabled')) return
      places = places.filter((p) => p !== place)
      // Nothing near it (the message bar's Undo): back to what had the focus before.
      if (!handOn(place)) places.find((p) => p.el.isConnected)?.el.focus()
    }
    const schedule = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        updateTabStops()
        keepFocus()
      })
    }
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'disabled', 'aria-current', 'aria-pressed']
    })
    schedule()

    // The item focused last keeps the Tab stop when Tab leaves the list and comes back.
    const onFocusIn = (event: FocusEvent): void => {
      const el = event.target
      if (!(el instanceof HTMLElement)) return
      places = [placeOfFocus(el), ...places.filter((p) => p.el !== el)].slice(0, TRAIL)
      const container = containerOf(el)
      if (!container || !ROVING.has(kindOf(container)) || !itemsOf(container).includes(el)) return
      for (const other of container.querySelectorAll<HTMLElement>('[data-key-active]')) {
        delete other.dataset['keyActive']
      }
      el.dataset['keyActive'] = ''
      schedule()
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return
      // A question takes the keys until it's answered.
      // Ours says so itself; a native dialog opened as a modal is in the top layer.
      if (document.querySelector('[aria-modal="true"], dialog:modal')) return
      const shortcut = shortcutOf(event)
      const target = withShortcut(shortcut)
      if (target) {
        event.preventDefault()
        press(target)
        return
      }
      const fallback = FALLBACK[shortcut]
      if (fallback) {
        event.preventDefault()
        openWith(shortcut, fallback)
        return
      }
      if (!ARROW_KEYS.has(event.key) || event.ctrlKey || event.altKey || event.metaKey) return
      const el = document.activeElement
      if (!(el instanceof HTMLElement) || isField(el)) return
      if (enterMenu(el, event.key)) {
        event.preventDefault()
        return
      }
      const next = arrowTarget(el, event.key)
      if (next) {
        event.preventDefault()
        next.focus()
      }
    }

    // A click on the page itself lets go of what had the focus.
    const onPointerDown = (event: PointerEvent): void => {
      if (!(event.target as Element).closest(FOCUSABLE)) places = []
    }

    // Scrolled away: pulling the page back to it would be worse than losing the place.
    const onWheel = (): void => {
      places = []
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('wheel', onWheel, { passive: true })
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('wheel', onWheel)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])
}
