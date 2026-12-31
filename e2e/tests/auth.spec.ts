// M7 acceptance: sign in and out against a mock Twitch, and no token is reachable from the
// renderer.
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lane, launchApp, newUserDataDir, signIn, signOut, twitchEndpoints } from './app'
import { ANDROID_CLIENT_ID, startMockTwitch, WINDOW_TOKEN, type MockTwitch } from './mock-twitch'

let twitch: MockTwitch
test.beforeEach(async () => {
  twitch = await startMockTwitch()
})
test.afterEach(async () => {
  await twitch.close()
})

const launch = (userDataDir = newUserDataDir()): ReturnType<typeof launchApp> =>
  launchApp(userDataDir, { TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)) })

const signedOutPage = (page: Page): ReturnType<Page['getByTestId']> =>
  page.getByTestId('signed-out')

/** The signed-out page's button: Twitch's login window (Android app client), as upstream. */
const startWindowSignIn = (page: Page): Promise<void> =>
  signedOutPage(page).getByRole('button', { name: 'Sign in with Twitch' }).click()

/** Signed in: the top bar has the account, by its login. */
async function expectSignedIn(page: Page): Promise<void> {
  await expect(
    page.getByRole('button', { name: 'Twitch account, e2euser', exact: true })
  ).toBeVisible({ timeout: 10_000 })
}

/** Everything the renderer can see or ask main for, as one string. */
async function everythingTheRendererCanReach(
  app: ElectronApplication,
  page: Page
): Promise<string> {
  const fromRenderer = await page.evaluate(async () => {
    const api = (window as unknown as { api: { invoke: (c: string) => Promise<unknown> } }).api
    const replies = await Promise.all(
      ['auth:getState', 'settings:get', 'app:getInfo'].map((c) => api.invoke(c))
    )
    return JSON.stringify({
      replies,
      html: document.documentElement.outerHTML,
      cookie: document.cookie,
      local: { ...localStorage },
      session: { ...sessionStorage }
    })
  })
  // Cookies in the app's own session (the login window uses a separate partition).
  const appCookies = await app.evaluate(async ({ session }) =>
    JSON.stringify(await session.defaultSession.cookies.get({}))
  )
  return fromRenderer + appCookies
}

test('signs in with the Twitch login window and keeps the token out of the renderer', async () => {
  const { app, window: page, userDataDir } = await launch()
  try {
    await startWindowSignIn(page)
    // The signed-out page names the account, and stays until Start.
    await expect(
      signedOutPage(page).getByRole('button', { name: 'Sign out of Twitch' })
    ).toBeVisible()
    await expect(signedOutPage(page)).toContainText('e2euser')
    await signedOutPage(page).getByRole('button', { name: 'Start' }).click()
    await expectSignedIn(page)

    // The login page was asked for exactly what Twitch's Android app asks for.
    expect(twitch.loginRequests[0]?.searchParams.get('client_id')).toBe(ANDROID_CLIENT_ID)
    // The login window closed itself.
    await expect
      .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length))
      .toBe(1)

    expect(await everythingTheRendererCanReach(app, page)).not.toContain(WINDOW_TOKEN)

    // Saved encrypted: the file exists, and the token isn't in it as plain text.
    const saved = readFileSync(join(userDataDir, 'session.bin'))
    expect(saved.length).toBeGreaterThan(0)
    expect(saved.toString('latin1')).not.toContain(WINDOW_TOKEN)
  } finally {
    await app.close()
  }
})

test('restores the session after a restart, then signs out completely', async () => {
  const userDataDir = newUserDataDir()
  const first = await launch(userDataDir)
  await signIn(first.window)
  await expectSignedIn(first.window)
  await first.app.close()

  const second = await launch(userDataDir)
  try {
    await expectSignedIn(second.window)
    expect(twitch.loginRequests).toHaveLength(1) // restored, not signed in again

    await signOut(second.window)
    await expect(
      signedOutPage(second.window).getByRole('button', { name: 'Sign in with Twitch' })
    ).toBeVisible()
    expect(existsSync(join(userDataDir, 'session.bin'))).toBe(false)
    const loginCookies = await second.app.evaluate(async ({ session }) =>
      session.fromPartition('persist:twitch-login').cookies.get({})
    )
    expect(loginCookies).toEqual([])
  } finally {
    await second.app.close()
  }
})

test('asks to sign in again when the saved token has been revoked', async () => {
  const userDataDir = newUserDataDir()
  const first = await launch(userDataDir)
  await signIn(first.window)
  await expectSignedIn(first.window)
  await first.app.close()

  twitch.validTokens.delete(WINDOW_TOKEN)
  const second = await launch(userDataDir)
  try {
    // The platform keeps its place, saying what happened, with the way back in.
    await expect(lane(second.window)).toContainText('Your Twitch session expired')
    await expect(lane(second.window).getByRole('button', { name: 'Sign in' })).toBeVisible()
    await expect(
      second.window.getByRole('button', { name: 'Twitch account, e2euser, session expired' })
    ).toBeVisible()
    expect(existsSync(join(userDataDir, 'session.bin'))).toBe(false)
  } finally {
    await second.app.close()
  }
})

test('the login window shows the page address in its own address bar', async () => {
  twitch.holdLogin = true
  const { app, window: page } = await launch()
  try {
    await startWindowSignIn(page)
    await expect(signedOutPage(page).getByRole('status')).toContainText('Waiting for Twitch…')

    // The address bar is our own static page, rendered from a data: URL.
    const addressBar = async (): Promise<string> =>
      app.evaluate(({ webContents }) => {
        const bar = webContents
          .getAllWebContents()
          .find((w) => w.getURL().startsWith('data:text/html'))
        return bar ? decodeURIComponent(bar.getURL().split(',').slice(1).join(',')) : ''
      })
    await expect.poll(addressBar).toContain('/login')
    const html = await addressBar()
    expect(html).toContain('127.0.0.1')
    expect(html).toContain('Not secure') // the mock is plain http; real Twitch shows Secure
    expect(html).not.toContain('client_id') // no query string

    const title = await app.evaluate(({ BaseWindow }) =>
      BaseWindow.getAllWindows().map((w) => w.getTitle())
    )
    expect(title).toContain(`Sign in to Twitch (${new URL(twitch.url).host})`)

    // Fixed size and no DevTools. (Zoom shortcuts are covered by unit tests: Electron has no
    // built-in zoom except through menus, which this window doesn't have.)
    // The address bar can show the URL before the page's own webContents reports it.
    await expect
      .poll(() =>
        app.evaluate(({ webContents }) =>
          webContents
            .getAllWebContents()
            .some((w) => w.getURL().includes('/login') && !w.getURL().startsWith('data:'))
        )
      )
      .toBe(true)
    const lockdown = await app.evaluate(async ({ BaseWindow, webContents }) => {
      const login = BaseWindow.getAllWindows().find((w) => w.getTitle().startsWith('Sign in'))!
      const twitchPage = webContents
        .getAllWebContents()
        .find((w) => w.getURL().includes('/login') && !w.getURL().startsWith('data:'))!
      twitchPage.openDevTools()
      return {
        resizable: login.isResizable(),
        maximizable: login.isMaximizable(),
        fullScreenable: login.isFullScreenable(),
        devTools: twitchPage.isDevToolsOpened(),
        // The mock is on loopback, a secure context, so WebAuthn would be there if enabled.
        secureContext: (await twitchPage.executeJavaScript('isSecureContext')) as boolean,
        passkeys: (await twitchPage.executeJavaScript('typeof PublicKeyCredential')) as string
      }
    })
    expect(lockdown).toEqual({
      resizable: false,
      // Electron doesn't implement maximizable on Linux; it always reports true there.
      maximizable: process.platform === 'linux',
      fullScreenable: false,
      devTools: false,
      secureContext: true,
      passkeys: 'undefined'
    })

    await page.getByRole('button', { name: 'Cancel signing in to Twitch' }).click()
    await expect(
      signedOutPage(page).getByRole('button', { name: 'Sign in with Twitch' })
    ).toBeEnabled()
    await expect
      .poll(() => app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().length))
      .toBe(1)
  } finally {
    await app.close()
  }
})
