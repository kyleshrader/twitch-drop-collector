// What both platforms' views say beside the miner: claims this month and the last channel watched.
import type { MinerView } from '@tdc/ipc-contract'
import type { Storage } from '@tdc/storage'

export function accountFacts(
  storage: Pick<Storage, 'claims' | 'watched'>,
  now: Date
): Pick<MinerView, 'dropsThisMonth' | 'lastWatched'> {
  const last = storage.watched.latest()
  return {
    // Midnight on the first, local time.
    dropsThisMonth: storage.claims.countSince(new Date(now.getFullYear(), now.getMonth(), 1)),
    ...(last
      ? {
          lastWatched: {
            login: last.channelLogin,
            displayName: last.channelName,
            game: last.gameName,
            ...(last.campaignId ? { campaignId: last.campaignId } : {})
          }
        }
      : {})
  }
}
