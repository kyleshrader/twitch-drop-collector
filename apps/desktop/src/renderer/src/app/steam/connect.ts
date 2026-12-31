// Asking main to connect Steam, and remembering that the import window should open afterwards.
import { useQueryClient } from '@tanstack/react-query'
import type { SteamView } from '@tdc/ipc-contract'
import { useSyncExternalStore } from 'react'
import { invoke } from '../../ipc'
import { STEAM_KEY } from '../../live'
import { navigate } from '../router'
import type { ImportWait } from './connection'

let wait: ImportWait = null
const listeners = new Set<() => void>()

export function setImportWait(next: ImportWait): void {
  wait = next
  for (const listener of listeners) listener()
}

export const useImportWait = (): ImportWait =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => wait
  )

export function useSteamActions(): {
  /** Connects from the Steam row: no window opens afterwards. */
  connect: () => void
  /** Goes to Settings, connects, and opens the import window once connected. */
  connectToImport: () => void
  checkAgain: () => void
  cancel: () => void
  disconnect: () => void
} {
  const queryClient = useQueryClient()
  // What comes after arrives as steam:state events; an older answer mustn't replace them.
  const ask = (
    channel: 'steam:connect' | 'steam:checkAgain' | 'steam:cancel' | 'steam:disconnect'
  ): void => void invoke(channel)
  return {
    connect: () => {
      setImportWait(null)
      ask('steam:connect')
    },
    connectToImport: () => {
      const account = queryClient.getQueryData<SteamView>(STEAM_KEY)?.account
      setImportWait({ after: account?.readAt ?? '' })
      navigate({ page: 'settings' })
      ask('steam:connect')
    },
    checkAgain: () => ask('steam:checkAgain'),
    cancel: () => {
      setImportWait(null)
      ask('steam:cancel')
    },
    disconnect: () => {
      setImportWait(null)
      ask('steam:disconnect')
    }
  }
}
