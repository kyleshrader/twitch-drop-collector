// Asking main to connect Steam, and whether the Import from Steam window is open.
import { useSyncExternalStore } from 'react'
import { invoke } from '../../ipc'

let open = false
const listeners = new Set<() => void>()

/** Opens or closes the window that App draws (SteamAutoImport). */
export function setImportOpen(next: boolean): void {
  open = next
  for (const listener of listeners) listener()
}

export const useImportOpen = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => open
  )

export function useSteamActions(): {
  /** Connects from the Steam row: no window opens. */
  connect: () => void
  /** Opens Import from Steam, which connects first when there is no account. */
  connectToImport: () => void
  checkAgain: () => void
  cancel: () => void
  disconnect: () => void
} {
  // What comes after arrives as steam:state events; an older answer mustn't replace them.
  const ask = (
    channel: 'steam:connect' | 'steam:checkAgain' | 'steam:cancel' | 'steam:disconnect'
  ): void => void invoke(channel)
  return {
    connect: () => ask('steam:connect'),
    connectToImport: () => setImportOpen(true),
    checkAgain: () => ask('steam:checkAgain'),
    cancel: () => ask('steam:cancel'),
    disconnect: () => ask('steam:disconnect')
  }
}
