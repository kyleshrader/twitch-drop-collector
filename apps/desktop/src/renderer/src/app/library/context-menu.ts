// Right-click, the menu key and Shift+F10 on a game (an element with data-game) open its menu.
import type { MouseEvent } from 'react'
import { useGameMenu } from '../ui/game-menu'

/** `shown` is the game whose page is open: its menu leaves out Open its page. */
export function useGameContextMenu(shown?: string): (event: MouseEvent) => void {
  const menu = useGameMenu()
  return (event) => {
    const el = (event.target as HTMLElement).closest<HTMLElement>('[data-game]')
    if (!el) return
    event.preventDefault()
    // From the keyboard there's no pointer to open at: the menu goes by the game.
    const at = event.button === 2 ? { x: event.clientX, y: event.clientY } : el
    const game = el.dataset['game']!
    menu.open(game, at, { onOwnPage: game === shown })
  }
}
