// The new UI's changes: everything goes through settings:update (main validates and stores it,
// then pushes the new miner view) or the existing miner and shell calls.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  gameKey,
  type CollectedDropView,
  type GameSearchResult,
  type SettingsPatchInput,
  type SettingsView
} from '@tdc/ipc-contract'
import { useEffect, useMemo, useState } from 'react'
import { invoke } from '../ipc'
import { SAVING_SETTINGS_KEY, SETTINGS_KEY, settingsSaved, useSettings } from '../live'
import type { Lists } from './lists'
import {
  CALLS,
  onPlatform,
  PLATFORM_INFO,
  PLATFORMS,
  type Platform,
  type PlatformCampaign
} from './platform'
import type { PlatformState } from './sources'
import { strings } from './strings'

type Queue = SettingsView['queue']
type Mining = SettingsView['mining']

export const queueOf = (settings: SettingsView, platform: Platform): Queue =>
  platform === 'kick' ? settings.kickQueue : settings.queue
export const miningOf = (settings: SettingsView, platform: Platform): Mining =>
  platform === 'kick' ? settings.kickMining : settings.mining

export const queuePatch = (platform: Platform, queue: Partial<Queue>): SettingsPatchInput =>
  platform === 'kick' ? { kickQueue: queue } : { queue }
export const miningPatch = (
  platform: Platform,
  mining: Partial<Pick<Mining, 'priorityMode' | 'enableBadgesEmotes'>>
): SettingsPatchInput => (platform === 'kick' ? { kickMining: mining } : { mining })

/** Saves a settings patch and puts what main saved in the cache. */
export function useSettingsPatch(): {
  save: (patch: SettingsPatchInput) => void
  saving: boolean
  failed: boolean
} {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationKey: SAVING_SETTINGS_KEY,
    mutationFn: (patch: SettingsPatchInput) => invoke('settings:update', patch),
    // Moved games stay where they were dropped while main saves.
    onMutate: ({ lists }) => {
      if (!lists) return
      queryClient.setQueryData<SettingsView>(
        SETTINGS_KEY,
        (was) => was && { ...was, lists: { ...was.lists, ...lists } }
      )
    },
    onSuccess: (saved) => queryClient.setQueryData(SETTINGS_KEY, saved),
    onError: () => queryClient.invalidateQueries({ queryKey: SETTINGS_KEY }),
    onSettled: () => settingsSaved(queryClient)
  })
  return { save: mutation.mutate, saving: mutation.isPending, failed: mutation.isError }
}

/** Pausing or resuming a platform. */
export function usePause(
  platform: Platform,
  paused: boolean
): { label: string; toggle: () => void; saving: boolean } {
  const { save, saving } = useSettingsPatch()
  const { name } = PLATFORM_INFO[platform]
  return {
    label: paused ? strings.now.resume(name) : strings.now.pause(name),
    toggle: () => save(queuePatch(platform, { paused: !paused })),
    saving
  }
}

const NO_LISTS: Lists = { groups: [], exclude: [], added: [], skipOn: [] }

/** The user's game lists, and saving an edit of them (lists.ts). */
export function useLists(): { lists: Lists; setLists: (next: Lists | undefined) => void } {
  const lists = useSettings()?.lists ?? NO_LISTS
  const { save } = useSettingsPatch()
  return {
    lists,
    setLists: (next) => {
      if (next && next !== lists) save({ lists: next })
    }
  }
}

/** A new Up next order: switches the sort to Custom, remembering the automatic sort it left. */
export function customOrderPatch(
  settings: SettingsView,
  platform: Platform,
  order: readonly string[]
): SettingsPatchInput {
  const { sort, baseSort } = queueOf(settings, platform)
  return queuePatch(platform, {
    sort: 'custom',
    baseSort: sort === 'custom' ? baseSort : sort,
    order: [...order]
  })
}

export function useOpenExternal(): (url: string) => void {
  const open = useMutation({ mutationFn: (url: string) => invoke('shell:openExternal', { url }) })
  return open.mutate
}

/** The time now, refreshed every `everyMs` (countdowns and "ends in"). */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), everyMs)
    return () => window.clearInterval(timer)
  }, [everyMs])
  return now
}

/** Per-device UI memory (hidden Completed entries): browser storage, which may be unavailable. */
export function useLocalSet(key: string): {
  has: (id: string) => boolean
  add: (ids: readonly string[]) => void
  clear: () => void
  size: number
} {
  const [items, setItems] = useState<ReadonlySet<string>>(() => {
    try {
      const raw = window.localStorage.getItem(key)
      return new Set(raw ? (JSON.parse(raw) as string[]) : [])
    } catch {
      return new Set()
    }
  })
  const store = (next: ReadonlySet<string>): void => {
    setItems(next)
    try {
      window.localStorage.setItem(key, JSON.stringify([...next]))
    } catch {
      // Not remembered across restarts; still hidden for now.
    }
  }
  return {
    has: (id) => items.has(id),
    add: (ids) => store(new Set([...items, ...ids])),
    clear: () => store(new Set()),
    size: items.size
  }
}

/** A per-device on/off memory (a collapsed section): browser storage, which may be unavailable. */
export function useStoredFlag(key: string): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return window.localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  const store = (next: boolean): void => {
    setOn(next)
    try {
      if (next) window.localStorage.setItem(key, '1')
      else window.localStorage.removeItem(key)
    } catch {
      // Remembered until the window closes.
    }
  }
  return [on, store]
}

const REREAD_MS = 60_000

/**
 * Campaigns the platforms no longer list, as the app last saved them (newest first): the Library
 * shows them with the current ones. Read again every minute while it's open.
 */
export function usePastCampaigns(): readonly PlatformCampaign[] {
  const past = (platform: Platform) => ({
    queryKey: ['pastCampaigns', platform],
    queryFn: CALLS[platform].pastCampaigns,
    refetchInterval: REREAD_MS
  })
  const twitch = useQuery(past('twitch')).data
  const kick = useQuery(past('kick')).data
  return useMemo(
    () => [...onPlatform(twitch ?? [], 'twitch'), ...onPlatform(kick ?? [], 'kick')],
    [twitch, kick]
  )
}

export type PlatformDrop = CollectedDropView & { platform: Platform }

/**
 * Every claimed drop, while the gallery is shown; undefined until it's read. Read again when a
 * campaign's claims change: opened before the campaigns load, it would stay empty otherwise.
 */
export function useCollected(
  sources: readonly PlatformState[],
  enabled: boolean
): readonly PlatformDrop[] | undefined {
  const claimed = (platform: Platform): number =>
    sources
      .filter((s) => s.platform === platform)
      .flatMap((s) => (s.miner?.campaigns ?? []).flatMap((c) => c.drops))
      .filter((d) => d.claimed).length
  const collected = (platform: Platform) => ({
    queryKey: ['collected', platform, claimed(platform)],
    queryFn: CALLS[platform].collected,
    placeholderData: keepPreviousData,
    refetchInterval: REREAD_MS,
    enabled
  })
  const twitch = useQuery(collected('twitch')).data
  const kick = useQuery(collected('kick')).data
  return useMemo(
    () =>
      twitch && kick ? [...onPlatform(twitch, 'twitch'), ...onPlatform(kick, 'kick')] : undefined,
    [twitch, kick]
  )
}

/** Shortest search that's asked; one letter matches too much to be useful. */
export const MIN_SEARCH = 2
const SEARCH_DELAY_MS = 300

/**
 * What searches found about each platform's games (box art, address), by name: a game put on a
 * list from a search keeps them until the app restarts (lists hold names only).
 */
type Searched = Omit<GameSearchResult, 'name'>
const searched: Record<Platform, Map<string, Searched>> = { twitch: new Map(), kick: new Map() }
export const searchedGames: Readonly<Record<Platform, ReadonlyMap<string, Searched>>> = searched

/** A platform's games matching `query`, asked once typing pauses. Empty for short queries. */
export function useGameSearch(
  query: string,
  platform: Platform = 'twitch'
): {
  results: readonly GameSearchResult[]
  searching: boolean
  failed: boolean
} {
  const q = query.trim()
  const [settled, setSettled] = useState(q)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(q), SEARCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [q])
  const enabled = settled.length >= MIN_SEARCH
  const search = useQuery({
    queryKey: ['games:search', platform, settled.toLowerCase()],
    queryFn: async () => {
      const results = await CALLS[platform].searchGames(settled)
      for (const { name, ...known } of results) searched[platform].set(name, known)
      return results
    },
    enabled,
    staleTime: 5 * 60_000,
    retry: false
  })
  if (q.length < MIN_SEARCH) return { results: [], searching: false, failed: false }
  return {
    results: (enabled && search.data) || [],
    searching: q !== settled || search.isFetching,
    failed: search.isError
  }
}

/** How many games Kick's search adds to Twitch's. */
const KICK_ADDS = 12

/** Kick's results that Twitch found too, whatever their place, and the best of the others. */
export function besideTwitch(
  twitch: readonly GameSearchResult[],
  kick: readonly GameSearchResult[]
): GameSearchResult[] {
  const onTwitch = new Set(twitch.map((g) => gameKey(g.name)))
  let added = 0
  return kick.filter((g) => onTwitch.has(gameKey(g.name)) || ++added <= KICK_ADDS)
}

/** Both platforms' games matching `query`; each one's show as soon as it answers. */
export function useBothSearch(query: string): {
  results: Record<Platform, readonly GameSearchResult[]>
  searching: boolean
  /** The platforms that couldn't be searched. */
  failed: Platform[]
} {
  const twitch = useGameSearch(query, 'twitch')
  const kick = useGameSearch(query, 'kick')
  return {
    results: { twitch: twitch.results, kick: besideTwitch(twitch.results, kick.results) },
    searching: twitch.searching || kick.searching,
    failed: PLATFORMS.filter((p) => (p === 'twitch' ? twitch : kick).failed)
  }
}
