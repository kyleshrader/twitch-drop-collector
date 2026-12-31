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

    // What's being collected shows all its items without a click, the current one with progress.
    const collecting = main.getByTestId('collecting-now')
    await expect(collecting).toHaveAccessibleName(MINING_GAME.displayName)
    for (const drop of MINING_DROPS) await expect(collecting).toContainText(drop.name)
    await expect(collecting.locator('[aria-current]')).toContainText(MINING_DROPS[0].name)

    // Up next: the other games in order, numbered, each with its campaigns and their items.
    const rows = upNext.getByTestId('queue-game')
    const rowName = async (n: number): Promise<string> =>
      (await rows.nth(n).getAttribute('aria-label'))!
    await expect(rows.first()).toContainText('1')
    await expect(
      rows
        .first()
        .getByRole('list', { name: /^Drops in / })
        .first()
    ).toBeVisible()
    await expect(rows.first().getByTestId('queue-campaign').first()).toContainText('Ends in')
    await expect(rows.first().getByRole('button', { name: 'Collect now' }).first()).toBeVisible()

    // A game that needs linking has its link beside it; the section folds.
    const notLinked = main.getByRole('region', { name: 'Not linked' })
    const unlinked = notLinked.getByRole('listitem', { name: 'Dark and Darker' })
    await expect(unlinked.getByRole('button', { name: 'Link account' }).first()).toBeVisible()
    await notLinked.getByRole('button', { name: 'Not linked' }).click()
    await expect(unlinked).toBeHidden()
    await notLinked.getByRole('button', { name: 'Not linked' }).click()

    // A notification opens #/drops/<campaign or drop>: the page scrolls to it, focuses and
    // highlights it, then the address goes back so the same one works again.
    const campaign = rows.first().getByTestId('queue-campaign').first()
    const target = (await campaign.getAttribute('data-target'))!
    await page.evaluate((id) => (location.hash = `#/drops/${encodeURIComponent(id)}`), target)
    await expect(main.locator(`[data-target="${target}"]`)).toBeFocused()
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#/drops')

    // The same queue as a timeline on top: what's being collected first, then the games in order.
    // A block goes to its game in the list. The view is remembered.
    await upNext.getByRole('button', { name: 'Timeline' }).click()
    const blocks = upNext.getByTestId('timeline-lane').getByRole('button')
    await expect(blocks.first()).toHaveAccessibleName(
      new RegExp(`^${MINING_GAME.displayName}, until`)
    )
    await expect(upNext.getByText(/ in the next 8 hours$/)).toBeVisible()
    await upNext.getByRole('button', { name: 'Week' }).click()
    await expect(upNext.getByText(/ in the next 7 days$/)).toBeVisible()
    await expect(blocks.nth(1)).toHaveAccessibleName(new RegExp(`^${await rowName(0)}, .+ to `))
    await blocks.nth(1).click()
    await expect(campaign).toBeFocused()
    await page.reload()
    await expect(blocks.first()).toBeVisible()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(920, 400))
    await expect.poll(() => main.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1100, 720))
    await upNext.getByRole('button', { name: 'List' }).click()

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
    await expect.poll(() => rows.count()).toBeGreaterThan(1)
    const second = await rowName(1)
    await rows
      .nth(1)
      .dragTo(rows.nth(0), { sourcePosition: { x: 20, y: 30 }, targetPosition: { x: 20, y: 10 } })
    await expect(rows.first()).toHaveAccessibleName(second)
    await expect(sortButton).toHaveText('Sort: Custom')
    await expect.poll(async () => (await savedQueue(userDataDir)).sort).toBe('custom')
    expect((await savedQueue(userDataDir)).order.length).toBeGreaterThan(1)
    // The same from a campaign's menu.
    await rows
      .nth(1)
      .getByRole('button', { name: /^Actions for / })
      .first()
      .click()
    await page.getByRole('button', { name: 'Move earlier' }).click()
    await expect(rows.nth(1)).toHaveAccessibleName(second)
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
    const pane = main.getByTestId('library-pane')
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
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1100, 720))

    // The Library: the priority group with its game, being collected; the rest under Not set.
    const game = (name: string) => pane.getByRole('link', { name, exact: true })
    const shelf = (name: string) => pane.getByRole('region', { name, exact: true })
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
    await expect(pane.getByRole('listitem').first()).toBeVisible()
    await recent.click()
    // Sorted by recently claimed, under date headings; never-claimed games come last.
    await page.getByRole('radio', { name: 'Recently claimed' }).click()
    await expect(shelf('Nothing claimed yet')).toContainText(MINING_GAME.displayName)

    // The list beside the covers: a group collapses, and its name shows only its games.
    const list = main.getByRole('navigation', { name: 'Games' })
    await filters.click()
    await page.getByRole('radio', { name: 'Priority groups' }).click()
    const listed = list.getByRole('link', { name: MINING_GAME.displayName, exact: true })
    await expect(listed).toBeVisible()
    await list.getByRole('button', { name: 'Collapse Priority' }).click()
    await expect(listed).toHaveCount(0)
    await list.getByRole('button', { name: 'Expand Priority' }).click()
    await expect(listed).toBeVisible()
    await list.getByRole('link', { name: /^Not set/ }).click()
    await expect(shelf('Not set')).toBeVisible()
    await expect(shelf('Priority')).toHaveCount(0)
    await list.getByRole('link', { name: /^All games/ }).click()
    await expect(shelf('Priority')).toBeVisible()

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
