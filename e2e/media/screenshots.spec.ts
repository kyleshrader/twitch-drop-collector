// The site's and README's screenshots (site/media/shots/), from the same demo stage as the
// trailer: 1440 × 810, no cursor.
import { test, type Page } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEMO_DATA, hold, openStage, TRAILER } from './stage'

const SHOTS = join(TRAILER, '..', '..', 'site', 'media', 'shots')

async function shot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.getElementById('stage-cursor')?.remove())
  await page.mouse.move(-10, -10)
  await hold(page, 500)
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

test('site screenshots', async () => {
  test.skip(!existsSync(DEMO_DATA), 'run media/trailer/demo-data.mjs first')
  mkdirSync(SHOTS, { recursive: true })
  const stage = await openStage()
  const { page } = stage
  const ui = page.getByTestId('next-ui')
  const go = async (hash: string): Promise<void> => {
    await page.evaluate((h) => (location.hash = h), hash)
    await hold(page, 900)
  }
  try {
    await go('#/drops')
    await shot(page, 'drops')

    await ui.getByRole('button', { name: /^Sort/ }).first().click()
    await shot(page, 'up-next-sort')
    await page.keyboard.press('Escape')

    await go('#/library')
    await shot(page, 'library')
    await ui
      .getByRole('main')
      .getByRole('link', { name: /^Overwatch/ })
      .first()
      .click()
    await shot(page, 'game')

    await go('#/priority')
    await shot(page, 'priority')

    await go('#/history')
    await ui.getByRole('combobox', { name: 'Time range' }).selectOption('all')
    const show = ui.getByRole('group', { name: 'Show' })
    await show.getByRole('button', { name: 'Claimed', exact: true }).click()
    await shot(page, 'history')

    await go('#/twitch-api')
    await ui.getByRole('button', { name: 'Simulate a change' }).click()
    await hold(page, 400)
    await ui.getByTestId('api-issue').first().click()
    await shot(page, 'twitch-api')

    await page.evaluate(() =>
      (
        window as unknown as { api: { invoke: (c: string, i: unknown) => Promise<unknown> } }
      ).api.invoke('settings:update', { general: { theme: 'light' } })
    )
    await go('#/drops')
    await shot(page, 'drops-light')
  } finally {
    await stage.close()
  }
})
