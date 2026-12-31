// The site's and README's screenshots (site/media/shots/), from the same demo stage as the
// trailer: 1440 × 810, no cursor, dark and light. Needs ffmpeg, for WebP.
import { test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { hold, openStage, TRAILER } from './stage'

const SHOTS = join(TRAILER, '..', '..', 'site', 'media', 'shots')

async function shot(page: Page, name: string): Promise<void> {
  await page.evaluate(() => document.getElementById('stage-cursor')?.remove())
  await page.mouse.move(-10, -10)
  await hold(page, 500)
  const png = join(SHOTS, `${name}.png`)
  await page.screenshot({ path: png })
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', png, '-quality', '90', join(SHOTS, `${name}.webp`)]) // prettier-ignore
  rmSync(png)
}

for (const theme of ['dark', 'light'] as const) {
  test(`screenshots, ${theme}`, async () => {
    mkdirSync(SHOTS, { recursive: true })
    const stage = await openStage({ theme })
    const { page } = stage
    const ui = page.getByTestId('next-ui')
    const name = (page: string): string => (theme === 'light' ? `${page}-light` : page)
    const go = async (hash: string): Promise<void> => {
      await page.evaluate((h) => (location.hash = h), hash)
      await hold(page, 900)
    }
    try {
      // Current across the top, a row of what's coming for each platform.
      await go('#/drops')
      await shot(page, name('timeline'))
      // Scrolled to Up next, with both players along the bottom.
      await ui.getByRole('main').evaluate((main) => {
        const next = main.querySelector('#d-next')!.closest('section')!
        main.scrollTop += next.getBoundingClientRect().top - main.getBoundingClientRect().top - 8
      })
      await shot(page, name('drops'))
      await go('#/library')
      await shot(page, name('library'))
      await go('#/priority')
      await shot(page, name('priority'))
      await go('#/history')
      await ui
        .getByRole('group', { name: 'Show' })
        .getByRole('button', { name: 'Claimed', exact: true })
        .click()
      await shot(page, name('history'))
    } finally {
      await stage.close()
    }
  })
}
