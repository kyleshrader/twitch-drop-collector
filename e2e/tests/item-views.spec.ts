// Videos of claimed items: found on the game's drops page (a mock one here), saved, and shown in
// the Library's Drops view.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { launchApp, newUserDataDir, signIn, twitchEndpoints } from './app'
import { startMockTwitch } from './mock-twitch'

const VIDEO = readFileSync(fileURLToPath(new URL('../fixtures/turning.mp4', import.meta.url)))
const PAGE = `<a class="drop-box"><video loop>
  <source src="https://files.facepunch.com/round/hammer.mp4" type="video/mp4"></video>
  <span class="drop-type">Polar Bear Hammer</span></a>`

test('a claimed Rust item shows its video, saved from the drops page', async () => {
  const requests: string[] = []
  const site = createServer((req, res) => {
    requests.push(req.url ?? '')
    if (req.url === '/') res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE)
    else res.writeHead(200, { 'content-type': 'video/mp4' }).end(VIDEO)
  })
  await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve))
  const twitch = await startMockTwitch()
  const userDataDir = newUserDataDir()
  await writeFile(join(userDataDir, 'settings.json'), JSON.stringify({ version: 1, settings: {} }))
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)),
    TDC_ITEM_VIEWS_ORIGIN: `http://127.0.0.1:${(site.address() as AddressInfo).port}`
  })
  try {
    const db = new DatabaseSync(join(userDataDir, 'tdc.db'))
    db.prepare(
      `INSERT INTO claims (drop_id, campaign_id, game_name, drop_name, rewards, claimed_at, image_url)
       VALUES ('rust-hammer', 'rustmas', 'Rust', 'Polar Bear Hammer', '["Polar Bear Hammer"]', ?,
       'https://images.invalid/hammer.png')`
    ).run(Date.now())
    db.close()
    await signIn(page)
    const ui = page.getByTestId('next-ui')

    // Opening the view saves the video; it's there the next time the view loads.
    const open = (hash: string): Promise<void> =>
      page.evaluate((h) => void (location.hash = h), hash)
    await open('#/library/drops')
    const tile = ui.getByRole('button', { name: /Polar Bear Hammer/ })
    await expect(tile).toBeVisible({ timeout: 15_000 })
    // One drops page for each platform, then the video.
    await expect.poll(() => requests).toEqual(['/', '/', '/round/hammer.mp4'])
    await page.reload()
    await open('#/library/drops')
    // The tile turns: a sheet of frames made from the clip, over the still picture.
    await expect(tile.locator('[style*="background-image"]')).toBeAttached({ timeout: 15_000 })

    // It plays, and starts over at the end.
    await tile.click()
    const video = ui.getByRole('dialog', { name: 'Polar Bear Hammer' }).locator('video')
    await expect(video).toHaveAttribute('src', /^tdc-video:\/\/items\//)
    const wentBack = await video.evaluate(
      (el: HTMLVideoElement) =>
        new Promise<boolean>((resolve) => {
          let last = 0
          setTimeout(() => resolve(false), 8000)
          el.addEventListener('timeupdate', () => {
            if (el.currentTime < last) resolve(true)
            last = el.currentTime
          })
        })
    )
    expect(wentBack).toBe(true)
    expect(requests).toHaveLength(3)
  } finally {
    await app.close()
    await twitch.close()
    site.close()
  }
})
