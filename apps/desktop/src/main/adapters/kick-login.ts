// Signing in to Kick: its own form in the sign-in window. Kick has no login page: /login is the
// homepage, and the form is a dialog behind a button that narrow windows hide. So the app opens
// it, and keeps the homepage out of sight until it's there. Kick leaves the session in a cookie; the
// app takes it once Kick confirms whose it is, and keeps it encrypted like the Twitch session. The
// window's cookies are in memory only (its partition isn't persistent).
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

const FORM_TIMEOUT_MS = 15_000
const COVER_CSS = 'html { background: #191b1f !important } body { visibility: hidden !important }'
/** Presses Kick's "Log in" until the form shows; the button does nothing until the page is ready. */
const OPEN_FORM = `new Promise((resolve) => {
  const until = Date.now() + ${FORM_TIMEOUT_MS}
  const attempt = () => {
    if (document.querySelector('[role="dialog"] input[type="password"]')) return resolve(true)
    if (Date.now() > until) return resolve(false)
    document.querySelector('button[data-testid="login"]')?.click()
    setTimeout(attempt, 250)
  }
  attempt()
})`

/** Opens the form on the first page only, so closing it or coming back from Google is left alone. */
function openForm(contents: WebContents, logger: Logger): void {
  contents.once('did-navigate', () => {
    const cover = contents.insertCSS(COVER_CSS)
    cover.catch(() => undefined)
    const uncover = (): void => {
      void cover.then((key) => contents.removeInsertedCSS(key)).catch(() => undefined)
    }
    // Whatever happens, the page shows in the end (a bot check has to be seen, for one).
    const timer = setTimeout(uncover, FORM_TIMEOUT_MS)
    contents.once('destroyed', () => clearTimeout(timer))
    contents.once('dom-ready', () => {
      contents
        .executeJavaScript(OPEN_FORM)
        .then((opened) => {
          if (!opened) logger.warn('Kick login form not found')
        })
        .catch(() => undefined)
        .finally(() => {
          clearTimeout(timer)
          uncover()
        })
    })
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
    prepare: (contents) => openForm(contents, logger),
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
