// How well Twitch has been answering: requests that worked and failed per day, and the times it was
// probably down, for the last 30 days. Only failures on Twitch's side count (packages/api tells
// them apart from API changes and from this computer being offline), so an outage isn't mistaken
// for a changed API.
import type { ApiFailure } from '@tdc/api'
import type { ApiHealthView } from '@tdc/ipc-contract'
import type { Clock, Logger } from '@tdc/kernel'
import { z } from 'zod'

export const HEALTH_DAYS = 30
/** Failures this close together belong to one outage. The miner retries every 5 minutes. */
export const OUTAGE_GAP_MS = 15 * 60_000
/** Shorter trouble isn't listed as an outage; its failed requests still count. */
export const MIN_OUTAGE_MS = 60_000
/** Saving waits this long for more requests. */
const SAVE_DELAY_MS = 30_000
const MAX_OUTAGES = 500

const Count = z.number().int().min(0)
const Outage = z.object({
  startAt: z.iso.datetime(),
  lastAt: z.iso.datetime(),
  endpoints: z.array(z.string())
})
type Outage = z.infer<typeof Outage>
const Saved = z.object({
  version: z.literal(1),
  days: z.record(z.string(), z.object({ ok: Count, failed: Count })),
  outages: z.array(Outage)
})

export interface ApiHealth {
  /** Reads the saved record; requests counted before this finishes are kept too. */
  load(): Promise<void>
  answered(endpoint: string): void
  failed(failure: ApiFailure): void
  view(): ApiHealthView
  /** Writes pending changes now (on quit). */
  flush(): Promise<void>
}

/** The local calendar day, as YYYY-MM-DD. */
export function dayKey(date: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

/** The last 30 local days, oldest first. */
function lastDays(now: Date): string[] {
  return Array.from({ length: HEALTH_DAYS }, (_, i) =>
    dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (HEALTH_DAYS - 1 - i)))
  )
}

const isListed = (o: Outage): boolean =>
  Date.parse(o.lastAt) - Date.parse(o.startAt) >= MIN_OUTAGE_MS

export function createApiHealth(deps: {
  store: { read(): Promise<unknown>; write(data: unknown): Promise<void> }
  clock: Clock
  logger: Logger
  /** Whose outages these are, when not Twitch's. */
  site?: string
}): ApiHealth {
  const { store, clock, logger, site = 'Twitch' } = deps
  const days = new Map<string, { ok: number; failed: number }>()
  let outages: Outage[] = []
  /** Requests that failed in the latest outage and haven't worked since. */
  const failing = new Set<string>()
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let writing: Promise<void> = Promise.resolve()

  const prune = (): void => {
    const keep = lastDays(clock.now())
    for (const key of days.keys()) if (key < keep[0]!) days.delete(key)
    outages = outages
      .filter((o, i) => {
        // The latest one may still grow past the minimum.
        const kept = isListed(o) || i === outages.length - 1
        return kept && dayKey(new Date(o.lastAt)) >= keep[0]!
      })
      .slice(-MAX_OUTAGES)
  }

  const save = (): Promise<void> => {
    prune()
    const data = { version: 1, days: Object.fromEntries(days), outages }
    writing = writing
      .then(() => store.write(data))
      .catch((error: unknown) => logger.warn('Could not save the API health record', { error }))
    return writing
  }

  const count = (kind: 'ok' | 'failed'): void => {
    const key = dayKey(clock.now())
    const day = days.get(key) ?? { ok: 0, failed: 0 }
    days.set(key, { ...day, [kind]: day[kind] + 1 })
    if (saveTimer) return
    saveTimer = setTimeout(() => {
      saveTimer = undefined
      void save()
    }, SAVE_DELAY_MS)
    saveTimer.unref?.()
  }

  return {
    answered(endpoint) {
      failing.delete(endpoint)
      count('ok')
    },

    failed({ endpoint, reason, repeated }) {
      count('failed')
      // A single failure that a retry gets past is a hiccup, not an outage.
      if (!repeated) return
      const now = clock.now()
      const at = now.toISOString()
      const last = outages.at(-1)
      if (last && now.getTime() - Date.parse(last.lastAt) <= OUTAGE_GAP_MS) {
        const wasListed = isListed(last)
        last.lastAt = at
        if (!last.endpoints.includes(endpoint)) last.endpoints.push(endpoint)
        if (!wasListed && isListed(last)) {
          logger.warn(`${site} is probably having an outage`, { since: last.startAt, reason })
        }
      } else {
        failing.clear()
        outages.push({ startAt: at, lastAt: at, endpoints: [endpoint] })
      }
      failing.add(endpoint)
    },

    async load() {
      let raw: unknown
      try {
        raw = await store.read()
      } catch (error) {
        logger.warn('Could not read the API health record', { error })
        return
      }
      if (raw === undefined) return
      const parsed = Saved.safeParse(raw)
      if (!parsed.success) {
        logger.warn('The API health record is unreadable; starting over')
        return
      }
      for (const [key, saved] of Object.entries(parsed.data.days)) {
        const day = days.get(key) ?? { ok: 0, failed: 0 }
        days.set(key, { ok: day.ok + saved.ok, failed: day.failed + saved.failed })
      }
      outages = [...parsed.data.outages, ...outages]
      prune()
    },

    view() {
      const now = clock.now()
      const keys = lastDays(now)
      const listed = outages.filter((o) => isListed(o) && dayKey(new Date(o.lastAt)) >= keys[0]!)
      const latest = outages.at(-1)
      return {
        days: keys.map((date) => ({
          date,
          ...(days.get(date) ?? { ok: 0, failed: 0 }),
          outage: listed.some(
            (o) => dayKey(new Date(o.startAt)) <= date && date <= dayKey(new Date(o.lastAt))
          )
        })),
        outages: listed
          .map((o) => ({
            startAt: o.startAt,
            endAt: o.lastAt,
            ongoing:
              o === latest &&
              failing.size > 0 &&
              now.getTime() - Date.parse(o.lastAt) <= OUTAGE_GAP_MS,
            endpoints: [...o.endpoints]
          }))
          .reverse()
      }
    },

    async flush() {
      if (saveTimer) {
        clearTimeout(saveTimer)
        saveTimer = undefined
        await save()
      }
      await writing
    }
  }
}
