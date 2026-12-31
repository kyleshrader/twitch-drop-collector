// Settings changed in the app are saved at once and survive a restart; a bad proxy address isn't
// saved; priority groups and their games can be ordered.
import { expect, test, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  launchApp,
  newUserDataDir,
  openFromMenu,
  openPriority,
  signIn,
  twitchEndpoints
} from './app'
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

/** Settings, from the app's menu (there's none before signing in). */
async function openSettings(page: Page): Promise<void> {
  await openFromMenu(page, 'Settings')
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
}

test('settings are saved as they change and survive a restart', async () => {
  const twitch = await startMockTwitch()
  const env = { TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)) }
  const userDataDir = newUserDataDir()
  const first = await launchApp(userDataDir, env)
  const page = first.window
  await signIn(page)
  await openSettings(page)
  await page.getByRole('switch', { name: 'Start in the tray' }).click()
  await page.getByRole('switch', { name: 'Notifications' }).click()
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click()
  await page.getByRole('switch', { name: 'Collect badge and emote campaigns' }).click()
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
    kickMining: { enableBadgesEmotes: true },
    network: { proxy: 'socks5://127.0.0.1:1080', connectionQuality: 4 },
    logging: { level: 'debug' },
    // Automatic updates are the default, so the switch turned them off.
    updates: { mode: 'notify', prereleases: true }
  })

  const second = await launchApp(userDataDir, env)
  try {
    await openSettings(second.window)
    const on = (name: string) => second.window.getByRole('switch', { name })
    await expect(on('Start in the tray')).toHaveAttribute('aria-checked', 'true')
    await expect(on('Notifications')).toHaveAttribute('aria-checked', 'false')
    await expect(on('Collect badge and emote campaigns')).toHaveAttribute('aria-checked', 'true')
    await expect(on('Install updates automatically')).toHaveAttribute('aria-checked', 'false')
    await expect(on('Get beta versions')).toHaveAttribute('aria-checked', 'true')
    await expect(second.window.getByLabel('Connection quality')).toHaveValue('4')
    await expect(second.window.getByLabel('Proxy')).toHaveValue('socks5://127.0.0.1:1080')
    expect(await second.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)).toBe('dark')
  } finally {
    await second.app.close()
    await twitch.close()
  }
})

test('a proxy address that isn’t valid is pointed out and not saved', async () => {
  const twitch = await startMockTwitch()
  const userDataDir = newUserDataDir()
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  /** Nothing was written: the file doesn't exist yet, or has no proxy. */
  const expectNoProxySaved = async (): Promise<void> => {
    const proxySaved = await saved(userDataDir)
      .then((s) => s.network.proxy)
      .catch(() => '')
    expect(proxySaved).toBe('')
  }
  const rejected = async (): Promise<void> => {
    const proxy = page.getByLabel('Proxy')
    await proxy.fill('not a proxy')
    await proxy.press('Enter')
    await expect(proxy).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('alert')).toContainText('That isn’t a proxy address.')
    await proxy.blur()
    await expectNoProxySaved()
  }
  try {
    // Before signing in, from the sign-in page's network dialog.
    await page.getByRole('button', { name: 'Network settings' }).click()
    await rejected()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    // And in Settings.
    await signIn(page)
    await openSettings(page)
    await rejected()
  } finally {
    await app.close()
    await twitch.close()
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
  /** A group's games in order. Each one's link is named "<game>, <group>, number N". */
  const expectGames = (name: string, games: string[]): Promise<void> =>
    expect
      .poll(() =>
        gamesIn(name).evaluateAll((all) =>
          all.map((e) => e.querySelector('a')!.getAttribute('aria-label')!.split(',')[0])
        )
      )
      .toEqual(games)
  const game = (group: string, name: string) =>
    gamesIn(group).filter({ has: page.getByRole('link', { name: new RegExp(`^${name}, `) }) })
  try {
    await signIn(page)
    // Tall enough for both groups: scrolling between press and move would cancel a drag.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1200, 1000))
    await openPriority(page)
    await expectGames('Priority', ['Rust', 'Marvel Rivals'])
    await expectGames('Excluded', ['Crimson Desert'])

    // Inside the group, with the keyboard: Space lifts a game, arrows move it, Space drops it.
    await page.getByRole('link', { name: /^Marvel Rivals, / }).focus()
    await page.keyboard.press(' ')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press(' ')
    await expectGames('Priority', ['Marvel Rivals', 'Rust'])
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust'])

    // A new group, named right away, with a game from Not set.
    await page.getByRole('button', { name: 'New group' }).click()
    await page.getByRole('textbox', { name: 'Group name' }).fill('When there’s time')
    await page.keyboard.press('Enter')
    const add = page.getByRole('complementary', { name: 'Add games' })
    await add.getByRole('combobox', { name: 'Add to group' }).selectOption('When there’s time')
    await add.getByRole('button', { name: 'Add Overwatch' }).click()
    await expectGames('When there’s time', ['Overwatch'])
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust', 'Overwatch'])

    // Dragged into the other group, before its game; then the whole group moves up.
    await game('Priority', 'Rust').dragTo(gamesIn('When there’s time').first(), {
      targetPosition: { x: 10, y: 60 }
    })
    await expectGames('When there’s time', ['Rust', 'Overwatch'])
    await page.getByRole('button', { name: 'Move When there’s time' }).focus()
    await page.keyboard.press(' ')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press(' ')
    await expect.poll(priority).toEqual(['Rust', 'Overwatch', 'Marvel Rivals'])
    // And a group dragged by its handle, onto the one above it.
    await page
      .getByRole('button', { name: 'Move Priority' })
      .dragTo(group('When there’s time').getByRole('heading'))
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust', 'Overwatch'])

    // The list: the same groups, dragged by rows. The view is kept, and Settings opens it too.
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click()
    await expectGames('When there’s time', ['Rust', 'Overwatch'])
    await game('When there’s time', 'Overwatch').dragTo(gamesIn('Priority').first(), {
      // Low in the row: it lands after it.
      targetPosition: { x: 300, y: (await gamesIn('Priority').first().boundingBox())!.height - 4 }
    })
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Overwatch', 'Rust'])
    await openSettings(page)
    // Pages open at their top, wherever the last one was scrolled to.
    const scroller = page.getByRole('main')
    await scroller.evaluate((m) => (m.scrollTop = 40))
    await page.getByRole('link', { name: 'Open, Priority groups' }).click()
    await expect(page.getByRole('heading', { name: 'Priority groups', level: 1 })).toBeVisible()
    expect(await scroller.evaluate((m) => m.scrollTop)).toBe(0)
    await expect(
      page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' })
    ).toHaveAttribute('aria-pressed', 'true')
    // A row's group button moves the game too.
    await game('Priority', 'Overwatch')
      .getByRole('button', { name: /^Priority group for Overwatch/ })
      .click()
    await page
      .getByRole('dialog', { name: /^Priority group for Overwatch/ })
      .getByRole('button', { name: 'When there’s time' })
      .click()
    await expect.poll(priority).toEqual(['Marvel Rivals', 'Rust', 'Overwatch'])

    // Deleting a group leaves its games in Not set.
    await page.getByRole('button', { name: 'Delete When there’s time' }).click()
    await expect(group('When there’s time')).toHaveCount(0)
    await expect(game('Not set', 'Overwatch')).toHaveCount(1)
    await expect.poll(priority).toEqual(['Marvel Rivals'])
  } finally {
    await app.close()
    await twitch.close()
  }
})
