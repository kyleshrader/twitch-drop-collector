// What the bell lists, what it remembers between openings and restarts, and what its buttons do.
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { invoke } from '../ipc'
import { useSettings, useUpdates } from '../live'
import { useChecks } from './checks/data'
import { queueOf, queuePatch, useLists, useOpenExternal, useSettingsPatch } from './data'
import { useLinkAccount } from './linking'
import { putGame } from './lists'
import { useNewGames, markSorted } from './new-games'
import {
  buildNotices,
  DONE_MS,
  retryKey,
  type Dismissal,
  type Notice,
  type NoticeAction,
  type Retry
} from './notices'
import { CALLS, PLATFORM_INFO } from './platform'
import { useMoveAbove } from './queue-moves'
import { navigate, type Route } from './router'
import type { PlatformState } from './sources'

interface Stored {
  seen: Record<string, number>
  dismissed: Record<string, Dismissal>
  newGamesOpened: number
}

const KEY = 'tdc.notices'
/** Entries for things long gone are dropped past this. */
const KEEP = 300

function load(): Stored {
  const empty = { seen: {}, dismissed: {}, newGamesOpened: 0 }
  try {
    return { ...empty, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Stored>) }
  } catch {
    return empty
  }
}

let stored: Stored | undefined
let retries: Record<string, Retry> = {}
let version = 0
const listeners = new Set<() => void>()
const memory = (): Stored => (stored ??= load())

function changed(): void {
  version += 1
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function save(): void {
  const { seen } = memory()
  const entries = Object.entries(seen)
  if (entries.length > KEEP) memory().seen = Object.fromEntries(entries.slice(-KEEP))
  try {
    localStorage.setItem(KEY, JSON.stringify(memory()))
  } catch {
    // Not remembered across restarts.
  }
}

/** When `key` first came up: noted now, saved with the next change. */
function seenAt(key: string): number {
  return (memory().seen[key] ??= Date.now())
}

function setRetry(key: string, retry: Retry): void {
  retries = { ...retries, [key]: retry }
  changed()
  // The green line leaves by itself.
  if (retry.phase !== 'ok') return
  setTimeout(() => {
    retries = Object.fromEntries(Object.entries(retries).filter(([k]) => k !== key))
    changed()
  }, DONE_MS)
}

const leaving = new Set<string>()

/** The linked line goes after its 5 seconds, open or not. */
function leaveLater(key: string): void {
  if (leaving.has(key)) return
  leaving.add(key)
  setTimeout(() => {
    memory().dismissed = { ...memory().dismissed, [key]: key }
    save()
    changed()
  }, DONE_MS)
}

async function retryClaim(action: Extract<NoticeAction, { type: 'retryClaim' }>): Promise<void> {
  const { platform, dropId, drop, game } = action
  const key = retryKey(platform, dropId)
  const set = (phase: Retry['phase']): void =>
    setRetry(key, { phase, platform, dropId, drop, game, at: Date.now() })
  set('work')
  try {
    const result = await invoke(platform === 'kick' ? 'kick:retryClaim' : 'miner:retryClaim', {
      dropId
    })
    set(result.claimed ? 'ok' : 'again')
  } catch {
    set('again')
  }
}

export interface Notices {
  notices: readonly Notice[]
  clear: () => void
  dismiss: (notice: Notice) => void
  act: (action: NoticeAction) => void
}

export function useNotices(sources: readonly PlatformState[], route: Route, now: number): Notices {
  const { lists, setLists } = useLists()
  const settings = useSettings()
  const updates = useUpdates()
  const twitchIssues = useChecks('twitch')
  const kickIssues = useChecks('kick')
  const { toSort } = useNewGames()
  const link = useLinkAccount()
  const openExternal = useOpenExternal()
  const { move } = useMoveAbove()
  const { save: saveSettings } = useSettingsPatch()
  const at = useSyncExternalStore(subscribe, () => version)

  // Opening New games empties its notification.
  const onNewGames = route.page === 'newGames'
  useEffect(() => {
    if (!onNewGames) return
    memory().newGamesOpened = Date.now()
    save()
    changed()
  }, [onNewGames, toSort.length])

  const notices = useMemo(
    () => {
      const { dismissed, newGamesOpened } = memory()
      return buildNotices({
        sources,
        lists,
        updates,
        updateMode: settings?.updates.mode ?? 'notify',
        issues: { twitch: twitchIssues, kick: kickIssues },
        toSort,
        memory: { seenAt, dismissed, retries, newGamesOpened },
        // The green lines count their 5 seconds from the real time, not the slow tick.
        now: Math.max(now, Date.now())
      })
    },
    // `at`: the module’s memory changed.
    [sources, lists, updates, settings, twitchIssues, kickIssues, toSort, now, at]
  )

  useEffect(save, [notices])

  useEffect(() => {
    for (const n of notices) if (n.key.startsWith('linked:')) leaveLater(n.key)
  }, [notices])

  const dismissAll = (list: readonly Notice[]): void => {
    for (const n of list) {
      if (n.dismiss === undefined) continue
      if (n.kind === 'update') void invoke('updates:dismiss')
      else memory().dismissed = { ...memory().dismissed, [n.key]: n.dismiss }
    }
    save()
    changed()
  }

  const act = (action: NoticeAction): void => {
    switch (action.type) {
      case 'signIn':
        void CALLS[action.platform].signIn()
        break
      case 'reload':
        void invoke(action.platform === 'kick' ? 'kick:reload' : 'miner:reload')
        break
      case 'retryClaim':
        void retryClaim(action)
        break
      case 'inventory':
        openExternal(PLATFORM_INFO[action.platform].inventoryUrl)
        break
      case 'link':
        link(action.game, action.platform, action.url)
        break
      case 'move':
        move(action.platform, action.campaignId, action.above)
        break
      case 'skip': {
        if (!settings) break
        const { skipped } = queueOf(settings, action.platform)
        saveSettings(
          queuePatch(action.platform, { skipped: [...(skipped ?? []), action.campaignId] })
        )
        break
      }
      case 'checks':
        navigate({
          page: action.platform === 'kick' ? 'kickApi' : 'twitchApi',
          issueId: action.issueId
        })
        break
      case 'download':
        void invoke('updates:download')
        break
      case 'skipUpdate':
        void invoke('updates:skip')
        break
      case 'install':
        void invoke('updates:install')
        break
      case 'notes':
        navigate({ page: 'updateNotes' })
        break
      case 'newGames':
        navigate({ page: 'newGames' })
        break
      case 'notSet':
        setLists(markSorted(lists, [action.game]))
        break
      case 'group':
      case 'none':
        break
    }
  }

  return {
    notices,
    clear: () => dismissAll(notices),
    dismiss: (notice) => dismissAll([notice]),
    act
  }
}

/** "Add to a group": the game goes to the end of the group picked. */
export function useAddToGroup(): (game: string, group: string) => void {
  const { lists, setLists } = useLists()
  return (game, group) => setLists(putGame(lists, game, group))
}
