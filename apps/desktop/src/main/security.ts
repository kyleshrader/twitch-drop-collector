// App-wide hardening from the Electron security checklist, applied to every webContents.
import { app, net, protocol, session, shell } from 'electron'
import { pathToFileURL } from 'node:url'
import { IMAGE_ORIGIN, IMAGE_SCHEME, VIDEO_ORIGIN, VIDEO_SCHEME } from '@tdc/ipc-contract'
import type { ImageCache } from './images/image-cache'
import type { ItemViews } from './item-views/item-views'
import {
  APP_HOST,
  APP_SCHEME,
  byteRange,
  isSafeExternalUrl,
  isSameOrigin,
  remoteImageUrl,
  resolveRendererPath
} from './policy'

/** Must run before the app is ready, and only once: each call replaces the previous list. */
export function registerAppSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
    { scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true } },
    // corsEnabled: the app reads a clip's frames into a canvas, to make its sheets.
    {
      scheme: VIDEO_SCHEME,
      privileges: { standard: true, secure: true, stream: true, corsEnabled: true }
    }
  ])
}

/**
 * Serves tdc-image://cache/?url=… from the image cache. Registered on the default session only,
 * so the sign-in window (its own partition) can't reach it.
 */
export function serveImages(cache: ImageCache): void {
  protocol.handle(IMAGE_SCHEME, async (request) => {
    const remote = request.method === 'GET' ? remoteImageUrl(request.url, IMAGE_ORIGIN) : null
    const image = remote ? await cache.get(remote) : undefined
    if (!image) return new Response(null, { status: 404 })
    return new Response(new Uint8Array(image.body), {
      headers: {
        'content-type': image.contentType,
        'cache-control': 'private, max-age=86400',
        'x-content-type-options': 'nosniff'
      }
    })
  })
}

/** Serves the saved item videos and sheets from tdc-video://items/<file>. */
export function serveItemViews(views: ItemViews, rendererOrigin: string): void {
  // Only the app's own pages may read them.
  const origin = new URL(rendererOrigin)
  const allowed = `${origin.protocol}//${origin.host}`
  protocol.handle(VIDEO_SCHEME, async (request) => {
    const file = isSameOrigin(request.url, VIDEO_ORIGIN)
      ? new URL(request.url).pathname.slice(1)
      : ''
    const body = request.method === 'GET' ? await views.read(file) : undefined
    if (!body) return new Response(null, { status: 404 })
    const headers = {
      'content-type': file.endsWith('.webp') ? 'image/webp' : 'video/mp4',
      'accept-ranges': 'bytes',
      'access-control-allow-origin': allowed,
      'x-content-type-options': 'nosniff'
    }
    // A video element asks for parts, to go back to the start when it loops.
    const range = byteRange(request.headers.get('range'), body.length)
    if (!range) {
      return new Response(new Uint8Array(body), {
        headers: { ...headers, 'content-length': String(body.length) }
      })
    }
    return new Response(new Uint8Array(body.subarray(range.start, range.end + 1)), {
      status: 206,
      headers: {
        ...headers,
        'content-length': String(range.end - range.start + 1),
        'content-range': `bytes ${range.start}-${range.end}/${body.length}`
      }
    })
  })
}

/** Serves the built renderer from app://renderer/ instead of file://. */
export function serveRenderer(rendererDir: string): void {
  protocol.handle(APP_SCHEME, (request) => {
    const url = new URL(request.url)
    const file = url.host === APP_HOST && resolveRendererPath(rendererDir, url.pathname)
    if (!file) return new Response(null, { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })
}

function openExternally(url: string): void {
  if (isSafeExternalUrl(url)) void shell.openExternal(url)
}

/** Denies new windows, off-origin navigation, webviews and all permission requests. */
// Windows that show someone else's site (the Twitch login window) say where they may navigate.
const navigationAllowances = new WeakMap<Electron.WebContents, (url: string) => boolean>()

/** Lets one specific webContents navigate to URLs matching `allow`. */
export function allowNavigation(
  contents: Electron.WebContents,
  allow: (url: string) => boolean
): void {
  navigationAllowances.set(contents, allow)
}

export function hardenWebContents(rendererOrigin: string): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      openExternally(url)
      return { action: 'deny' }
    })
    contents.on('will-navigate', (event, url) => {
      const allowance = navigationAllowances.get(contents)
      if (allowance ? allowance(url) : isSameOrigin(url, rendererOrigin)) return
      event.preventDefault()
      openExternally(url)
    })
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })

  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false)
  )
  session.defaultSession.setPermissionCheckHandler(() => false)
}
