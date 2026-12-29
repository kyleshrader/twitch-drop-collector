// The app's pages (docs/new-ui/): signing in, the player along the bottom, Up next and its sorts,
// the Library, searching, and the keyboard, against the mock Twitch.
import { expect, test } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchApp, newUserDataDir, pageLink, player, signIn, twitchEndpoints } from './app'
import {
  MINING_CHANNELS,
  MINING_DROPS,
  MINING_GAME,
  startMockTwitch,
  type MockTwitch
} from './mock-twitch'

let twitch: MockTwitch
test.beforeEach(async () => {
  twitch = await startMockTwitch()
})
test.afterEach(async () => {
  await twitch.close()
})

interface SavedQueue {
  sort: string
  paused: boolean
  linkedFirst: boolean
  newInCustom: string
  order: string[]
}
const savedQueue = async (userDataDir: string): Promise<SavedQueue> =>
  (
    JSON.parse(await readFile(join(userDataDir, 'settings.json'), 'utf8')) as {
      settings: { queue: SavedQueue }
    }
  ).settings.queue

test('the app mines, pauses, reorders Up next and shows the Library', async () => {
  const userDataDir = newUserDataDir()
  // The mock's minable game is on the priority list, and other games are mined too.
  // Missing settings take their defaults.
  await writeFile(
    join(userDataDir, 'settings.json'),
    JSON.stringify({
      version: 1,
      settings: {
        mining: { priority: [MINING_GAME.displayName], priorityMode: 'endingSoonest' }
      }
    })
  )
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  // The window can't be made smaller than 920 × 400, frame and title bar included.
  const size = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0]!
    window.setSize(500, 300)
    return window.getSize()
  })
  expect(size).toEqual([920, 400])
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1100, 720))
  const ui = page.getByTestId('next-ui')
  const main = ui.getByRole('main')
  const current = player(page)
  const upNext = main.getByRole('region', { name: 'Up next', exact: true })
  const panel = main.getByRole('complementary')
  try {
    await signIn(page)

    // The player: the priority game's drop, on the game's most-watched channel, whose name
    // opens it on Twitch.
    const [first] = MINING_CHANNELS
    await expect(current).toContainText(
      `${MINING_GAME.displayName}, watching ${first!.broadcaster.displayName}`,
      { timeout: 15_000 }
    )
    await expect(
      current.getByRole('link', { name: first!.broadcaster.displayName })
    ).toHaveAttribute('href', `https://www.twitch.tv/${first!.broadcaster.login}`)
    await expect(current.getByRole('progressbar', { name: MINING_DROPS[0].name })).toBeVisible()

    // Text can't be selected except what's worth copying.
    const userSelect = (locator: typeof current): Promise<string> =>
      locator.evaluate((element) => getComputedStyle(element).userSelect)
    expect(await userSelect(current.getByText(MINING_DROPS[0].name).first())).toBe('text')
    expect(await userSelect(current.getByText(/ left$/))).toBe('none')
    expect(await userSelect(current.getByRole('button', { name: 'Pause Twitch' }))).toBe('none')
    // White on black or black on white: a button's text shows on its background.
    const colors = await current
      .getByRole('button', { name: 'Pause Twitch' })
      .evaluate((b) => [getComputedStyle(b).color, getComputedStyle(b).backgroundColor])
    expect(colors[0]).not.toBe(colors[1])

    // The channel menu opens upwards over the page (a trial click fails if anything covers it),
    // and closes on Escape.
    await current.getByRole('button', { name: 'Change Twitch channel' }).click()
    const channelMenu = page.getByRole('dialog', { name: 'Change Twitch channel' })
    await channelMenu.getByRole('button').first().click({ trial: true })
    await page.keyboard.press('Escape')
    await expect(channelMenu).toHaveCount(0)

    // Up next: the other games in order, numbered; the first one's campaigns are beside it.
    const tiles = upNext.getByTestId('shelf-tile')
    await expect(tiles.first()).toContainText('1')
    const cover = (n: number) => tiles.nth(n).getByRole('button')
    const firstGame = (await cover(0).getAttribute('aria-label'))!
    await expect(panel).toHaveAttribute('aria-label', firstGame)
    await expect(cover(0)).toHaveAttribute('aria-pressed', 'true')
    await expect(panel.getByRole('list', { name: /^Drops in / }).first()).toBeVisible()
    await expect(panel.getByTestId('queue-campaign').first()).toContainText('Ends in')

    // A game that needs linking waits; its panel has the link.
    const waiting = main.getByRole('region', { name: 'Waiting' })
    await waiting.getByRole('button', { name: 'Dark and Darker' }).click()
    await expect(panel).toHaveAttribute('aria-label', 'Dark and Darker')
    await expect(panel.getByRole('button', { name: 'Link account' }).first()).toBeVisible()

    // A notification opens #/drops/<campaign or drop>: its game is selected, the page scrolls to
    // it, focuses and highlights it, then the address goes back so the same one works again.
    await cover(0).click()
    const campaign = panel.getByTestId('queue-campaign').first()
    const target = (await campaign.getAttribute('data-target'))!
    await waiting.getByRole('button', { name: 'Dark and Darker' }).click()
    await page.evaluate((id) => (location.hash = `#/drops/${encodeURIComponent(id)}`), target)
    await expect(panel).toHaveAttribute('aria-label', firstGame)
    await expect(main.locator(`[data-target="${target}"]`)).toBeFocused()
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/drops')

    // Pause stops mining. It stays paused while games are moved: with nothing collected, every
    // game stays in Up next.
    await current.getByRole('button', { name: 'Pause Twitch' }).click()
    await expect(current).toContainText('Paused')
    await expect.poll(async () => (await savedQueue(userDataDir)).paused).toBe(true)

    // The sort menu: each sort says what it does; Custom can't be picked, only started; and
    // the sorts' two preferences are saved from it.
    const sortButton = upNext.getByRole('button', { name: 'Sort Up next' })
    await sortButton.click()
    const sortMenu = page.getByRole('dialog', { name: 'Sort Up next' })
    await expect(sortMenu.getByRole('radio', { name: /^Priority/ })).toHaveAttribute(
      'aria-checked',
      'true'
    )
    await expect(sortMenu.getByRole('radio', { name: /^Custom/ })).toHaveAttribute(
      'aria-disabled',
      'true'
    )
    await sortMenu.getByRole('checkbox', { name: /^Linked games first/ }).click()
    await expect.poll(async () => (await savedQueue(userDataDir)).linkedFirst).toBe(false)
    await sortMenu.getByRole('button', { name: 'At the bottom' }).click()
    await expect.poll(async () => (await savedQueue(userDataDir)).newInCustom).toBe('end')
    await sortMenu.getByRole('radio', { name: /^Ending soonest/ }).click()
    await expect(sortMenu).toHaveCount(0)
    await expect(sortButton).toHaveText('Sort: Ending soonest')
    await expect.poll(async () => (await savedQueue(userDataDir)).sort).toBe('ending')

    // Dragging a game switches the sort to Custom, which can be reset.
    await expect.poll(() => tiles.count()).toBeGreaterThan(1)
    const second = (await cover(1).getAttribute('aria-label'))!
    await tiles.nth(1).dragTo(tiles.nth(0), { targetPosition: { x: 10, y: 60 } })
    await expect(cover(0)).toHaveAccessibleName(second)
    await expect(sortButton).toHaveText('Sort: Custom')
    await expect.poll(async () => (await savedQueue(userDataDir)).sort).toBe('custom')
    expect((await savedQueue(userDataDir)).order.length).toBeGreaterThan(1)
    // The same from a campaign's menu.
    await cover(1).click()
    await panel
      .getByRole('button', { name: /^Actions for / })
      .first()
      .click()
    await page.getByRole('button', { name: 'Move earlier' }).click()
    await expect(cover(1)).toHaveAccessibleName(second)
    await sortButton.click()
    await sortMenu.getByRole('button', { name: 'Reset to Ending soonest' }).click()
    await expect(sortButton).toHaveText('Sort: Ending soonest')
    await sortButton.click()
    await sortMenu.getByRole('radio', { name: /^Priority/ }).click()
    await expect(sortButton).toHaveText('Sort: Priority')

    // Resume picks mining up again.
    await current.getByRole('button', { name: 'Resume Twitch' }).click()
    await expect(current).toContainText(MINING_GAME.displayName, { timeout: 15_000 })

    // At the smallest window size nothing scrolls sideways, and a menu stays inside the window.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(920, 400))
    await expect
      .poll(() =>
        upNext.evaluate((e) => e.parentElement!.scrollWidth - e.parentElement!.clientWidth)
      )
      .toBe(0)
    await sortButton.click()
    const menuBox = (await sortMenu.boundingBox())!
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    expect(menuBox.y).toBeGreaterThanOrEqual(0)
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(viewport.height)
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(viewport.width)
    await page.keyboard.press('Escape')

    // Middle-click autoscroll: hold the middle button and drag down; the page scrolls, and
    // stops when the button is let go.
    await pageLink(page, 'Library').click()
    await expect(main.getByRole('heading', { name: 'Library' })).toBeVisible()
    const scrollTop = (): Promise<number> => main.evaluate((m) => m.scrollTop)
    const area = (await main.boundingBox())!
    const start = { x: area.x + 10, y: area.y + 40 }
    await page.mouse.move(start.x, start.y)
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(start.x, start.y + 150, { steps: 5 })
    await expect.poll(scrollTop).toBeGreaterThan(0)
    await page.mouse.up({ button: 'middle' })
    const stopped = await scrollTop()
    await page.waitForTimeout(300)
    expect(await scrollTop()).toBe(stopped)
    await main.evaluate((m) => (m.scrollTop = 0))
    // A middle click without dragging keeps scrolling towards the mouse until the next click.
    await page.mouse.click(start.x, start.y, { button: 'middle' })
    await page.mouse.move(start.x, start.y + 150, { steps: 5 })
    await expect.poll(scrollTop).toBeGreaterThan(0)
    await page.mouse.click(start.x, start.y + 150)
    const clicked = await scrollTop()
    await page.waitForTimeout(300)
    expect(await scrollTop()).toBe(clicked)
    await main.evaluate((m) => (m.scrollTop = 0))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1100, 720))

    // The Library: the priority group with its game, being collected; the rest under Not set.
    const game = (name: string) => main.getByRole('link', { name, exact: true })
    const shelf = (name: string) => main.getByRole('region', { name, exact: true })
    await expect(shelf('Priority')).toContainText('Collecting now')
    await expect(shelf('Not set')).toBeVisible()
    // Filters: the mined game has claimed nothing yet, so "claimed in the last 7 days" leaves it
    // out; games with claims dated by Twitch stay.
    const filters = ui.getByRole('button', { name: 'Sort and filter' })
    await filters.click()
    const recent = page.getByRole('checkbox', { name: 'Only games claimed in the last 7 days' })
    await recent.click()
    await expect(recent).toHaveAttribute('aria-checked', 'true')
    await expect(game(MINING_GAME.displayName)).toHaveCount(0)
    await expect(main.getByRole('listitem').first()).toBeVisible()
    await recent.click()
    // Sorted by recently claimed, under date headings; never-claimed games come last.
    await page.getByRole('radio', { name: 'Recently claimed' }).click()
    await expect(shelf('Nothing claimed yet')).toContainText(MINING_GAME.displayName)

    // A game's page: its campaigns with their drops, and its group.
    await game(MINING_GAME.displayName).click()
    await expect(main.getByRole('heading', { name: MINING_GAME.displayName })).toBeVisible()
    const gameDrops = main.getByRole('list', { name: /^Drops in / })
    // The mined campaign has three drops (MINING_DROPS names the two the miner test uses).
    await expect(gameDrops.getByRole('listitem')).toHaveCount(3)
    await expect(gameDrops).toContainText(MINING_DROPS[0].name)
    await expect(
      main.getByRole('button', { name: `Priority group for ${MINING_GAME.displayName}` })
    ).toHaveText('Priority')
    await page.goBack()
    await expect(main.getByRole('heading', { name: 'Library' })).toBeVisible()

    // Searching finds Twitch games without drops too; one can be put in a group from its page.
    await filters.click()
    await page.getByRole('radio', { name: 'Priority groups' }).click()
    const searchBox = ui.getByRole('searchbox', { name: 'Search games' })
    await searchBox.fill('pebble')
    const onTwitch = shelf('On Twitch').getByRole('link')
    await expect(onTwitch).toHaveCount(2)
    await game('Pebble Dash').click()
    await expect(main.getByRole('heading', { name: 'Pebble Dash' })).toBeVisible()
    await expect(main.getByText('No campaigns right now.')).toBeVisible()
    // Its Twitch page: shown, not clicked (it would open the real browser).
    await expect(main.getByRole('button', { name: 'View on Twitch' })).toBeVisible()
    await main.getByRole('button', { name: 'Priority group for Pebble Dash' }).click()
    await page.getByRole('radio', { name: 'Priority' }).click()
    // Main looks the listed game up and saves its address (and box art) for good.
    const savedSlug = (): Promise<unknown> =>
      page.evaluate(async () => {
        const api = (window as unknown as { api: { invoke: (c: string) => Promise<unknown> } }).api
        const result = (await api.invoke('miner:getState')) as {
          value?: { games?: Record<string, { slug?: string }> }
        }
        return result.value?.games?.['Pebble Dash']?.slug
      })
    await expect.poll(savedSlug).toBe('pebble-dash')
    await page.goBack()
    await expect(shelf('Priority')).toContainText('Pebble Dash')

    // The keyboard. Alt+1 to Alt+3 go to the pages.
    await page.keyboard.press('Alt+3')
    await expect(pageLink(page, 'History')).toHaveAttribute('aria-current', 'page')
    await page.keyboard.press('Alt+2')
    await expect(pageLink(page, 'Library')).toHaveAttribute('aria-current', 'page')
    // Priority has no tab: it opens from the Library, and counts as part of it.
    await main.getByRole('link', { name: 'Edit priority' }).click()
    await expect(main.getByRole('heading', { name: 'Priority', level: 1 })).toBeVisible()
    await expect(pageLink(page, 'Library')).toHaveAttribute('aria-current', 'page')
    await expect(main.getByTestId('priority-game').first()).toContainText(MINING_GAME.displayName)
    // Ctrl+F from a page without a search goes to the Library's, with focus in it; the outline
    // is on the whole field, icon included.
    await page.keyboard.press('Control+F')
    await expect(searchBox).toBeFocused()
    await expect
      .poll(() => searchBox.evaluate((el) => getComputedStyle(el.parentElement!).outlineStyle))
      .toBe('solid')
    // A wall of games is one Tab stop; the arrow keys move in it.
    const covers = shelf('Not set').getByRole('link')
    await covers.first().focus()
    await page.keyboard.press('ArrowRight')
    await expect(covers.nth(1)).toBeFocused()
    await expect(covers.nth(1)).toHaveAttribute('tabindex', '0')
    await expect(covers.first()).toHaveAttribute('tabindex', '-1')
    // F1 opens the Accounts menu with its first item focused; Escape closes it.
    await page.keyboard.press('F1')
    const accounts = page.getByRole('dialog', { name: 'Accounts' })
    await expect(accounts.getByRole('button').first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(accounts.getByRole('button').nth(1)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(accounts).toHaveCount(0)
    // F5 refreshes the campaigns instead of reloading the window.
    const dashboards = (): number => twitch.gqlCalls.filter((op) => op === 'Inventory').length
    const refreshesBefore = dashboards()
    // Sent as the OS would: Playwright's own key presses skip the window's before-input-event.
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.sendInputEvent({
        type: 'keyDown',
        keyCode: 'F5'
      })
    )
    await expect.poll(dashboards).toBeGreaterThan(refreshesBefore)
    await expect(searchBox).toBeVisible()

    // Settings, from the Accounts menu.
    await ui.getByRole('button', { name: 'Accounts' }).click()
    await page.getByRole('button', { name: 'Settings' }).click()
    await expect(ui.getByRole('heading', { name: 'Settings' })).toBeVisible()
  } finally {
    await app.close()
  }
})
