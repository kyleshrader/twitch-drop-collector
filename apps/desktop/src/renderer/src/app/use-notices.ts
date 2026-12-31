// What there is to notify, without what was cleared.
import { useQuery } from '@tanstack/react-query'
import type { MinerView } from '@tdc/ipc-contract'
import { useLists, useLocalSet } from './data'
import { newGames, wontFinish, type ClaimFailure, type Notice } from './notices'
import { CALLS, type Platform } from './platform'
import type { PlatformState } from './sources'

/** The engine has no claim failures to report yet. */
const claimFailures: readonly ClaimFailure[] = []

function useHistory(platform: Platform, miner: MinerView | undefined) {
  return useQuery({
    // Read again when campaigns come or go: that is when a game can be new.
    queryKey: ['notices', 'history', platform, miner?.campaigns.length ?? 0],
    queryFn: CALLS[platform].history,
    placeholderData: (previous) => previous,
    refetchInterval: 60_000,
    enabled: miner !== undefined
  }).data
}

/** What there is to tell, without what was cleared. */
export function useNotices(
  sources: readonly PlatformState[],
  now: number
): { notices: readonly Notice[]; clear: () => void } {
  const { lists } = useLists()
  const [twitch, kick] = sources
  const histories = {
    twitch: useHistory('twitch', twitch?.miner),
    kick: useHistory('kick', kick?.miner)
  }
  const cleared = useLocalSet('tdc.notices.cleared')
  const on = sources.flatMap(({ platform, miner, signedIn }) =>
    signedIn && miner ? [{ platform, miner }] : []
  )
  const all: Notice[] = [
    ...on.flatMap(({ platform, miner }) => wontFinish(platform, miner, now)),
    ...claimFailures.map((failure): Notice => ({
      kind: 'claimFailed',
      key: `claim:${failure.platform}:${failure.dropId}`,
      failure
    })),
    ...newGames(
      on.map(({ platform, miner }) => ({ platform, miner, history: histories[platform] })),
      lists,
      now
    )
  ]
  const notices = all.filter((n) => !cleared.has(n.key))
  return { notices, clear: () => cleared.add(notices.map((n) => n.key)) }
}
