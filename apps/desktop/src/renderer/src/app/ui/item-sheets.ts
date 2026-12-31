// Makes each clip's two sheets, once: a hidden video is stepped through onto canvases, and main
// keeps the pictures. One clip at a time, when idle, and never while the window is hidden.
import { ITEM_SHEETS, type ItemSheetKind, type ItemView } from '@tdc/ipc-contract'
import { useEffect } from 'react'
import { invoke } from '../../ipc'
import { useItemViews } from '../../live'
import { coverCrop, sheetFrames } from './item-frames'

const STEP_TIMEOUT_MS = 10_000

const queue: { url: string; kinds: ItemSheetKind[] }[] = []
/** Clips already queued in this window, made or not. */
const asked = new Set<string>()
let working = false

const shown = (): Promise<void> =>
  new Promise((resolve) => {
    const check = (): void => {
      if (document.hidden) return
      document.removeEventListener('visibilitychange', check)
      resolve()
    }
    document.addEventListener('visibilitychange', check)
    check()
  })

const idle = (): Promise<void> =>
  new Promise((resolve) => window.requestIdleCallback(() => resolve(), { timeout: 5000 }))

/** Waits for the video's `event`, which `start` sets off. */
function after(video: HTMLVideoElement, event: string, start: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (ok: boolean): void => {
      window.clearTimeout(timer)
      video.removeEventListener(event, good)
      video.removeEventListener('error', bad)
      if (ok) resolve()
      else reject(new Error(`No ${event} from the clip`))
    }
    const good = (): void => done(true)
    const bad = (): void => done(false)
    const timer = window.setTimeout(bad, STEP_TIMEOUT_MS)
    video.addEventListener(event, good)
    video.addEventListener('error', bad)
    start()
  })
}

async function make(url: string, kinds: readonly ItemSheetKind[]): Promise<void> {
  const began = performance.now()
  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.preload = 'auto'
  try {
    await after(video, 'loadeddata', () => (video.src = url))
    const seconds = video.duration
    // Where a clip can't be seeked, every frame would be the first one.
    const { seekable } = video
    if (!seekable.length || seekable.end(0) < seconds - 0.5) throw new Error('Clip not seekable')
    const crop = coverCrop(video.videoWidth, video.videoHeight)
    const canvases = new Map(
      kinds.map((kind) => {
        const { size, cols, rows } = ITEM_SHEETS[kind]
        const canvas = document.createElement('canvas')
        canvas.width = size * cols
        canvas.height = size * rows
        const context = canvas.getContext('2d')!
        context.imageSmoothingQuality = 'high'
        return [kind, { canvas, context }]
      })
    )
    for (const frame of sheetFrames(kinds, seconds)) {
      await shown()
      // The first frame is already there, and seeking to where it is may say nothing.
      if (frame.time > 0) await after(video, 'seeked', () => (video.currentTime = frame.time))
      for (const { kind, x, y } of frame.cells) {
        const { size } = ITEM_SHEETS[kind]
        canvases.get(kind)!.context.drawImage(video, ...crop, x, y, size, size)
      }
    }
    for (const [kind, { canvas }] of canvases) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.8))
      if (!blob) throw new Error('The sheet could not be encoded')
      const data = new Uint8Array(await blob.arrayBuffer())
      const file = url.slice(url.lastIndexOf('/') + 1)
      await invoke('itemViews:saveSheet', { file, kind, seconds, data })
    }
    console.debug(`Item sheets made in ${Math.round(performance.now() - began)} ms`)
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}

async function work(): Promise<void> {
  if (working) return
  working = true
  for (let job = queue.shift(); job; job = queue.shift()) {
    await shown()
    await idle()
    // A clip that fails keeps its still picture, and is tried again next start.
    await make(job.url, job.kinds).catch((error: unknown) => console.warn(error))
  }
  working = false
}

function wanted(views: readonly ItemView[]): void {
  for (const view of views) {
    const kinds = (['tile', 'card'] as const).filter((kind) => !view[`${kind}Url`])
    if (kinds.length === 0 || asked.has(view.videoUrl)) continue
    asked.add(view.videoUrl)
    queue.push({ url: view.videoUrl, kinds })
  }
  void work()
}

/** For the app's window, once: makes the sheets that are missing. */
export function useSheetMaker(): void {
  const views = useItemViews()
  useEffect(() => {
    if (views) wanted(views)
  }, [views])
}
