// Settings changed in the app are saved at once and survive a restart; a bad proxy address isn't
// saved; priority groups and their games can be ordered.
import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchApp, newUserDataDir, openPriority, signIn, twitchEndpoints } from './app'
import { startMockTwitch } from './mock-twitch'

interface SavedSettings {
  general: { startMinimized: boolean; trayNotifications: boolean; theme: string }
  mining: { priority: string[]; enableBadgesEmotes: boolean }
  network: { proxy: string; connectionQuality: number }
  logging: { level: string }
  updates: { mode: string; prereleases: boolean }
}
const saved = async (userDataDir: string): Promise<SavedSettings> =>
  (
    JSON.parse(await readFile(join(userDataDir, 'settings.json'), 'utf8')) as {
      settings: SavedSettings
    }
  ).settings

/** Settings is reachable signed out too (from the account menu once signed in). */
async function openSettings(page: Page): Promise<void> {
  await page.evaluate(() => (location.hash = '#/settings'))
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
}

test('settings are saved as they change and survive a restart', async () => {
  const userDataDir = newUserDataDir()
  const first = await launchApp(userDataDir)
  const page = first.window
  await openSettings(page)
  await page.getByRole('switch', { name: 'Start in the tray' }).click()
  await page.getByRole('switch', { name: 'Notifications' }).click()
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click()
  await page.getByRole('switch', { name: 'Mine badge and emote campaigns on Twitch' }).click()
  await page.getByRole('switch', { name: 'Install updates automatically' }).click()
  await page.getByRole('switch', { name: 'Get beta versions' }).click()
  await page.getByLabel('Connection quality').selectOption('4')
  await page.getByLabel('Log detail').selectOption('debug')
  const proxy = page.getByLabel('Proxy')
  await proxy.fill('socks5://127.0.0.1:1080')
  await proxy.press('Enter')
  await expect
    .poll(async () => (await saved(userDataDir)).network.proxy)
    .toBe('socks5://127.0.0.1:1080')
  // The theme is applied in main right away.
  expect(await first.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
  await first.app.close()

  expect(await saved(userDataDir)).toMatchObject({
    general: { startMinimized: true, trayNotifications: false, theme: 'dark' },
    mining: { enableBadgesEmotes: true },
    network: { proxy: 'socks5://127.0.0.1:1080', connectionQuality: 4 },
    logging: { level: 'debug' },
    // Automatic updates are the default, so the switch turned them off.
    updates: { mode: 'notify', prereleases: true }
  })

  const second = await launchApp(userDataDir)
  try {
    await openSettings(second.window)
    const on = (name: string) => second.window.getByRole('switch', { name })
    await expect(on('Start in the tray')).toHaveAttribute('aria-checked', 'true')
    await expect(on('Notifications')).toHaveAttribute('aria-checked', 'false')
    await expect(on('Mine badge and emote campaigns on Twitch')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await expect(on('Install updates automatically')).toHaveAttribute('aria-checked', 'false')
    await expect(on('Get beta versions')).toHaveAttribute('aria-checked', 'true')
    await expect(second.window.getByLabel('Connection quality')).toHaveValue('4')
    await expect(second.window.getByLabel('Proxy')).toHaveValue('socks5://127.0.0.1:1080')
    expect(await second.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
  } finally {
    await second.app.close()
  }
})

test('a proxy address that isn’t valid is pointed out and not saved', async () => {
  const userDataDir = newUserDataDir()
  const { app, window: page } = await launchApp(userDataDir)
  try {
    await openSettings(page)
    const proxy = page.getByLabel('Proxy')
    await proxy.fill('not a proxy')
    await proxy.press('Enter')
    await expect(proxy).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText(/Use an http:\/\/, https:\/\/, socks/)).toBeVisible()
    await proxy.blur()
    // Nothing was written: the file doesn't exist yet, or has no proxy.
    const proxySaved = await saved(userDataDir)
      .then((s) => s.network.proxy)
      .catch(() => '')
    expect(proxySaved).toBe('')
  } finally {
    await app.close()
  }
})

test('games move in their group, between groups, and with their group', async () => {
  const twitch = await startMockTwitch()
  const userDataDir = newUserDataDir()
  // Settings from before there were groups: the priority list becomes the first group.
  await writeFile(
    join(userDataDir, 'settings.json'),
    JSON.stringify({
      version: 1,
      settings: { mining: { priority: ['Rust', 'Marvel Rivals'], exclude: ['Crimson Desert'] } }
    })
  )
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  const group = (name: string) => page.getByRole('region', { name, exact: true })
  const gamesIn = (name: string) => group(name).getByTestId('priority-game')
  const priority = () => saved(userDataDir).then((s) => s.mining.priority)
  try {
    await signIn(page)
    // Tall enough for both groups: scrolling between press and move would cancel a drag.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1200, 1000))
    await openPriority(page)
    await expect(gamesIn('Priority')).toHaveText([/Rust/, /Marvel Rivals/])
    await expect(gamesIn('Excluded')).toHaveText([/Crimson Desert/])

    // Inside the group.
    await page.getByRole('button', { name: 'Marvel Rivals, options' }).click()
    await expect(page.getByRole('button', { name: 'Move later' })).toBeDisabled()
    await page.getByRole('button', { name: 'Move earlier' }).click()
    await expect(gamesIn('Priority')).toHaveText([/Marvel Rivals/, /Rust/])
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust'])

    // A new group, named right away, with a game from Not set.
    await page.getByRole('button', { name: 'New group' }).click()
    await page.getByRole('textbox', { name: 'Group name' }).fill('When there’s time')
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Add games to When there’s time' }).click()
    const add = page.getByRole('dialog', { name: 'Add games to When there’s time' })
    await add.getByRole('button', { name: /Overwatch/ }).click()
    await expect(gamesIn('When there’s time')).toHaveText([/Overwatch/])
    await page.keyboard.press('Escape')
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust', 'Overwatch'])

    // Dragged into the other group, before its game; then the whole group moves up.
    await gamesIn('Priority')
      .filter({ hasText: 'Rust' })
      .dragTo(gamesIn('When there’s time').first(), { targetPosition: { x: 10, y: 60 } })
    await expect(gamesIn('When there’s time')).toHaveText([/Rust/, /Overwatch/])
    await page.getByRole('button', { name: 'Move When there’s time up' }).click()
    await expect.poll(priority).toEqual(['Rust', 'Overwatch', 'Marvel Rivals'])
    // And a group dragged by its handle, onto the one above it.
    await group('Priority')
      .locator('[data-tip="Drag to reorder"]')
      .dragTo(group('When there’s time').getByRole('heading'))
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust', 'Overwatch'])

    // The list: the same groups, dragged by rows. The view is kept, and Settings opens it too.
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click()
    await expect(gamesIn('When there’s time')).toHaveText([/^2.*Rust/, /^3.*Overwatch/])
    await gamesIn('When there’s time')
      .filter({ hasText: 'Overwatch' })
      .dragTo(gamesIn('Priority').first(), { targetPosition: { x: 300, y: 45 } })
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Overwatch', 'Rust'])
    await openSettings(page)
    // Pages open at their top, wherever the last one was scrolled to.
    const scroller = page.getByRole('main')
    await scroller.evaluate((m) => (m.scrollTop = 40))
    await page.getByRole('link', { name: 'Edit priority' }).click()
    await expect(page.getByRole('heading', { name: 'Priority', level: 1 })).toBeVisible()
    expect(await scroller.evaluate((m) => m.scrollTop)).toBe(0)
    await expect(
      page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' })
    ).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Overwatch, options' }).click()
    await page.getByRole('radio', { name: 'When there’s time' }).click()
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust', 'Overwatch'])

    // Deleting a group leaves its games in Not set.
    await page.getByRole('button', { name: 'When there’s time options' }).click()
    await page.getByRole('button', { name: 'Delete group' }).click()
    await expect(group('When there’s time')).toHaveCount(0)
    await expect(gamesIn('Not set').filter({ hasText: 'Overwatch' })).toHaveCount(1)
    await expect.poll(priority).toEqual(['Marvel Rivals'])
  } finally {
    await app.close()
    await twitch.close()
  }
})
