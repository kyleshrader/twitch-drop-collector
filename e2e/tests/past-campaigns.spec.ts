// Campaigns Twitch stops listing stay in the Library: the app saves a full copy of each campaign
// as the inventory loads, and shows its last copy once Twitch no longer lists it.
import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchApp, newUserDataDir, openGame, pageLink, signIn, twitchEndpoints } from './app'
import { startMockTwitch, type MockTwitch } from './mock-twitch'

/** The Overwatch campaign in the mock's inventory. */
const OVERWATCH = { id: '5f277031-448e-4eb2-8817-45f56779633c', name: 'OWCS Stage 3 Playoffs' }

let twitch: MockTwitch
test.beforeEach(async () => {
  twitch = await startMockTwitch()
})
test.afterEach(async () => {
  await twitch.close()
})

async function signedIn(page: Page): Promise<void> {
  // The saved session restores by itself on the second launch.
  const menu = page.getByRole('button', { name: 'Accounts and app menu', exact: true })
  await expect(page.getByTestId('signed-out').or(menu)).toBeVisible()
  if (!(await menu.isVisible())) await signIn(page)
}

test('a campaign Twitch stops listing is still shown, from its saved copy', async () => {
  const userDataDir = newUserDataDir()
  await writeFile(join(userDataDir, 'settings.json'), JSON.stringify({ version: 1, settings: {} }))
  const env = { TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)) }

  // First run: Twitch lists the campaign; the app saves its copy as the inventory loads.
  {
    const { app, window: page } = await launchApp(userDataDir, env)
    try {
      await signedIn(page)
      await openGame(page, 'Overwatch')
      await expect(page.getByRole('article', { name: OVERWATCH.name })).toBeVisible({
        timeout: 15_000
      })
    } finally {
      await app.close()
    }
  }

  // Second run: Twitch no longer lists it. The Library still shows it, with its drops.
  twitch.hidden.add(OVERWATCH.id)
  const { app, window: page } = await launchApp(userDataDir, env)
  try {
    await signedIn(page)
    await openGame(page, 'Overwatch')
    const ui = page.getByTestId('next-ui')
    // No longer listed, so it's under Earlier, from the saved copy: its name and drop count.
    await expect(ui.getByRole('heading', { name: 'Earlier' })).toBeVisible({ timeout: 15_000 })
    const past = ui.getByRole('button', { name: new RegExp(OVERWATCH.name) })
    await expect(past).toContainText(/\d+ of [1-9]\d* drops?/)
    await past.click()
    await expect(past).toHaveAttribute('aria-expanded', 'true')
  } finally {
    await app.close()
  }
})

test('the Library shows claimed drops as a gallery, for every game or one', async () => {
  const userDataDir = newUserDataDir()
  await writeFile(join(userDataDir, 'settings.json'), JSON.stringify({ version: 1, settings: {} }))
  // The gallery opens before the campaigns, and the claims in them, have loaded.
  let answer = (): void => {}
  twitch.gqlReady = new Promise((resolve) => (answer = resolve))
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  try {
    await signedIn(page)
    const ui = page.getByTestId('next-ui')
    await pageLink(page, 'Library').click()
    const show = ui.getByRole('group', { name: 'Show' })
    await show.getByRole('button', { name: 'Drops', exact: true }).click()
    // Each tile is a button named by its item and game.
    const items = ui.getByTestId('library-pane').locator('section[aria-label] button')
    await expect(ui.getByText('No drops yet. The ones you claim show up here')).toBeVisible()
    answer()
    await expect(items.first()).toBeVisible({ timeout: 15_000 })
    await expect(items.filter({ hasText: 'Overwatch' }).first()).toBeVisible()
    const everything = await items.count()

    // Up close: what it is, whose game, and when it was claimed. Escape closes it.
    const name = (await items.first().innerText()).split('\n')[0]!
    await items.first().click()
    const viewer = ui.getByRole('dialog', { name })
    await expect(viewer).toContainText(/Today|Yesterday|\d/)
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)

    // Search, then sort by game.
    await ui.getByRole('searchbox', { name: 'Search drops' }).fill('zzzz')
    await expect(ui.getByText('No drops match.')).toBeVisible()
    await ui.getByRole('searchbox', { name: 'Search drops' }).fill('')
    await ui
      .getByRole('group', { name: 'Sort' })
      .getByRole('button', { name: 'Game', exact: true })
      .click()
    await expect(ui.getByRole('region', { name: 'Overwatch', exact: true })).toBeVisible()
    await expect(items).toHaveCount(everything)

    // A game's page has its own drops only.
    await openGame(page, 'Overwatch')
    const gameShow = ui.getByRole('group', { name: 'Show' })
    const received = gameShow.getByRole('button', { name: /^Drops received \(\d+\)$/ })
    const count = Number(/\d+/.exec(await received.innerText())![0])
    expect(count).toBeGreaterThan(0)
    expect(count).toBeLessThan(everything)
    await received.click()
    await expect(ui.getByRole('main').locator('[data-keys="grid"] > button')).toHaveCount(count)
    await gameShow.getByRole('button', { name: 'Campaigns' }).click()
    await expect(page.getByRole('article', { name: OVERWATCH.name })).toBeVisible()
  } finally {
    await app.close()
  }
})
