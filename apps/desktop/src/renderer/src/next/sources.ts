// Both platforms' live state, side by side.
import type { AuthStateView, MinerView } from '@tdc/ipc-contract'
import { useAuthState, useMiner } from '../live'
import type { Platform } from './platform'

export interface PlatformState {
  platform: Platform
  auth: AuthStateView | undefined
  miner: MinerView | undefined
  signedIn: boolean
}

export function useSources(): readonly PlatformState[] {
  const twitch = { auth: useAuthState('twitch'), miner: useMiner('twitch') }
  const kick = { auth: useAuthState('kick'), miner: useMiner('kick') }
  return [
    { platform: 'twitch', ...twitch, signedIn: twitch.auth?.status === 'signedIn' },
    { platform: 'kick', ...kick, signedIn: kick.auth?.status === 'signedIn' }
  ]
}
