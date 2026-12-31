// The user's Steam account and games, kept in userData/steam.json. Only the account's name and its
// games are saved: no token, SteamID or profile address is stored or logged.
import type { SettingsStore } from '@tdc/config'
import {
  MAX_STEAM_GAMES,
  SteamAccount,
  steamGameName,
  SteamSaved,
  type SteamConnecting,
  type SteamView,
  type SteamGame
} from '@tdc/ipc-contract'
import { gameKey, type Logger } from '@tdc/kernel'

export interface SteamLibrary {
  view(): SteamView
  /** Replaces what is saved with this account and its games. */
  save(account: SteamAccount): Promise<void>
  /** Forgets the account and its games. */
  disconnect(): Promise<SteamView>
  /** Where connecting has got to: shown with the account, never saved. */
  setConnecting(connecting: SteamConnecting): void
  onChange(listener: (view: SteamView) => void): () => void
}

/** Names as campaigns spell them, each game once (the most played), most played first. */
function tidy(games: readonly SteamGame[]): SteamGame[] {
  const byKey = new Map<string, SteamGame>()
  for (const game of games) {
    const name = steamGameName(game.name).trim().slice(0, 200).trim()
    if (!name) continue
    const key = gameKey(name)
    const kept = byKey.get(key)
    if (!kept || game.minutes > kept.minutes) byKey.set(key, { ...game, name })
  }
  return [...byKey.values()]
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, 'en'))
    .slice(0, MAX_STEAM_GAMES)
}

export async function createSteamLibrary(deps: {
  store: SettingsStore
  logger: Logger
}): Promise<SteamLibrary> {
  const { store, logger } = deps
  const listeners = new Set<(view: SteamView) => void>()

  const load = async (): Promise<SteamSaved> => {
    try {
      const saved = SteamSaved.safeParse((await store.read()) ?? {})
      if (saved.success) return saved.data
      logger.warn('The saved Steam games were invalid and are ignored')
    } catch (error) {
      logger.warn('Reading the saved Steam games failed', { error })
    }
    return {}
  }
  let current = await load()
  let connecting: SteamConnecting = { status: 'idle' }
  const view = (): SteamView => ({ ...current, connecting })
  const tell = (): void => {
    for (const listener of listeners) {
      try {
        listener(view())
      } catch (error) {
        logger.error('Steam games listener failed', { error })
      }
    }
  }

  // Writes run one at a time, in call order.
  let queue: Promise<unknown> = Promise.resolve()
  const replace = (next: SteamSaved): Promise<SteamView> => {
    const run = queue.then(async () => {
      await store.write(next)
      current = next
      tell()
      return view()
    })
    queue = run.catch(() => undefined)
    return run
  }

  return {
    view,
    setConnecting(next) {
      connecting = next
      tell()
    },
    async save(account) {
      // Parsing drops anything the contract doesn't name.
      await replace({
        account: SteamAccount.parse({ ...account, games: tidy(account.games) })
      })
    },
    disconnect: () => replace({}),
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}
