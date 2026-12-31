// Launches the built desktop app (apps/desktop/out) with an isolated user data directory.
import {
  _electron as electron,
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

export async function launchApp(
  userDataDir = newUserDataDir(),
  extraEnv: Record<string, string> = {}
): Promise<{ app: ElectronApplication; window: Page; userDataDir: string }> {
  const app = await electron.launch({
    args: [MAIN_ENTRY],
    env: { ...appEnv(userDataDir), ...extraEnv }
  })
  const window = await app.firstWindow()
  await window.waitForLoadState('domcontentloaded')
  return { app, window, userDataDir }
}

/** A platform's player along the bottom: what it's collecting, or its sign-in. */
export const player = (page: Page, platform: 'Twitch' | 'Kick' = 'Twitch'): Locator =>
  page.getByRole('contentinfo').getByRole('region', { name: platform, exact: true })

export const signIn = (page: Page, platform: 'Twitch' | 'Kick' = 'Twitch'): Promise<void> =>
  player(page, platform)
    .getByRole('button', { name: `Sign in with ${platform}` })
    .click()

/** A page's link in the top bar. */
export const pageLink = (page: Page, name: 'Up next' | 'Library' | 'History'): Locator =>
  page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name })

/** Opens Priority from the Library. */
export async function openPriority(page: Page): Promise<void> {
  await pageLink(page, 'Library').click()
  await page.getByRole('link', { name: 'Edit priority' }).click()
}

/** Opens a game's page from the Library. */
export async function openGame(page: Page, game: string): Promise<void> {
  await pageLink(page, 'Library').click()
  await page
    .getByRole('navigation', { name: 'Games' })
    .getByRole('link', { name: game, exact: true })
    .click()
}

/** Moves a game to a priority group (or Not set, or Excluded) from its page, then to Up next. */
export async function setPlace(page: Page, game: string, place: string): Promise<void> {
  await openGame(page, game)
  await page.getByRole('button', { name: `Priority group for ${game}` }).click()
  await page.getByRole('radio', { name: place }).click()
  await pageLink(page, 'Up next').click()
}
