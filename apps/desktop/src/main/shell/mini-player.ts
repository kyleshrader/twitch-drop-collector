// The mini player's window: a small frameless one, opened only by the user. Its height follows
// its content, it stays on screen, and where it was is remembered.
import type { BrowserWindow, BrowserWindowConstructorOptions, Screen } from 'electron'
import type { SettingsStore } from '@tdc/config'
import type { MiniPlayerView } from '@tdc/ipc-contract'
import type { Logger } from '@tdc/kernel'
import { z } from 'zod'
import { SECURE_WEB_PREFERENCES } from '../policy'

export const MINI_WIDTH = 400
/** One row of the smallest size. */
export const MINI_MIN_HEIGHT = 40
/** The standard size with two platforms, until the page says its own. */
const FIRST_HEIGHT = 246

/** Where it first opens: this far from the right and bottom of the screen. */
const MARGIN = 16
const SAVE_DELAY_MS = 300
const DRAG_EVERY_MS = 16
/** Pixels the pointer goes before a press on a row is a drag. */
const DRAG_START = 3
/** A drag whose end never arrives stops by itself. */
export const DRAG_LIMIT_MS = 30_000
/** Rounding at display scales can put a window a pixel or two from where it was asked to be. */
const ROUNDING = 2
/** The window is shown once the page has a height; if it never says, it shows anyway. */
const SHOW_ANYWAY_MS = 5000

export interface Point {
  x: number
  y: number
}
export interface Rect extends Point {
  width: number
  height: number
}

const Saved = z.object({
  x: z.int().optional().catch(undefined),
  y: z.int().optional().catch(undefined),
  compact: z.boolean().catch(false),
  onTop: z.boolean().catch(true),
  upNextOpen: z.boolean().catch(false)
})

export interface Saved {
  position: Point | undefined
  compact: boolean
  onTop: boolean
  upNextOpen: boolean
}

export function parseSaved(data: unknown): Saved {
  const { x, y, compact, onTop, upNextOpen } = Saved.catch({
    compact: false,
    onTop: true,
    upNextOpen: false
  }).parse(data)
  return {
    position: x === undefined || y === undefined ? undefined : { x, y },
    compact,
    onTop,
    upNextOpen
  }
}

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/**
 * Where the window goes. `anchor` is where the user left its top left corner: a window too tall for
 * the room below it grows upward, and is back there once it's shorter. With no anchor, or one off
 * every screen, it sits at the lower right of the primary work area, 16 from the edges, and
 * `anchor` is undefined so it stays in that corner whatever its height.
 */
export function placeWindow(
  anchor: Point | undefined,
  height: number,
  workAreas: readonly Rect[],
  primary: Rect
): { anchor: Point | undefined; bounds: Rect } {
  const size = { width: MINI_WIDTH, height: MINI_MIN_HEIGHT }
  let area: Rect | undefined
  let most = 0
  for (const candidate of anchor ? workAreas : []) {
    const shared = overlap({ ...anchor!, ...size }, candidate)
    if (shared > most) [area, most] = [candidate, shared]
  }
  const on = area ?? primary
  const tall = Math.round(Math.max(MINI_MIN_HEIGHT, Math.min(height, on.height)))
  const kept = area ? anchor : undefined
  const at = kept ?? {
    x: on.x + on.width - MINI_WIDTH - MARGIN,
    y: on.y + on.height - tall - MARGIN
  }
  const y = Math.max(on.y, Math.min(at.y, on.y + on.height - tall))
  return { anchor: kept, bounds: { x: at.x, y, width: MINI_WIDTH, height: tall } }
}

/** Where a dragged window is, or undefined while the pointer has hardly moved. */
export function draggedTo(
  window: Point,
  from: Point,
  cursor: Point,
  moving: boolean
): Point | undefined {
  const dx = cursor.x - from.x
  const dy = cursor.y - from.y
  if (!moving && Math.hypot(dx, dy) <= DRAG_START) return undefined
  return { x: Math.round(window.x + dx), y: Math.round(window.y + dy) }
}

export interface MiniPlayer {
  load(): Promise<void>
  view(): MiniPlayerView
  window(): BrowserWindow | undefined
  toggle(): MiniPlayerView
  close(): void
  change(patch: {
    compact?: boolean | undefined
    onTop?: boolean | undefined
    upNextOpen?: boolean | undefined
  }): MiniPlayerView
  /** The height the page wants; false when the window is closed. */
  resize(height: number): boolean
  /** Starts or stops following the pointer; true while it does. */
  drag(dragging: boolean): boolean
}

export function createMiniPlayer(deps: {
  createWindow: (options: BrowserWindowConstructorOptions) => BrowserWindow
  preload: string
  screen: Pick<Screen, 'getAllDisplays' | 'getPrimaryDisplay' | 'getCursorScreenPoint' | 'on'>
  store: SettingsStore
  onChange: (view: MiniPlayerView) => void
  logger: Logger
}): MiniPlayer {
  const { screen, store, logger } = deps
  let saved: Saved = parseSaved(undefined)
  let window: BrowserWindow | undefined
  let height = FIRST_HEIGHT
  /** The bounds last asked for, to tell the user's moves from the app's. */
  let applied: Rect | undefined
  let sized = false
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let writing: Promise<void> = Promise.resolve()
  let stopDrag: (() => void) | undefined

  const write = (): void => {
    clearTimeout(saveTimer)
    saveTimer = undefined
    const { position, compact, onTop, upNextOpen } = saved
    const data = { ...position, compact, onTop, upNextOpen }
    writing = writing
      .then(() => store.write(data))
      .catch((error: unknown) => logger.warn('Saving the mini player failed', { error }))
  }
  const save = (): void => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(write, SAVE_DELAY_MS)
  }

  const view = (): MiniPlayerView => ({
    open: window !== undefined,
    compact: saved.compact,
    onTop: saved.onTop,
    upNextOpen: saved.upNextOpen
  })
  const changed = (): void => deps.onChange(view())

  const place = (): void => {
    if (!window || window.isDestroyed()) return
    const { anchor, bounds } = placeWindow(
      saved.position,
      height,
      screen.getAllDisplays().map((d) => d.workArea),
      screen.getPrimaryDisplay().workArea
    )
    saved = { ...saved, position: anchor }
    applied = bounds
    // The whole size every time: moving alone can grow a window on a scaled Windows display.
    window.setBounds(bounds)
  }

  const moved = (to: Point): void => {
    saved = { ...saved, position: to }
    save()
  }

  const drag = (dragging: boolean): boolean => {
    stopDrag?.()
    if (!dragging || !window || !applied) return false
    const target = window
    const [x = 0, y = 0] = target.getPosition()
    const from = screen.getCursorScreenPoint()
    let moving = false
    const follow = setInterval(() => {
      const to = draggedTo({ x, y }, from, screen.getCursorScreenPoint(), moving)
      if (!to || target.isDestroyed()) return
      moving = true
      applied = { ...to, width: MINI_WIDTH, height: applied!.height }
      target.setBounds(applied)
      moved(to)
    }, DRAG_EVERY_MS)
    const limit = setTimeout(() => stopDrag?.(), DRAG_LIMIT_MS)
    const stop = (): void => {
      clearInterval(follow)
      clearTimeout(limit)
      if (!target.isDestroyed()) target.off('blur', stop)
      stopDrag = undefined
    }
    target.on('blur', stop)
    stopDrag = stop
    return true
  }

  const open = (): void => {
    const next = deps.createWindow({
      width: MINI_WIDTH,
      height,
      title: 'Stream Drop Collector',
      show: false,
      frame: false,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: saved.onTop,
      useContentSize: true,
      webPreferences: { ...SECURE_WEB_PREFERENCES, preload: deps.preload }
    })
    window = next
    sized = false
    place()
    const fallback = setTimeout(() => {
      if (!next.isDestroyed()) next.show()
    }, SHOW_ANYWAY_MS)
    next.on('move', () => {
      const [x = 0, y = 0] = next.getPosition()
      if (!applied) return
      if (Math.abs(x - applied.x) <= ROUNDING && Math.abs(y - applied.y) <= ROUNDING) return
      applied = { ...applied, x, y }
      moved({ x, y })
    })
    next.on('show', () => clearTimeout(fallback))
    next.on('close', () => {
      stopDrag?.()
      write()
    })
    next.on('closed', () => {
      clearTimeout(fallback)
      if (window !== next) return
      window = undefined
      applied = undefined
      changed()
    })
    // A reloaded page starts its drag over.
    next.webContents.on('render-process-gone', () => stopDrag?.())
    changed()
  }

  const close = (): void => {
    window?.close()
  }

  return {
    async load() {
      try {
        saved = parseSaved(await store.read())
      } catch (error) {
        logger.warn('Reading the mini player’s place failed', { error })
      }
      screen.on('display-removed', place)
      screen.on('display-metrics-changed', place)
    },
    view,
    window: () => window,
    toggle() {
      if (window) close()
      else open()
      return view()
    },
    close,
    change(patch) {
      saved = {
        ...saved,
        compact: patch.compact ?? saved.compact,
        onTop: patch.onTop ?? saved.onTop,
        upNextOpen: patch.upNextOpen ?? saved.upNextOpen
      }
      window?.setAlwaysOnTop(saved.onTop)
      write()
      changed()
      return view()
    },
    resize(next) {
      if (!window || window.isDestroyed()) return false
      height = next
      place()
      if (!sized) {
        sized = true
        window.show()
      }
      return true
    },
    drag
  }
}
