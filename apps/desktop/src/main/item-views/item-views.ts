// Videos of claimed items from the games' official sites (sources.ts), shown in the Library. Each
// is downloaded once and kept: the sites drop them from their pages when a round ends. A site is
// contacted only when the user has claimed one of its game's items and has no video of it.
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FetchLike } from '@tdc/api'
import type { SettingsStore } from '@tdc/config'
import { VIDEO_ORIGIN, type CollectedDropView } from '@tdc/ipc-contract'
import type { Clock, Logger } from '@tdc/kernel'
import { z } from 'zod'
import { ITEM_VIEW_SOURCES, matchItem, type ItemViewSource, type ListedItem } from './sources'

const HOUR_MS = 60 * 60 * 1000
/** How long to wait after a site couldn't be reached. */
const UNREACHABLE_MS = 5 * 60 * 1000
/** A page lists only the current round, so it's not asked about older claims. */
const ROUND_MS = 30 * 24 * HOUR_MS
const FILE = /^[0-9a-f]{64}\.mp4$/

const Saved = z.object({
  version: z.literal(1),
  /** The video's file, by drop ID. */
  views: z.record(z.string(), z.string().regex(FILE))
})

/** The site couldn't be reached, which says nothing about the item. */
class Unreachable extends Error {}

export interface ItemViews {
  load(): Promise<void>
  /** The drops, with the address of each one's video if it's saved. */
  attach(drops: readonly CollectedDropView[]): CollectedDropView[]
  /** Finds and saves the videos these drops don't have yet. */
  refresh(drops: readonly CollectedDropView[]): Promise<void>
  /** A saved video, by its file name. */
  read(file: string): Promise<Buffer | undefined>
}

export function createItemViews(deps: {
  dir: string
  store: SettingsStore
  fetch: FetchLike
  clock: Clock
  logger: Logger
  sources?: readonly ItemViewSource[]
  maxBytes?: number
  timeoutMs?: number
  /** How long until a page is read again, or a failed video asked for again. */
  retryAfterMs?: number
}): ItemViews {
  const {
    dir,
    store,
    clock,
    logger,
    sources = ITEM_VIEW_SOURCES,
    maxBytes = 10 * 1024 * 1024,
    timeoutMs = 30_000,
    retryAfterMs = 12 * HOUR_MS
  } = deps
  const views = new Map<string, string>()
  const triedAt = new Map<string, number>()
  /** When each source's site couldn't be reached. */
  const unreachableAt = new Map<string, number>()
  let running: Promise<void> | undefined

  /** Whether to try now; at most once per `retryAfterMs` for a key. */
  const due = (key: string): boolean => {
    const now = clock.now().getTime()
    const last = triedAt.get(key)
    if (last !== undefined && now - last < retryAfterMs) return false
    triedAt.set(key, now)
    return true
  }

  /** The answer, or nothing if the site refused. `key` can be tried again if it isn't reached. */
  const get = async (url: string, key: string): Promise<Response | undefined> => {
    let response: Response
    try {
      response = await deps.fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs)
      })
    } catch (error) {
      triedAt.delete(key)
      throw new Unreachable(`${url}: ${error instanceof Error ? error.message : String(error)}`)
    }
    if (response.status >= 500) {
      triedAt.delete(key)
      throw new Unreachable(`${url}: status ${response.status}`)
    }
    if (response.ok) return response
    logger.debug('Item view not available', { url, status: response.status })
    return undefined
  }

  /** Downloads a video, unless it's there already; its file name, or nothing if it can't be had. */
  async function save(url: string, source: ItemViewSource): Promise<string | undefined> {
    const parsed = URL.canParse(url) ? new URL(url) : undefined
    if (parsed?.protocol !== 'https:' || parsed.host !== source.videoHost) {
      logger.warn('Item view refused: not on the game’s site', { url })
      return undefined
    }
    const file = `${createHash('sha256').update(url).digest('hex')}.mp4`
    if ([...views.values()].includes(file)) return file
    if (!due(url)) return undefined
    const response = await get(url, url)
    if (!response) return undefined
    const declared = Number(response.headers.get('content-length') ?? 0)
    const body = declared > maxBytes ? undefined : Buffer.from(await response.arrayBuffer())
    // An MP4 file starts with its "ftyp" box, whatever the server calls it.
    if (!body || body.length > maxBytes || body.toString('latin1', 4, 8) !== 'ftyp') {
      logger.warn('Item view refused: not a video of a sensible size', { url })
      return undefined
    }
    await mkdir(dir, { recursive: true })
    const temporary = join(dir, `${file}.${process.pid}.tmp`)
    try {
      await writeFile(temporary, body)
      await rename(temporary, join(dir, file))
    } finally {
      await rm(temporary, { force: true })
    }
    return file
  }

  async function refreshSource(
    source: ItemViewSource,
    drops: readonly CollectedDropView[]
  ): Promise<void> {
    // A drop with several rewards has no one video.
    const missing = drops.filter(
      (d) => d.game === source.game && d.claimedAt && d.rewards.length === 1 && !views.has(d.id)
    )
    const saveFor = async (
      drop: CollectedDropView,
      item: ListedItem | undefined
    ): Promise<boolean> => {
      if (!item) return false
      const file = await save(item.video, source)
      if (file) views.set(drop.id, file)
      return true
    }

    const unknown: CollectedDropView[] = []
    for (const drop of missing) {
      const day = drop.claimedAt!.slice(0, 10)
      const past = source.past.filter((i) => day >= i.claimedFrom && day <= i.claimedUntil)
      if (!(await saveFor(drop, matchItem(drop.rewards[0]!, past)))) unknown.push(drop)
    }

    const since = clock.now().getTime() - ROUND_MS
    const recent = unknown.filter((d) => Date.parse(d.claimedAt!) >= since)
    // A new claim is looked up at once; the same ones again only after a while.
    const key = `${source.page} ${recent
      .map((d) => d.id)
      .sort()
      .join(' ')}`
    if (recent.length > 0 && due(key)) {
      const response = await get(source.page, key)
      const listed = response ? source.parse(await response.text()) : []
      if (response && listed.length === 0) {
        logger.warn('No items found on the game’s drops page', { page: source.page })
      }
      try {
        for (const drop of recent) await saveFor(drop, matchItem(drop.rewards[0]!, listed))
      } catch (error) {
        // The page has them, but not every video came: read it again next time.
        triedAt.delete(key)
        throw error
      }
    }
  }

  async function refresh(drops: readonly CollectedDropView[]): Promise<void> {
    const before = views.size
    for (const source of sources) {
      const now = clock.now().getTime()
      if (now - (unreachableAt.get(source.game) ?? -Infinity) < UNREACHABLE_MS) continue
      try {
        await refreshSource(source, drops)
      } catch (error) {
        if (!(error instanceof Unreachable)) throw error
        unreachableAt.set(source.game, now)
        logger.debug('Item views: site not reached', { game: source.game, error: error.message })
      }
    }
    const saved = views.size - before
    if (saved === 0) return
    await store.write({ version: 1, views: Object.fromEntries(views) })
    logger.info('Saved item views', { saved })
  }

  return {
    async load() {
      try {
        const parsed = Saved.safeParse(await store.read())
        if (parsed.success) {
          for (const [id, file] of Object.entries(parsed.data.views)) views.set(id, file)
        }
      } catch (error) {
        logger.warn('Could not read the saved item views', { error })
      }
    },
    attach: (drops) =>
      drops.map((d) => {
        const file = views.get(d.id)
        return file ? { ...d, videoUrl: `${VIDEO_ORIGIN}/${file}` } : d
      }),
    refresh(drops) {
      running ??= refresh(drops)
        .catch((error: unknown) => logger.warn('Could not save item views', { error }))
        .finally(() => (running = undefined))
      return running
    },
    async read(file) {
      if (!FILE.test(file)) return undefined
      try {
        return await readFile(join(dir, file))
      } catch {
        // Deleted by hand: forget it, so it's downloaded again.
        for (const [id, name] of views) if (name === file) views.delete(id)
        return undefined
      }
    }
  }
}
