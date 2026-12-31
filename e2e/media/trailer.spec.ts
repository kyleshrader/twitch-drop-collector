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

/** Drags a row of Up next straight up to another's place, held right of its pictures, so no popover opens. */
async function dragRow(page: Page, from: Locator, to: Locator): Promise<void> {
  const at = (await from.boundingBox())!
  const x = at.x + 900
  await glide(page, { x, y: at.y + at.height / 2 }, 700)
  await page.mouse.down()
  const box = (await to.boundingBox())!
  await glide(page, { x, y: box.y + box.height / 4 }, 1000)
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
    // 1 · Twitch and Kick at the same time: both lanes of what's being collected, and Twitch's
    // channels.
    await go('#/drops')
    await hold(page, 600)
    await record(stage, '1-both', async () => {
      await hold(page, 500)
      const twitch = main.getByRole('article', { name: 'Twitch', exact: true })
      const kick = main.getByRole('article', { name: 'Kick', exact: true })
      await glide(page, twitch.getByRole('progressbar').first(), 700)
      await hold(page, 500)
      await glide(page, kick.getByRole('progressbar').first(), 800)
      await hold(page, 500)
      await press(page, twitch.getByRole('button', { name: 'Change Twitch channel' }), 700)
      await hold(page, 3000)
      await page.keyboard.press('Escape')
      await hold(page, 500)
    })

    // 2 · Up next, in your order: sort it, then drag a game up.
    await record(stage, '2-order', async () => {
      const upNext = main.getByRole('region', { name: 'Up next', exact: true })
      await glide(page, { x: 720, y: 600 }, 350)
      // Up to the top of the page; the players slide in along the bottom.
      await scrollBy(page, 325, 700)
      await press(page, upNext.getByRole('button', { name: /^Sort/ }), 600)
      await hold(page, 500)
      await press(page, page.getByRole('button', { name: /^Ending soonest/ }), 450)
      await hold(page, 300)
      // One platform's queue on its own.
      const platforms = upNext.getByRole('group', { name: 'Platform' })
      await press(page, platforms.getByRole('button', { name: 'Twitch', exact: true }), 400)
      await hold(page, 300)
      const rows = upNext.getByTestId('queue-row')
      await dragRow(page, rows.nth(3), rows.nth(1))
      await hold(page, 1100)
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

    // 4 · Every game in one library: look through it, then open a game and both its campaigns.
    await go('#/library')
    await record(stage, '4-library', async () => {
      await hold(page, 500)
      await glide(page, { x: 900, y: 420 }, 500)
      await scrollBy(page, 560, 1000)
      await hold(page, 250)
      await scrollBy(page, -560, 600)
      await press(page, main.getByRole('link', { name: /^Marvel Rivals, / }), 700)
      await hold(page, 800)
      await press(page, main.getByRole('button', { name: /Heroes’ Week/ }).first(), 600)
      await hold(page, 1200)
    })

    // 5 · A history of every reward: all of it, claimed only, then a search.
    await go('#/history')
    await record(stage, '5-history', async () => {
      await hold(page, 900)
      await glide(page, { x: 600, y: 480 }, 500)
      await scrollBy(page, 420, 1100)
      await hold(page, 300)
      await scrollBy(page, -420, 700)
      const show = main.getByRole('group', { name: 'Show' })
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
      const themes = main.getByRole('group', { name: 'Theme' })
      await press(page, themes.getByRole('button', { name: 'Light' }), 700)
      await hold(page, 900)
      await press(page, ui.getByRole('link', { name: 'Drops', exact: true }), 600)
      await hold(page, 1500)
    })
  } finally {
    await stage.close()
  }
})
