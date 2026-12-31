// What the Steam row shows while connecting, and when the import window opens by itself. Pure, so
// it's unit-tested apart from the screens.
import type { SteamView } from '@tdc/ipc-contract'

/** Where Game details is set to Public. */
export const STEAM_SETTINGS_URL = 'https://steamcommunity.com/my/edit/settings'

export type SteamRowState =
  /** As usual: connected, or not. */
  | { kind: 'normal' | 'browser' | 'reading' | 'private' | 'refused' | 'failed' }
  | { kind: 'busy'; minutes: number }

export function steamRow(view: SteamView | undefined, now: number): SteamRowState {
  const { status, retryAt } = view?.connecting ?? { status: 'idle' as const }
  if (status === 'busy') {
    const left = retryAt === undefined ? 0 : Date.parse(retryAt) - now
    return left > 0 ? { kind: 'busy', minutes: Math.ceil(left / 60_000) } : { kind: 'normal' }
  }
  return { kind: status === 'idle' || status === 'cancelled' ? 'normal' : status }
}

/** What the Import from Steam window shows (the design's App-Steam, then the list). */
export type ImportStage = 'connect' | 'waiting' | 'reading' | 'private' | 'nothing' | 'list'

/**
 * `changedFrom`: set once the user asked for another profile, to when the list there was then had
 * been read ('' for none). That list stays hidden until a newer one arrives.
 */
export function importStage(
  view: SteamView | undefined,
  changedFrom: string | undefined
): ImportStage {
  const status = view?.connecting.status ?? 'idle'
  if (status === 'browser') return 'waiting'
  if (status === 'reading' || status === 'private') return status
  const account = view?.account
  if (!account) return 'connect'
  if (changedFrom !== undefined) {
    if (account.readAt === changedFrom || status !== 'idle') return 'connect'
  }
  return account.games.length === 0 ? 'nothing' : 'list'
}
