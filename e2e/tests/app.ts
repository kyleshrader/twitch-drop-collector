// Launches the built desktop app (apps/desktop/out) with an isolated user data directory.
import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Locator,
  type Page
} from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const MAIN_ENTRY = fileURLToPath(
  new URL('../../apps/desktop/out/main/index.js', import.meta.url)
)

export function newUserDataDir(): string {
  return mkdtempSync(join(tmpdir(), 'tdc-e2e-'))
}

/** User data set to collect only games in a priority group, so nothing is watched until a test adds one. */
export function priorityOnlyDir(): string {
  const dir = newUserDataDir()
  const mining = { priorityMode: 'priorityOnly' }
  writeFileSync(
    join(dir, 'settings.json'),
    JSON.stringify({ version: 2, settings: { mining, kickMining: mining } })
  )
  return dir
}

/** Reads the app's log file (empty until it exists); for expect.poll. */
export const logOf = (userDataDir: string) => (): string => {
  const file = join(userDataDir, 'logs', 'main.log')
  return existsSync(file) ? readFileSync(file, 'utf8') : ''
}

/** process.env without undefined values, minus anything that would switch the app to dev mode. */
export function appEnv(userDataDir: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RENDERER_URL') env[key] = value
  }
  // Set TDC_E2E_SHOW_WINDOWS=1 to watch the tests; otherwise windows stay invisible.
  const invisible: Record<string, string> =
    process.env['TDC_E2E_SHOW_WINDOWS'] === '1' ? {} : { TDC_E2E_INVISIBLE: '1' }
  return {
    ...env,
    ...invisible,
    // Tests never talk to the real Twitch: unless a test supplies a mock, every endpoint points
    // at a closed local port.
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints('http://127.0.0.1:9')),
    TDC_ITEM_VIEWS_ORIGIN: 'http://127.0.0.1:9',
    TDC_KICK_ORIGIN: 'http://127.0.0.1:9',
    TDC_USER_DATA_DIR: userDataDir,
    // Undo the --password-store=basic switch Playwright's loader adds (see the app's main).
    TDC_E2E_REAL_KEYRING: '1'
  }
}

/** All Twitch endpoints served from one (mock) origin. */
export function twitchEndpoints(base: string): Record<string, string> {
  return {
    web: base,
    id: base,
    gql: `${base}/gql`,
    usher: base,
    pubsub: base.replace(/^http/, 'ws')
  }
}

/**
 * Lets a test see the claim notification. The app only notifies while its window isn't in front
 * (whether an invisible test window has the focus depends on what else is running), and it waits a
 * minute to say claims that come together at once: the wait is cut to `ms`.
 */
export const hearClaims = (app: ElectronApplication, ms = 5_000): Promise<void> =>
  app.evaluate(({ BrowserWindow }, ms) => {
    BrowserWindow.getAllWindows()[0]!.isFocused = () => false
    const real = globalThis.setTimeout
    globalThis.setTimeout = ((run: () => void, delay?: number) =>
      real(run, delay === 60_000 ? ms : delay)) as typeof setTimeout
  }, ms)

export async function launchApp(
  userDataDir = newUserDataDir(),
  extraEnv: Record<string, string> = {}
): Promise<{ app: ElectronApplication; window: Page; userDataDir: string }> {
  const app = await electron.launch({
    args: [MAIN_ENTRY],
    env: { ...appEnv(userDataDir), ...extraEnv }
  })
  // Closing while something is being collected asks first (the quit guard), and a second quit
  // goes through: so quit once before closing.
  const close = app.close.bind(app)
  app.close = async () => {
    await app.evaluate(({ app }) => app.quit()).catch(() => {})
    await close()
  }
  const window = await app.firstWindow()
  await window.waitForLoadState('domcontentloaded')
  return { app, window, userDataDir }
}

type Platform = 'Twitch' | 'Kick'

/** A platform's lane at the top of Drops: what it's collecting, or why it isn't. */
export const lane = (page: Page, platform: Platform = 'Twitch'): Locator =>
  page
    .getByRole('region', { name: 'Current', exact: true })
    .getByRole('article', { name: platform, exact: true })

/** Signs in from the signed-out page and starts, or from the app's menu once inside. */
export async function signIn(page: Page, platform: Platform = 'Twitch'): Promise<void> {
  const signedOut = page.getByTestId('signed-out')
  const menu = page.getByRole('button', { name: 'Accounts and app menu' })
  await expect(signedOut.or(menu)).toBeVisible()
  if (await signedOut.isVisible()) {
    await signedOut.getByRole('button', { name: `Sign in with ${platform}` }).click()
    await expect(signedOut.getByRole('button', { name: `Sign out of ${platform}` })).toBeVisible({
      timeout: 15_000
    })
    await signedOut.getByRole('button', { name: 'Start' }).click()
  } else {
    await menu.click()
    await page.getByRole('button', { name: `Sign in to ${platform}` }).click()
    await expect(
      page.getByRole('button', { name: new RegExp(`^${platform} account, `) })
    ).toBeVisible({ timeout: 15_000 })
    await page.keyboard.press('Escape')
  }
}

/** Signs out from the app's menu, answering the question. */
export async function signOut(page: Page, platform: Platform = 'Twitch'): Promise<void> {
  await page.getByRole('button', { name: 'Accounts and app menu' }).click()
  await page
    .getByRole('dialog', { name: 'Accounts and app menu' })
    .getByRole('group', { name: platform })
    .getByRole('button', { name: 'Sign out' })
    .click()
  await page
    .getByRole('alertdialog', { name: `Sign out of ${platform}?` })
    .getByRole('button', { name: 'Sign out' })
    .click()
}

/** A page's link in the top bar. */
export const pageLink = (page: Page, name: 'Library' | 'Drops' | 'History'): Locator =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })

/** Picks an item of the app's menu (the arrow in the top bar). */
export async function openFromMenu(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Accounts and app menu' }).click()
  await page
    .getByRole('dialog', { name: 'Accounts and app menu' })
    .getByRole('button', { name, exact: true })
    .click()
}

export const openPriority = (page: Page): Promise<void> => openFromMenu(page, 'Priority groups')

/** A game in the Library's list beside the page. */
export const listedGame = (page: Page, game: string): Locator =>
  page.getByRole('complementary', { name: 'Games' }).locator(`a[data-game="${game}"]`)

/** Opens a game's page from the Library. */
export async function openGame(page: Page, game: string): Promise<void> {
  await pageLink(page, 'Library').click()
  await listedGame(page, game).click()
  await expect(page.getByRole('heading', { name: game, level: 1 })).toBeVisible()
}

/** Moves a game to a priority group (or Not set, or Excluded) from its page, then goes to Drops. */
export async function setPlace(page: Page, game: string, place: string): Promise<void> {
  await openGame(page, game)
  const group = page.getByRole('button', { name: /^Priority group, / })
  await group.click()
  await page
    .getByRole('dialog', { name: /^Priority group, / })
    .getByRole('button', { name: place, exact: true })
    .click()
  await expect(group).toHaveAccessibleName(`Priority group, ${place}`)
  await pageLink(page, 'Drops').click()
}
