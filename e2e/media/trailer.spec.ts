// Records the trailer's scenes (media/trailer/SCRIPT.md) from the invisible app window. Each
// scene runs a little longer than its slot; compose.mjs trims and times it.
import { test, type Locator, type Page } from '@playwright/test'
import { glide, hold, openStage, press, record, scrollBy } from './stage'

/** Drags a tile onto the near half of another, slowly enough to follow. */
async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
  const at = (await from.boundingBox())!
  await glide(page, { x: at.x + at.width / 2, y: at.y + at.height / 3 }, 700)
  await page.mouse.down()
  const box = (await to.boundingBox())!
  await glide(page, { x: box.x + 20, y: box.y + box.height / 2 }, 1000)
  await hold(page, 350)
  await page.mouse.up()
}

test('trailer scenes', async () => {
  const stage = await openStage()
  const { page } = stage
  const ui = page.getByTestId('next-ui')
  const main = ui.getByRole('main')
  const go = async (hash: string): Promise<void> => {
    await page.evaluate((h) => (location.hash = h), hash)
    await hold(page, 900)
  }
  try {
    // 1 · Twitch and Kick at the same time: both players, and Twitch's channels.
    await go('#/drops')
    await main.getByRole('button', { name: 'Overwatch' }).first().click()
    await hold(page, 600)
    await record(stage, '1-both', async () => {
      const players = ui.getByRole('contentinfo')
      await hold(page, 500)
      const twitch = players.getByRole('region', { name: 'Twitch', exact: true })
      const kick = players.getByRole('region', { name: 'Kick', exact: true })
      await glide(page, twitch.getByRole('progressbar'), 700)
      await hold(page, 500)
      await glide(page, kick.getByRole('progressbar'), 800)
      await hold(page, 500)
      await press(page, twitch.getByRole('button', { name: 'Change Twitch channel' }), 700)
      await hold(page, 3000)
      await page.keyboard.press('Escape')
      await hold(page, 500)
    })

    // 2 · Up next, in your order: sort it, then drag a game up.
    await record(stage, '2-order', async () => {
      await press(page, main.getByRole('button', { name: 'Sort Up next' }), 600)
      await hold(page, 900)
      await press(page, page.getByRole('radio', { name: /^Ending soonest/ }), 600)
      await hold(page, 500)
      // One platform's queue at a time can be dragged into order.
      await press(page, main.getByRole('button', { name: 'Twitch', exact: true }), 350)
      await hold(page, 350)
      const tiles = main.getByTestId('shelf-tile')
      await drag(page, tiles.nth(7), tiles.nth(1))
      await hold(page, 1700)
    })

    // 3 · Your games come first: move a game between groups, then the list.
    await go('#/priority')
    await record(stage, '3-priority', async () => {
      await hold(page, 700)
      const groups = main.getByTestId('priority-group')
      await drag(
        page,
        groups.nth(1).getByTestId('priority-game').nth(4),
        groups.nth(0).getByTestId('priority-game').nth(1)
      )
      await hold(page, 1500)
      await press(page, main.getByRole('button', { name: 'List', exact: true }), 800)
      await hold(page, 1900)
    })

    // 4 · Every game in one library: look through it, then open a game.
    await go('#/library')
    await record(stage, '4-library', async () => {
      await hold(page, 900)
      await glide(page, { x: 900, y: 420 }, 500)
      await scrollBy(page, 640, 1500)
      await hold(page, 500)
      await scrollBy(page, -640, 900)
      await press(page, main.getByRole('link', { name: 'Marvel Rivals', exact: true }).first(), 700)
      await hold(page, 2600)
    })

    // 5 · A history of every reward: all of it, claimed only, then a search.
    await go('#/history')
    await ui.getByRole('combobox', { name: 'Time range' }).selectOption('all')
    await hold(page, 500)
    await record(stage, '5-history', async () => {
      await hold(page, 900)
      await glide(page, { x: 600, y: 480 }, 500)
      await scrollBy(page, 420, 1100)
      await hold(page, 300)
      await scrollBy(page, -420, 700)
      const show = ui.getByRole('group', { name: 'Show' })
      await press(page, show.getByRole('button', { name: 'Claimed', exact: true }), 600)
      await hold(page, 1300)
      await press(page, main.getByRole('searchbox'), 700)
      await page.keyboard.type('rust', { delay: 140 })
      await hold(page, 1900)
    })

    // 6 · Dark or light.
    await go('#/settings')
    await record(stage, '6-themes', async () => {
      await hold(page, 600)
      const themes = ui.getByRole('group', { name: 'Theme' })
      await press(page, themes.getByRole('button', { name: 'Light' }), 700)
      await hold(page, 900)
      await press(page, ui.getByRole('link', { name: 'Up next' }), 600)
      await hold(page, 1500)
    })
  } finally {
    await stage.close()
  }
})
