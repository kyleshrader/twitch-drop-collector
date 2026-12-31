// Campaigns that watching didn't progress are remembered across restarts, so they're only tried
// again once the game is linked. Kept in the platform's cache, long enough to outlast a campaign.
import type { StalledStore } from '@tdc/core'
import type { Logger } from '@tdc/kernel'
import type { Storage } from '@tdc/storage'
import { z } from 'zod'

const KEEP_MS = 90 * 24 * 60 * 60 * 1000
const Ids = z.array(z.string()).max(2000)

export function stalledStore(storage: Pick<Storage, 'cache'>, logger: Logger): StalledStore {
  return {
    load() {
      try {
        return storage.cache.get('stalled', 'campaigns', Ids) ?? []
      } catch (error) {
        logger.warn('Reading the stalled campaigns failed', { error })
        return []
      }
    },
    save(ids) {
      try {
        storage.cache.set('stalled', 'campaigns', ids.slice(-2000), KEEP_MS)
      } catch (error) {
        logger.warn('Saving the stalled campaigns failed', { error })
      }
    }
  }
}
