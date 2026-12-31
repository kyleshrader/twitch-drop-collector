// The import window, opening by itself once Steam is connected from "Import from Steam" or
// "Change", whichever page is shown by then.
import type { ReactNode } from 'react'
import { useSteam } from '../../live'
import type { PlatformState } from '../sources'
import { setImportWait, useImportWait } from './connect'
import { importReady } from './connection'
import { SteamImport } from './SteamImport'

export function SteamAutoImport(props: { sources: readonly PlatformState[] }): ReactNode {
  const ready = importReady(useImportWait(), useSteam())
  return ready ? <SteamImport sources={props.sources} onClose={() => setImportWait(null)} /> : null
}
