// Signing in to Kick: its own form in the sign-in window. Kick has no login page: /login is the
// homepage, and the form is a dialog behind a button that narrow windows hide. So the app opens
// it, keeps it open, hides the homepage behind it and stops the homepage's streams. Kick leaves the
// session in a cookie; the app takes it once Kick confirms whose it is, and keeps it encrypted like
// the Twitch session. The window's cookies are in memory only (its partition isn't persistent).
import type { Cookie, Session, WebContents } from 'electron'
import type { Logger } from '@tdc/kernel'
import type { LoginSite } from './login-window'

export const KICK_LOGIN_PARTITION = 'kick-login'
const SESSION_COOKIE = 'session_token'

/** Where Kick's "continue with" buttons go, in the same window. */
const SIGN_IN_HOSTS = ['accounts.google.com', 'appleid.apple.com']

/** Kick's own pages and its Google and Apple sign-in, over https (or the test origin). */
export function isKickNavigationAllowed(url: string, web: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.origin === new URL(web).origin) return true
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'kick.com' ||
        parsed.hostname.endsWith('.kick.com') ||
        SIGN_IN_HOSTS.includes(parsed.hostname))
    )
  } catch {
    return false
  }
}

/** The session token in a cookie Kick set, if that's what it is. */
export function tokenFromCookie(
  cookie: Pick<Cookie, 'name' | 'value' | 'domain'>,
  web: string
): string | undefined {
  const domain = (cookie.domain ?? '').replace(/^\./, '')
  const host = new URL(web).hostname
  if (cookie.name !== SESSION_COOKIE || domain !== host || !cookie.value) return undefined
  try {
    return decodeURIComponent(cookie.value)
  } catch {
    return undefined
  }
}

/** Kick's player streams from Amazon IVS. */
const STREAM_HOST = /(^|\.)live-video\.net$/
const STREAM_FILE = /\.(m3u8|m4s|ts)$/i
const KICK_HOST = /(^|\.)kick\.com$/

/**
 * A video or stream request, which the sign-in page has no use for. Media is only refused from
 * Kick's own hosts, so a bot check's audio challenge still plays.
 */
export function isStreamRequest(url: string, resourceType: string): boolean {
  try {
    const { hostname, pathname } = new URL(url)
    if (STREAM_HOST.test(hostname) || STREAM_FILE.test(pathname)) return true
    return resourceType === 'media' && KICK_HOST.test(hostname)
  } catch {
    return false
  }
}

const FORM_TIMEOUT_MS = 15_000
/** Kick's sign-in dialog; signing up, a forgotten password and codes are all inside it. */
const DIALOG = '[data-testid="auth-modal"], [data-part="positioner"] [role="dialog"]'
/**
 * The homepage itself. The dialog, a bot check and notices sit beside it, so they still show
 * (as does any page of Kick's that isn't the homepage's layout).
 */
const HOMEPAGE = 'body > div[data-theatre]'
/**
 * Nothing behind a dialog shows, nor the homepage for the moment a closed one takes to come back
 * (the page script marks that).
 */
const BEHIND_CSS = `html { background: #191b1f !important }
body:has(${DIALOG}) > div[data-theatre], html[data-tdc-home] ${HOMEPAGE} { visibility: hidden !important }`
/** While a page is still getting its form up. */
const COVER_CSS = `html { overflow: hidden !important } ${HOMEPAGE} { visibility: hidden !important }`
/** Where the homepage is, and the form belongs. */
const FORM_PATHS = ['/', '/login']
/**
 * Presses Kick's "Log in" whenever no dialog is open on the homepage (the button does nothing until
 * the page is ready, and a closed dialog comes back). Resolves once the form shows, or gives up.
 */
const KEEP_FORM_OPEN = `new Promise((resolve) => {
  const until = Date.now() + ${FORM_TIMEOUT_MS}
  let seen = false
  const open = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
    .some((e) => !e.closest('#onetrust-consent-sdk') && e.getClientRects().length > 0)
  const attempt = () => {
    if (document.querySelector('[role="dialog"] input[type="password"]')) {
      seen = true
      resolve(true)
    } else if (Date.now() > until) resolve(false)
    const button = document.querySelector('button[data-testid="login"]')
    const home = ${JSON.stringify(FORM_PATHS)}.includes(location.pathname)
    document.documentElement.toggleAttribute('data-tdc-home', seen && home && !!button)
    if (home && !open()) button?.click()
    setTimeout(attempt, 250)
  }
  attempt()
})`

/** Opens the form on Kick's homepage, and keeps the homepage out of sight. */
function openForm(contents: WebContents, web: string, logger: Logger): void {
  const page = (): URL | undefined => {
    const url = new URL(contents.getURL())
    return url.origin === new URL(web).origin ? url : undefined
  }
  let uncover = (): void => undefined

  contents.on('did-navigate', () => {
    uncover()
    const url = page()
    if (!url) return
    contents.insertCSS(BEHIND_CSS).catch(() => undefined)
    if (!FORM_PATHS.includes(url.pathname)) return
    const cover = contents.insertCSS(COVER_CSS)
    cover.catch(() => undefined)
    // Whatever happens, the page shows in the end.
    const timer = setTimeout(() => uncover(), FORM_TIMEOUT_MS)
    uncover = () => {
      clearTimeout(timer)
      void cover.then((key) => contents.removeInsertedCSS(key)).catch(() => undefined)
    }
  })
  contents.once('destroyed', () => uncover())
  contents.on('dom-ready', () => {
    if (!page()) return
    contents
      .executeJavaScript(KEEP_FORM_OPEN)
      .then((opened) => {
        if (!opened) logger.warn('Kick login form not found')
        uncover()
      })
      .catch(() => undefined)
  })
}

export function kickLoginSite(deps: {
  web: string
  /** Whether the token belongs to a signed-in account. */
  accepts: (token: string) => Promise<boolean>
  logger: Logger
}): LoginSite {
  const { web, accepts, logger } = deps
  return {
    name: 'Kick',
    url: new URL('/login', web).href,
    allows: (url) => isKickNavigationAllowed(url, web),
    tokenIn: () => undefined,
    prepare: (contents) => openForm(contents, web, logger),
    guard(session) {
      // One listener per session; registering again would only replace it.
      session.webRequest.onBeforeRequest((details, callback) => {
        callback({ cancel: isStreamRequest(details.url, details.resourceType) })
      })
    },
    watch(session: Session, found) {
      const onChanged = (
        _event: unknown,
        cookie: Cookie,
        _cause: string,
        removed: boolean
      ): void => {
        const token = removed ? undefined : tokenFromCookie(cookie, web)
        if (!token) return
        void accepts(token).then((ok) => {
          if (ok) found(token)
        })
      }
      session.cookies.on('changed', onChanged)
      return () => session.cookies.off('changed', onChanged)
    }
  }
}
