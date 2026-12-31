// Both platforms' live state, side by side.
import type { AuthStateView, MinerView } from '@tdc/ipc-contract'
import { useEffect } from 'react'
import { useAuthState, useMiner } from '../live'
import { faceOf, saveFace, savedFace, type SavedFace } from './faces'
import type { Platform } from './platform'

export interface PlatformState {
  platform: Platform
  auth: AuthStateView | undefined
  miner: MinerView | undefined
  signedIn: boolean
  /** The saved session was refused: the platform keeps its place until signed in again. */
  expired: boolean
  /** Shown at all: signed in, or expired. */
  present: boolean
  /** The account's name and picture; the saved ones until the session has been checked. */
  face: SavedFace | undefined
}

export function platformState(
  platform: Platform,
  auth: AuthStateView | undefined,
  miner: MinerView | undefined,
  saved?: SavedFace
): PlatformState {
  const signedIn = auth?.status === 'signedIn'
  const expired = auth?.status === 'signedOut' && auth.reason === 'expired'
  const face = faceOf(auth, miner?.avatarUrl, saved)
  return { platform, auth, miner, signedIn, expired, present: signedIn || expired, face }
}

export function useSources(): readonly PlatformState[] {
  const twitch = { auth: useAuthState('twitch'), miner: useMiner('twitch') }
  const kick = { auth: useAuthState('kick'), miner: useMiner('kick') }
  const sources = [
    platformState('twitch', twitch.auth, twitch.miner, savedFace('twitch')),
    platformState('kick', kick.auth, kick.miner, savedFace('kick'))
  ]
  useEffect(() => {
    for (const { platform, auth, face } of sources) if (auth) saveFace(platform, face)
  })
  return sources
}
