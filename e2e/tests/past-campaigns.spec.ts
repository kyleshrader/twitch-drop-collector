// Campaigns Twitch stops listing stay in the Library: the app saves a full copy of each campaign
// as the inventory loads, and shows its last copy once Twitch no longer lists it.
import { expect, test, type Page } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchApp, newUserDataDir, twitchEndpoints } from './app'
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

async function signIn(page: Page): Promise<void> {
  const button = page.getByRole('button', { name: 'Sign in with Twitch' })
  // The saved session may restore by itself on the second launch.
  await Promise.race([
    button.waitFor({ timeout: 15_000 }).then(() => button.click()),
    page.getByTestId('next-ui').getByRole('link', { name: 'Library' }).waitFor({ timeout: 15_000 })
  ])
}

async function openOverwatch(page: Page): Promise<void> {
  const ui = page.getByTestId('next-ui')
  await ui.getByRole('link', { name: 'Library' }).click()
  await ui
    .getByRole('navigation', { name: 'Library' })
    .getByRole('link', { name: /^Overwatch/ })
    .click()
}

test('a campaign Twitch stops listing is still shown, from its saved copy', async () => {
  const userDataDir = newUserDataDir()
  await writeFile(join(userDataDir, 'settings.json'), JSON.stringify({ version: 1, settings: {} }))
  const env = { TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)) }

  // First run: Twitch lists the campaign; the app saves its copy as the inventory loads.
  {
    const { app, window: page } = await launchApp(userDataDir, env)
    try {
      await signIn(page)
      await openOverwatch(page)
      const row = page.getByRole('row', { name: new RegExp(OVERWATCH.name) })
      await expect(row).toBeVisible({ timeout: 15_000 })
      await expect(row).not.toContainText('No longer listed')
    } finally {
      await app.close()
    }
  }

  // Second run: Twitch no longer lists it. The Library still shows it, marked, with its drops.
  twitch.hidden.add(OVERWATCH.id)
  const { app, window: page } = await launchApp(userDataDir, env)
  try {
    await signIn(page)
    await openOverwatch(page)
    const ui = page.getByTestId('next-ui')
    const row = ui.getByRole('row', { name: new RegExp(OVERWATCH.name) })
    await expect(row).toBeVisible({ timeout: 15_000 })
    await expect(row).toContainText('No longer listed')
    await expect(ui.getByText(/campaigns? seen, 0 listed by Twitch now/)).toBeVisible()
    await row.getByRole('button', { name: /^Show the drops in / }).click()
    await expect(
      ui
        .getByRole('list', { name: /^Drops in / })
        .getByRole('listitem')
        .first()
    ).toBeVisible()
    // Its copy is complete, so there's no "no details" footnote.
    await expect(ui.getByText(/(has|have) no details/)).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('the Library shows claimed drops as a gallery, for every game or one', async () => {
  const userDataDir = newUserDataDir()
  await writeFile(join(userDataDir, 'settings.json'), JSON.stringify({ version: 1, settings: {} }))
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  try {
    await signIn(page)
    const ui = page.getByTestId('next-ui')
    await ui.getByRole('link', { name: 'Library' }).click()
    const views = ui.getByRole('group', { name: 'View' })
    await views.getByRole('button', { name: 'Drops' }).click()
    const items = ui.getByTestId('gallery-item')
    await expect(items.first()).toBeVisible({ timeout: 15_000 })
    const everything = await items.count()

    // Up close: what it is, and when it was claimed. Escape closes it.
    await items.first().click()
    const viewer = ui.getByRole('dialog')
    await expect(
      viewer.getByRole('list', { name: 'Claimed' }).getByRole('listitem')
    ).not.toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)

    // Search, then group by game.
    await ui.getByRole('searchbox', { name: 'Search drops' }).fill('zzzz')
    await expect(ui.getByText('No drops match.')).toBeVisible()
    await ui.getByRole('searchbox', { name: 'Search drops' }).fill('')
    await ui
      .getByRole('group', { name: 'Group drops by' })
      .getByRole('button', { name: 'Game' })
      .click()
    await expect(items).toHaveCount(everything)

    // The view stays while moving to a game, which shows only its own drops, and back again.
    await ui
      .getByRole('navigation', { name: 'Library' })
      .getByRole('link', { name: /^Overwatch/ })
      .click()
    await expect(views.getByRole('button', { name: 'Drops' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    await expect.poll(() => items.count()).toBeLessThan(everything)
    await views.getByRole('button', { name: 'Campaigns' }).click()
    await expect(page.getByRole('row', { name: new RegExp(OVERWATCH.name) })).toBeVisible()
  } finally {
    await app.close()
  }
})
