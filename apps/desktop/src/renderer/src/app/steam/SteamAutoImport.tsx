// Import from Steam, drawn over whichever page asked for it.
import type { ReactNode } from 'react'
import type { PlatformState } from '../sources'
import { setImportOpen, useImportOpen } from './connect'
import { SteamImport } from './SteamImport'

export function SteamAutoImport(props: { sources: readonly PlatformState[] }): ReactNode {
  return useImportOpen() ? (
    <SteamImport sources={props.sources} onClose={() => setImportOpen(false)} />
  ) : null
}
