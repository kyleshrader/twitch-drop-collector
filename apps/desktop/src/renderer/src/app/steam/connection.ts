// What the Steam row shows while connecting, and when the import window opens by itself. Pure, so
// it's unit-tested apart from the screens.
import type { SteamView } from '@tdc/ipc-contract'

/** Where Game details is set to Public. */
export const STEAM_SETTINGS_URL = 'https://steamcommunity.com/my/edit/settings'

export type SteamRowState =
  /** As usual: connected, or not. */
  | { kind: 'normal' | 'browser' | 'reading' | 'private' | 'failed' }
  | { kind: 'busy'; minutes: number }

export function steamRow(view: SteamView | undefined, now: number): SteamRowState {
  const { status, retryAt } = view?.connecting ?? { status: 'idle' as const }
  if (status === 'busy') {
    const left = retryAt === undefined ? 0 : Date.parse(retryAt) - now
    return left > 0 ? { kind: 'busy', minutes: Math.ceil(left / 60_000) } : { kind: 'normal' }
  }
  return { kind: status === 'idle' || status === 'cancelled' ? 'normal' : status }
}

/**
 * Waiting to open the import window: `after` is when the list that was there when connecting
 * started had been read ('' for none). Null when nothing is waiting.
 */
export type ImportWait = { after: string } | null

/** A newer list than the one there was has arrived. */
export const importReady = (wait: ImportWait, view: SteamView | undefined): boolean =>
  wait !== null &&
  view?.account !== undefined &&
  view.account.readAt !== wait.after &&
  view.connecting.status === 'idle'
