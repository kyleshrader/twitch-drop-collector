// Videos of items turning, from the games' official sites (sources.ts), shown wherever a drop's
// picture is. Each is downloaded once and kept: the sites drop them from their pages when a round
// ends. A site is contacted only when the user has claimed one of its game's items, or a campaign
// the app lists has one, and there's no video of it.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FetchLike } from '@tdc/api'
import type { SettingsStore } from '@tdc/config'
import {
  MAX_CLIP_SECONDS,
  MAX_SHEET_BYTES,
  VIDEO_ORIGIN,
  type CollectedDropView,
  type ItemView,
  type SaveItemSheetInput
} from '@tdc/ipc-contract'
import type { Clock, Logger } from '@tdc/kernel'
import { z } from 'zod'
import type { ItemDrop } from './drops'
import { ITEM_VIEW_SOURCES, matchItem, type ItemViewSource, type ListedItem } from './sources'

const HOUR_MS = 60 * 60 * 1000
/** How long to wait after a site couldn't be reached. */
const UNREACHABLE_MS = 5 * 60 * 1000
/** A page lists only the current round, so it's not asked about older claims. */
const ROUND_MS = 30 * 24 * HOUR_MS
const FILE = /^[0-9a-f]{64}\.mp4$/
/** Raised when sheets are made another way, so the old ones are made again. */
const SHEET_VERSION = 2
const SHEET = new RegExp(`^[0-9a-f]{64}\\.v${SHEET_VERSION}\\.(tile|card)\\.webp$`)
const OLD_SHEET = /^[0-9a-f]{64}(\.v\d+)?\.(tile|card)\.webp$/

const sheetFile = (video: string, kind: 'tile' | 'card'): string =>
  `${video.slice(0, -4)}.v${SHEET_VERSION}.${kind}.webp`

const isWebp = (data: Uint8Array): boolean => {
  const head = Buffer.from(data.subarray(0, 12)).toString('latin1')
  return head.length === 12 && head.startsWith('RIFF') && head.endsWith('WEBP')
}

const Saved = z.object({
  version: z.literal(1),
  /** The video's file, by drop ID. */
  views: z.record(z.string(), z.string().regex(FILE)),
  /** Each sheeted video's length. */
  seconds: z.record(z.string().regex(FILE), z.number().positive()).default({})
})

/** The site couldn't be reached, which says nothing about the item. */
class Unreachable extends Error {}

export interface ItemViews {
  load(): Promise<void>
  /** The drops, with the address of each one's video if it's saved. */
  attach(drops: readonly CollectedDropView[]): CollectedDropView[]
  /** Finds and saves the videos these drops don't have yet. */
  refresh(drops: readonly ItemDrop[]): Promise<void>
  /** The clip, or that it's downloading, for each drop's picture; none where it'd be two. */
  lookup(drops: readonly ItemDrop[]): ItemView[]
  /** Keeps a sheet made from a saved video; false if it was refused. */
  saveSheet(input: SaveItemSheetInput): Promise<boolean>
  /** Told when a download starts or ends, so the views can be sent again. */
  onChange(listener: () => void): void
  /** A saved video or sheet, by its file name. */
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
  const seconds = new Map<string, number>()
  const sheets = new Set<string>()
  /** The drops whose clip is downloading, or waiting its turn to. */
  const fetching = new Set<string>()
  let changed = (): void => {}
  const triedAt = new Map<string, number>()
  /** When each source's site couldn't be reached. */
  const unreachableAt = new Map<string, number>()
  let running: Promise<void> | undefined
  /** The drops asked for while a refresh was running. */
  let next: readonly ItemDrop[] | undefined
  let writing: Promise<void> = Promise.resolve()

  const isDue = (key: string): boolean => {
    const last = triedAt.get(key)
    return last === undefined || clock.now().getTime() - last >= retryAfterMs
  }

  /** Whether to try now; at most once per `retryAfterMs` for a key. */
  const due = (key: string): boolean => {
    if (!isDue(key)) return false
    triedAt.set(key, clock.now().getTime())
    return true
  }

  const persist = (): Promise<void> => {
    const write = (): Promise<void> =>
      store.write({
        version: 1,
        views: Object.fromEntries(views),
        seconds: Object.fromEntries(seconds)
      })
    writing = writing.then(write, write)
    return writing
  }

  async function writeAtomically(file: string, body: Uint8Array): Promise<void> {
    await mkdir(dir, { recursive: true })
    const temporary = join(dir, `${file}.${process.pid}.tmp`)
    try {
      await writeFile(temporary, body)
      await rename(temporary, join(dir, file))
    } finally {
      await rm(temporary, { force: true })
    }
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
    await writeAtomically(file, body)
    return file
  }

  async function refreshSource(source: ItemViewSource, drops: readonly ItemDrop[]): Promise<void> {
    // A drop with several rewards has no one video.
    const missing = drops.filter(
      (d) => d.game === source.game && d.rewards.length === 1 && !views.has(d.id)
    )
    /** Saves the found clips one by one, all of them shown as on their way meanwhile. */
    const saveAll = async (found: readonly (readonly [ItemDrop, ListedItem])[]): Promise<void> => {
      const coming = found.filter(([, item]) => isDue(item.video))
      if (coming.length > 0) {
        for (const [drop] of coming) fetching.add(drop.id)
        changed()
      }
      try {
        for (const [drop, item] of found) {
          const file = await save(item.video, source)
          if (file) views.set(drop.id, file)
          if (fetching.delete(drop.id)) changed()
        }
      } finally {
        // One that didn't come stops saying it's on its way.
        const left = found.filter(([drop]) => fetching.delete(drop.id))
        if (left.length > 0) changed()
      }
    }
    const matched = (
      drops: readonly ItemDrop[],
      items: (drop: ItemDrop) => readonly ListedItem[]
    ): [ItemDrop, ListedItem][] =>
      drops.flatMap((drop) => {
        const item = matchItem(drop.rewards[0]!, items(drop))
        return item ? [[drop, item]] : []
      })

    const past = matched(missing, (drop) => {
      const day = (drop.claimedAt ?? drop.startsAt ?? '').slice(0, 10)
      return source.past.filter((i) => day >= i.claimedFrom && day <= i.claimedUntil)
    })
    const known = new Set(past.map(([drop]) => drop))
    const unknown = missing.filter((drop) => !known.has(drop))
    await saveAll(past)

    const since = clock.now().getTime() - ROUND_MS
    const recent = unknown.filter((d) => !d.claimedAt || Date.parse(d.claimedAt) >= since)
    // A new drop or claim is looked up at once; the same ones again only after a while.
    const keys = recent.map((d) => `${source.game} ${d.id} ${d.claimedAt ? 'claimed' : ''}`)
    if (!keys.some(isDue)) return
    for (const key of keys) triedAt.set(key, clock.now().getTime())
    const again = (): void => keys.forEach((key) => triedAt.delete(key))
    try {
      const listed: ListedItem[] = []
      for (const page of source.pages) {
        const response = await get(page, page)
        const items = response ? source.parse(await response.text()) : []
        if (response && items.length === 0) {
          logger.warn('No items found on the game’s drops page', { page })
        }
        listed.push(...items)
      }
      await saveAll(matched(recent, () => listed))
    } catch (error) {
      // The page or a video didn't come: read it again next time.
      again()
      throw error
    }
  }

  async function refresh(drops: readonly ItemDrop[]): Promise<void> {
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
    await persist()
    logger.info('Saved item views', { saved })
  }

  return {
    async load() {
      try {
        const parsed = Saved.safeParse(await store.read())
        if (parsed.success) {
          for (const [id, file] of Object.entries(parsed.data.views)) views.set(id, file)
          for (const [file, s] of Object.entries(parsed.data.seconds)) seconds.set(file, s)
          for (const file of await readdir(dir).catch(() => [])) {
            if (SHEET.test(file)) sheets.add(file)
            // Made the old way: nothing reads them again.
            else if (OLD_SHEET.test(file)) await rm(join(dir, file), { force: true })
          }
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
      next = drops
      running ??= (async () => {
        try {
          while (next) {
            const wanted = next
            next = undefined
            await refresh(wanted)
          }
        } catch (error) {
          logger.warn('Could not save item views', { error })
        } finally {
          running = undefined
        }
      })()
      return running
    },
    lookup(drops) {
      const byImage = new Map<string, Set<string>>()
      const coming = new Set<string>()
      for (const drop of drops) {
        const file = views.get(drop.id)
        if (!file && drop.imageUrl && fetching.has(drop.id)) coming.add(drop.imageUrl)
        if (!file || !drop.imageUrl) continue
        const files = byImage.get(drop.imageUrl) ?? new Set()
        byImage.set(drop.imageUrl, files.add(file))
      }
      const waiting = [...coming]
        .filter((imageUrl) => !byImage.has(imageUrl))
        .map((imageUrl): ItemView => ({ imageUrl, downloading: true }))
      const ready = [...byImage].flatMap(([imageUrl, files]): ItemView[] => {
        if (files.size !== 1) return []
        const [file] = files
        const view: ItemView = { imageUrl, videoUrl: `${VIDEO_ORIGIN}/${file!}` }
        const length = seconds.get(file!)
        if (length === undefined) return [view]
        view.seconds = length
        for (const kind of ['tile', 'card'] as const) {
          const sheet = sheetFile(file!, kind)
          if (sheets.has(sheet)) view[`${kind}Url`] = `${VIDEO_ORIGIN}/${sheet}`
        }
        return [view]
      })
      return [...ready, ...waiting]
    },
    onChange(listener) {
      changed = listener
    },
    async saveSheet({ file, kind, seconds: length, data }) {
      const known = FILE.test(file) && [...views.values()].includes(file)
      const sensible =
        data.byteLength <= MAX_SHEET_BYTES && length > 0 && length <= MAX_CLIP_SECONDS
      if (!known || !sensible || !isWebp(data)) {
        logger.warn('Item sheet refused', { file, kind, bytes: data.byteLength })
        return false
      }
      const sheet = sheetFile(file, kind)
      // Each is made once; one already there stays.
      if (sheets.has(sheet)) return false
      try {
        await writeAtomically(sheet, data)
        seconds.set(file, length)
        sheets.add(sheet)
        await persist()
      } catch (error) {
        logger.warn('Could not save an item sheet', { error })
        return false
      }
      return true
    },
    async read(file) {
      if (!FILE.test(file) && !SHEET.test(file)) return undefined
      try {
        return await readFile(join(dir, file))
      } catch {
        // Deleted by hand: forget it, so it's downloaded or made again.
        sheets.delete(file)
        for (const [id, name] of views) if (name === file) views.delete(id)
        return undefined
      }
    }
  }
}
