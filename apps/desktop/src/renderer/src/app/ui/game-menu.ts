// Which game's menu is open, and where: set from anywhere, drawn by GameMenu.tsx.

export interface GameMenuOptions {
  /** On the game's own page, "Open its page" is left out. */
  onOwnPage?: boolean
}

export interface Open {
  id: number
  game: string
  x: number
  y: number
  /** Where the menu was opened from, to line up with and to give the focus back to. */
  opener: HTMLElement | undefined
  onOwnPage: boolean
}

let current: Open | undefined
let lastId = 0
const listeners = new Set<() => void>()
export const show = (next: Open | undefined): void => {
  current = next
  listeners.forEach((listener) => listener())
}
export const currentMenu = (): Open | undefined => current
export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const menus = {
  open(game: string, at: { x: number; y: number } | HTMLElement, options?: GameMenuOptions): void {
    const element = at instanceof HTMLElement ? at : undefined
    const box = element?.getBoundingClientRect()
    const focused = document.activeElement
    show({
      id: ++lastId,
      game,
      x: box ? box.left : (at as { x: number }).x,
      y: box ? box.bottom + 4 : (at as { y: number }).y,
      opener: element ?? (focused instanceof HTMLElement ? focused : undefined),
      onOwnPage: options?.onOwnPage ?? false
    })
  }
}

/** `open(game, event)`-style: a point, or the button it opens under. */
export function useGameMenu(): typeof menus {
  return menus
}
