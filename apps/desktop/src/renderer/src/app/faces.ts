// Each account's name and picture as last seen, kept on this computer so the top bar shows them
// from the start, before a saved session has been checked. Browser storage, which may be unavailable.
import type { AuthStateView } from '@tdc/ipc-contract'
import type { Platform } from './platform'

export interface SavedFace {
  login: string
  url?: string
}

const KEY = 'tdc.face.'
const known = new Map<Platform, SavedFace | undefined>()

export function savedFace(platform: Platform): SavedFace | undefined {
  if (known.has(platform)) return known.get(platform)
  let face: SavedFace | undefined
  try {
    const { login, url } = JSON.parse(window.localStorage.getItem(KEY + platform) ?? '{}') as {
      login?: unknown
      url?: unknown
    }
    if (typeof login === 'string') face = { login, ...(typeof url === 'string' ? { url } : {}) }
  } catch {
    // Nothing remembered.
  }
  known.set(platform, face)
  return face
}

export function saveFace(platform: Platform, face: SavedFace | undefined): void {
  const was = savedFace(platform)
  if (was?.login === face?.login && was?.url === face?.url) return
  known.set(platform, face)
  try {
    if (face) window.localStorage.setItem(KEY + platform, JSON.stringify(face))
    else window.localStorage.removeItem(KEY + platform)
  } catch {
    // Not remembered across restarts.
  }
}

/** Whose avatar shows: the account's own, with the saved picture until its own has loaded. */
export function faceOf(
  auth: AuthStateView | undefined,
  url: string | undefined,
  saved: SavedFace | undefined
): SavedFace | undefined {
  if (auth?.status === 'signedOut' && auth.reason !== 'expired') return undefined
  const user = auth?.status === 'signedIn' || auth?.status === 'signedOut' ? auth.user : undefined
  if (!user) return saved
  const picture = url ?? (saved?.login === user.login ? saved.url : undefined)
  return { login: user.login, ...(picture ? { url: picture } : {}) }
}
