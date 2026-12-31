// When the signed-out page shows. It opens once every platform is known to be signed out, and
// then stays, so that after the first sign-in there's time for the second, until Start.
import { useState } from 'react'
import type { PlatformState } from '../sources'

/** No platform is signed in or expired, and none is still checking a saved session. */
export const noneSignedIn = (sources: readonly PlatformState[]): boolean =>
  sources.every((s) => s.auth !== undefined && s.auth.status !== 'restoring' && !s.present)

export function useSignedOutGate(sources: readonly PlatformState[]): {
  open: boolean
  start: () => void
} {
  const [held, setHeld] = useState(false)
  const out = noneSignedIn(sources)
  if (out && !held) setHeld(true)
  return { open: held || out, start: () => setHeld(false) }
}
