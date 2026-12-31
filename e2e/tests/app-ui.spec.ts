// The app's pages: signing in, what's being collected at the top of Drops, Up next and its sorts,
// the Library and a game's page, Priority groups, History, Settings, the mini player, searching and
// the keyboard, against the mock Twitch.
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  lane,
  launchApp,
  listedGame,
  newUserDataDir,
  openFromMenu,
  pageLink,
  signIn,
  twitchEndpoints
} from './app'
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
  newInCustom: string
  order: string[]
}
const savedQueue = async (userDataDir: string): Promise<SavedQueue> =>
  (
    JSON.parse(await readFile(join(userDataDir, 'settings.json'), 'utf8')) as {
      settings: { queue: SavedQueue }
    }
  ).settings.queue

const resize = (app: ElectronApplication, width: number, height: number): Promise<number[]> =>
  app.evaluate(
    ({ BrowserWindow }, size) => {
      const window = BrowserWindow.getAllWindows()[0]!
      window.setSize(size.width, size.height)
      return window.getSize()
    },
    { width, height }
  )

/** F5, sent as the OS would (Playwright's own key presses skip the window's input handler). */
const refresh = (app: ElectronApplication): Promise<void> =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F5' })
  )

/** Takes a row by its left edge and lets go on another's top, as a user drags it. */
async function dragAbove(page: Page, row: Locator, above: Locator): Promise<void> {
  await above.scrollIntoViewIfNeeded()
  const from = (await row.boundingBox())!
  const to = (await above.boundingBox())!
  await page.mouse.move(from.x + 12, from.y + 24)
  await page.mouse.down()
  await page.mouse.move(to.x + 12, to.y + 4, { steps: 8 })
  await page.mouse.up()
}

test('the app mines, pauses, reorders Up next and shows the Library', async () => {
  test.setTimeout(90_000)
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
  expect(await resize(app, 500, 300)).toEqual([920, 400])
  await resize(app, 1100, 720)
  const ui = page.getByTestId('next-ui')
  const main = ui.getByRole('main')
  const current = lane(page)
  const upNext = main.getByRole('region', { name: /^Up next/ })
  try {
    await signIn(page)

    // The top of Drops: the priority game's drop, on the game's most-watched channel, whose name
    // opens it on Twitch, with all the campaign's drops in view.
    const [first] = MINING_CHANNELS
    await expect(current.getByRole('heading', { name: MINING_GAME.displayName })).toBeVisible({
      timeout: 15_000
    })
    await expect(
      current.getByRole('link', { name: first!.broadcaster.displayName })
    ).toHaveAttribute('href', `https://www.twitch.tv/${first!.broadcaster.login}`)
    await expect(current.getByRole('progressbar', { name: MINING_DROPS[0].name })).toBeVisible()
    for (const drop of MINING_DROPS) {
      await expect(current.getByRole('button', { name: drop.name }).first()).toBeVisible()
    }

    // Text can't be selected, as in an app; what's typed can.
    const userSelect = (locator: Locator): Promise<string> =>
      locator.evaluate((element) => getComputedStyle(element).userSelect)
    const pause = current.getByRole('button', { name: 'Pause Twitch' })
    expect(await userSelect(current.getByRole('heading'))).toBe('none')
    expect(await userSelect(pause)).toBe('none')
    // White on black or black on white: a button's text shows on its background.
    const colors = await pause.evaluate((b) => [
      getComputedStyle(b).color,
      getComputedStyle(b).backgroundColor
    ])
    expect(colors[0]).not.toBe(colors[1])

    // The channel menu opens over the page (a trial click fails if anything covers it), and
    // closes on Escape.
    await current.getByRole('button', { name: 'Change Twitch channel' }).click()
    const channelMenu = page.getByRole('dialog', { name: 'Change Twitch channel' })
    await channelMenu.getByRole('button').first().click({ trial: true })
    await page.keyboard.press('Escape')
    await expect(channelMenu).toHaveCount(0)

    // Up next: the other campaigns in order, each with its items, when it ends and Collect now.
    const rows = upNext.getByTestId('queue-row')
    const rowName = async (n: number): Promise<string> =>
      (await rows.nth(n).getByRole('article').getAttribute('aria-label'))!
    await expect.poll(() => rows.count()).toBeGreaterThan(1)
    await expect(rows.first()).toContainText('Ends in')
    await expect(rows.first().getByRole('button', { name: /^Collect .+ now$/ })).toBeVisible()
    const expand = rows.first().locator('button[aria-expanded]').first()
    await expand.click()
    await expect(expand).toHaveAttribute('aria-expanded', 'true')
    await expand.click()

    // A game that needs linking is listed apart, with its link; the section folds.
    const notLinked = main.getByRole('region', { name: /^Link accounts/ })
    const unlinked = notLinked.getByTestId('link-row').filter({ hasText: 'Dark and Darker' })
    await expect(unlinked.first().getByRole('button', { name: /Link/ }).first()).toBeVisible()
    await notLinked.getByRole('button', { name: 'Collapse Link accounts' }).click()
    await expect(unlinked).toHaveCount(0)
    await notLinked.getByRole('button', { name: 'Expand Link accounts' }).click()

    // A notification opens #/drops/<campaign or drop>: the page scrolls to it, focuses and
    // highlights it, then the address goes back so the same one works again.
    const target = (await rows.nth(1).getAttribute('data-target'))!
    await page.evaluate((id) => (location.hash = `#/drops/${encodeURIComponent(id)}`), target)
    await expect(main.locator(`[data-target="${target}"]`)).toBeFocused()
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/drops')

    // The time ahead: the next hours, a day or a week. A day's cell lists what's collected then.
    const ranges = main.getByRole('group', { name: 'Time range' })
    for (const [name, cells] of [
      ['24 hours', 'The next 24 hours'],
      ['Week', 'The next seven days']
    ] as const) {
      const range = ranges.getByRole('button', { name })
      await range.click()
      await expect(range).toHaveAttribute('aria-pressed', 'true')
      await expect(
        current.getByRole('group', { name: cells }).getByRole('button').first()
      ).toBeVisible()
    }
    await resize(app, 920, 400)
    await expect.poll(() => main.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    await resize(app, 1100, 720)
    await ranges.getByRole('button').first().click()

    // The mini player: a window of its own with the same lane, closed from itself.
    const miniButton = main.getByRole('button', { name: 'Mini player' })
    const opened = app.waitForEvent('window')
    await miniButton.click()
    const mini = await opened
    const player = mini.getByTestId('mini-player')
    await expect(player.getByRole('article', { name: 'Twitch' })).toContainText(
      MINING_GAME.displayName
    )
    await expect(miniButton).toHaveAttribute('aria-pressed', 'true')
    const closed = mini.waitForEvent('close')
    // The window goes with the click, which may not get to say it's done.
    await player
      .getByRole('button', { name: 'Hide mini player' })
      .click()
      .catch(() => {})
    await closed
    await expect(miniButton).toHaveAttribute('aria-pressed', 'false')

    // Pause stops mining. It stays paused while campaigns are moved.
    await pause.click()
    await expect(current).toContainText('Paused')
    await expect.poll(async () => (await savedQueue(userDataDir)).paused).toBe(true)

    // The sort menu: the sort in use is marked, and another one is saved.
    const sortButton = upNext.getByRole('button', { name: /^Sort: / })
    await expect(sortButton).toHaveAccessibleName('Sort: Priority')
    await sortButton.click()
    const sortMenu = page.getByRole('dialog', { name: /^Sort: / })
    const sort = (name: string): Locator => sortMenu.getByRole('button', { name, exact: true })
    await expect(sort('Priority')).toHaveAttribute('aria-pressed', 'true')
    await sort('Ending soonest').click()
    await expect(sortButton).toHaveAccessibleName('Sort: Ending soonest')
    await expect.poll(async () => (await savedQueue(userDataDir)).sort).toBe('ending')
    await page.keyboard.press('Escape')

    // Dragging a campaign switches the sort to Custom.
    const second = await rowName(1)
    await dragAbove(page, rows.nth(1).getByRole('article'), rows.nth(0).getByRole('article'))
    await expect.poll(() => rowName(0)).toBe(second)
    await expect(sortButton).toHaveAccessibleName('Sort: Custom')
    await expect.poll(async () => (await savedQueue(userDataDir)).sort).toBe('custom')
    expect((await savedQueue(userDataDir)).order.length).toBeGreaterThan(1)
    // Where new campaigns go in a custom order is picked in the same menu.
    await sortButton.click()
    await sortMenu
      .getByRole('group', { name: 'New campaigns in a custom order' })
      .getByRole('button', { name: 'At the end' })
      .click()
    await expect.poll(async () => (await savedQueue(userDataDir)).newInCustom).toBe('end')
    await page.keyboard.press('Escape')
    // Moving from a campaign's menu, and with Alt+arrows.
    await rows
      .nth(1)
      .getByRole('button', { name: / menu$/ })
      .click()
    await page.getByRole('button', { name: /^Move up/ }).click()
    await expect.poll(() => rowName(1)).toBe(second)
    await rows.nth(1).locator('button[aria-expanded]').first().focus()
    await page.keyboard.press('Alt+ArrowUp')
    await expect.poll(() => rowName(0)).toBe(second)
    await sortButton.click()
    await sortMenu.getByRole('button', { name: 'Reset to Priority' }).click()
    await expect(sortButton).toHaveAccessibleName('Sort: Priority')

    // Resume picks mining up again.
    await current.getByRole('button', { name: 'Resume Twitch' }).click()
    await expect(current).toContainText('Watching', { timeout: 15_000 })

    // At the smallest window size nothing scrolls sideways, and a menu stays inside the window.
    await resize(app, 920, 400)
    await expect.poll(() => main.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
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
    const pane = main.getByTestId('library-pane')
    await expect(pane.getByRole('group', { name: 'Show' })).toBeVisible()
    const scrollTop = (): Promise<number> => pane.evaluate((m) => m.scrollTop)
    const area = (await pane.boundingBox())!
    const start = { x: area.x + 10, y: area.y + 40 }
    await page.mouse.move(start.x, start.y)
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(start.x, start.y + 150, { steps: 5 })
    await expect.poll(scrollTop).toBeGreaterThan(0)
    await page.mouse.up({ button: 'middle' })
    const stopped = await scrollTop()
    await page.waitForTimeout(300)
    expect(await scrollTop()).toBe(stopped)
    await pane.evaluate((m) => (m.scrollTop = 0))
    // A middle click without dragging keeps scrolling towards the mouse until the next click.
    await page.mouse.click(start.x, start.y, { button: 'middle' })
    await page.mouse.move(start.x, start.y + 150, { steps: 5 })
    await expect.poll(scrollTop).toBeGreaterThan(0)
    await page.mouse.click(start.x, start.y + 150)
    const clicked = await scrollTop()
    await page.waitForTimeout(300)
    expect(await scrollTop()).toBe(clicked)
    await pane.evaluate((m) => (m.scrollTop = 0))
    await resize(app, 1100, 720)

    // The Library: the priority group with its game and when it ends; the rest under Not set.
    const game = (name: string): Locator => pane.locator(`a[data-game="${name}"]`)
    const shelf = (name: string): Locator => pane.getByRole('region', { name, exact: true })
    await expect(game(MINING_GAME.displayName)).toHaveAccessibleName(
      new RegExp(`^${MINING_GAME.displayName}, Ends in `)
    )
    await expect(shelf('Priority')).toContainText(MINING_GAME.displayName)
    await expect(shelf('Not set')).toBeVisible()
    // The list beside the covers: its quick filters narrow it. The mined game has no drops yet.
    const list = main.getByRole('complementary', { name: 'Games' })
    const listed = listedGame(page, MINING_GAME.displayName)
    const received = list.getByRole('button', { name: 'With drops received' })
    await received.click()
    await expect(received).toHaveAttribute('aria-pressed', 'true')
    await expect(listed).toHaveCount(0)
    await expect(list.locator('a[data-game]').first()).toBeVisible()
    await received.click()
    // A group collapses.
    await expect(listed).toBeVisible()
    const heading = list.getByRole('button', { name: /^Priority/ })
    await heading.click()
    await expect(heading).toHaveAttribute('aria-expanded', 'false')
    await expect(listed).toHaveCount(0)
    await heading.click()
    await expect(listed).toBeVisible()
    // Grouped by when something was last claimed; never-claimed games have a heading of their own.
    const grouping = pane.getByRole('button', { name: /^Group: / })
    await grouping.click()
    await page.getByRole('button', { name: 'Recently claimed', exact: true }).click()
    await expect(shelf('No drops yet')).toContainText(MINING_GAME.displayName)
    await grouping.click()
    await page.getByRole('button', { name: 'Priority group', exact: true }).click()

    // A game's page: its campaigns with their drops, and its group.
    await game(MINING_GAME.displayName).click()
    await expect(
      main.getByRole('heading', { name: MINING_GAME.displayName, level: 1 })
    ).toBeVisible()
    const drops = pane.getByRole('article').first().locator('[data-keys="list"] > button')
    // The mined campaign has three drops (MINING_DROPS names the two the miner test uses).
    await expect(drops).toHaveCount(3)
    await expect(drops.first()).toContainText(MINING_DROPS[0].name)
    await expect(pane.getByRole('button', { name: 'Priority group, Priority' })).toBeVisible()
    await page.goBack()
    await expect(pane.getByRole('group', { name: 'Show' })).toBeVisible()

    // Searching finds Twitch games without drops too; one can be put in a group from there.
    const searchBox = list.getByRole('searchbox', { name: 'Search your library, Twitch and Kick' })
    await searchBox.fill('pebble')
    const found = shelf('On Twitch and Kick')
    await expect(found.getByRole('button', { name: /^Add / })).toHaveCount(2)
    await found.getByRole('button', { name: 'Add Pebble Dash' }).click()
    await page.getByRole('button', { name: 'Priority', exact: true }).click()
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
    await searchBox.fill('')
    await expect(shelf('Priority')).toContainText('Pebble Dash')
    // Its page, with no campaigns, and where to look it up (shown, not clicked: that would open
    // the real browser).
    await listedGame(page, 'Pebble Dash').click()
    await expect(main.getByRole('heading', { name: 'Pebble Dash', level: 1 })).toBeVisible()
    await expect(main.getByText(/^No campaigns yet\. /)).toBeVisible()
    await expect(main.getByRole('button', { name: /Steam$/ })).toBeVisible()
    await page.goBack()

    // The keyboard. Alt+1 to Alt+3 go to the pages.
    for (const [key, name] of [
      ['Alt+3', 'History'],
      ['Alt+2', 'Drops'],
      ['Alt+1', 'Library']
    ] as const) {
      await page.keyboard.press(key)
      await expect(pageLink(page, name)).toHaveAttribute('aria-current', 'page')
    }
    // Priority groups has no tab: it opens from the Library, and counts as part of it.
    await pane.getByRole('link', { name: 'Priority groups' }).click()
    await expect(main.getByRole('heading', { name: 'Priority groups', level: 1 })).toBeVisible()
    await expect(
      main.getByRole('region', { name: 'Priority', exact: true }).getByTestId('priority-game')
    ).toHaveCount(2)
    // Ctrl+F goes to the page's own search, and from a page without one to the Library's, with
    // focus in it; the whole field, icon included, is marked.
    await page.keyboard.press('Control+F')
    await expect(main.getByRole('searchbox', { name: 'Search Twitch and Kick' })).toBeFocused()
    await openFromMenu(page, 'Settings')
    await expect(main.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
    await page.keyboard.press('Control+F')
    await expect(searchBox).toBeFocused()
    const border = (): Promise<string> =>
      searchBox.evaluate((el) => getComputedStyle(el.parentElement!).borderTopColor)
    const marked = await border()
    await searchBox.blur()
    await expect.poll(border).not.toBe(marked)
    // A wall of games is one Tab stop; the arrow keys move in it.
    const covers = shelf('Not set').locator('a[data-game]')
    await covers.first().focus()
    await page.keyboard.press('ArrowRight')
    await expect(covers.nth(1)).toBeFocused()
    await expect(covers.nth(1)).toHaveAttribute('tabindex', '0')
    await expect(covers.first()).toHaveAttribute('tabindex', '-1')
    // F1 opens the app's menu with its first item focused; Escape closes it.
    await page.keyboard.press('F1')
    const menu = page.getByRole('dialog', { name: 'Accounts and app menu' })
    await expect(menu.getByRole('button').first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByRole('button').nth(1)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    // F5 refreshes the campaigns instead of reloading the window.
    const dashboards = (): number => twitch.gqlCalls.filter((op) => op === 'Inventory').length
    const refreshesBefore = dashboards()
    await refresh(app)
    await expect.poll(dashboards).toBeGreaterThan(refreshesBefore)
    await expect(searchBox).toBeVisible()

    // History has what was watched; Settings opens from the app's menu.
    await pageLink(page, 'History').click()
    await expect(
      main.getByTestId('history-page').getByTestId('history-entry').first()
    ).toBeVisible()
    await openFromMenu(page, 'Settings')
    await expect(main.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
  } finally {
    await app.close()
  }
})

// docs/decisions.md 2026-12-28: Priority groups has no tab and belongs to the Library in the top
// bar. On its own so that the rest of the pages are still checked if this breaks.
test('Priority groups counts as part of the Library', async () => {
  const { app, window: page } = await launchApp(newUserDataDir(), {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  try {
    await signIn(page)
    await openFromMenu(page, 'Priority groups')
    await expect(page.getByRole('heading', { name: 'Priority groups', level: 1 })).toBeVisible()
    await expect(pageLink(page, 'Library')).toHaveAttribute('aria-current', 'page')
  } finally {
    await app.close()
  }
})
