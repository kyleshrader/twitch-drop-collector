// The History page: claims (here, Twitch's own award times from the inventory), what was
// watched, and how campaigns ended, with views, a search, a game filter, and totals.
import { expect, test } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchApp, newUserDataDir, lane, pageLink, signIn, twitchEndpoints } from './app'
import { MINING_GAME, startMockTwitch, type MockTwitch } from './mock-twitch'

let twitch: MockTwitch
test.beforeEach(async () => {
  twitch = await startMockTwitch()
})
test.afterEach(async () => {
  await twitch.close()
})

test('History lists claims, watching and ended campaigns, and filters them', async () => {
  const userDataDir = newUserDataDir()
  await writeFile(
    join(userDataDir, 'settings.json'),
    JSON.stringify({
      version: 1,
      settings: { mining: { priority: [MINING_GAME.displayName] } }
    })
  )
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)),
    // Watching is counted every half second instead of every minute.
    TDC_E2E_WATCH_TICK_MS: '500'
  })
  const ui = page.getByTestId('next-ui')
  try {
    await signIn(page)
    const current = lane(page)
    await expect(current).toContainText(MINING_GAME.displayName, { timeout: 20_000 })

    // Pausing and resuming, and a list change, are recorded as they happen.
    await current.getByRole('button', { name: 'Pause Twitch' }).click()
    await current.getByRole('button', { name: 'Resume Twitch' }).click()
    await current.getByRole('button', { name: 'Pause Twitch' }).waitFor()
    const settingsFile = join(userDataDir, 'settings.json')
    // As the game's menu does: through settings:update.
    await page.evaluate(
      (game) =>
        (
          window as unknown as {
            api: { invoke: (c: string, i: unknown) => Promise<unknown> }
          }
        ).api.invoke('settings:update', { lists: { exclude: [game] } }),
      'Rocket League'
    )
    await expect
      .poll(async () => (await readFile(settingsFile, 'utf8')).includes('Rocket League'))
      .toBe(true)

    // From the top bar (also Alt+3). It reads the history each time it opens.
    const historyLink = pageLink(page, 'History')
    await expect(historyLink).toHaveAttribute('aria-keyshortcuts', 'Alt+3')
    const history = ui.getByTestId('history-page')
    const entries = history.getByTestId('history-entry')
    const show = history.getByRole('group', { name: 'Show' })
    const view = async (name: string): Promise<void> => {
      const button = show.getByRole('button', { name, exact: true })
      await button.click()
      await expect(button).toHaveAttribute('aria-pressed', 'true')
    }
    await expect
      .poll(
        async () => {
          await pageLink(page, 'Drops').click()
          await historyLink.click()
          await view('Watching')
          return entries.filter({ hasText: `Started ${MINING_GAME.displayName}` }).count()
        },
        { timeout: 15_000 }
      )
      .toBeGreaterThan(0)
    const watched = entries.filter({ hasText: `Started ${MINING_GAME.displayName}` }).first()

    // New, Claimed, Missed and Completed each list only their own, or nothing.
    // (Text content: entries out of sight aren't rendered, so they have no inner text.)
    const titles = (): Promise<string[]> => entries.locator('div[title]').allTextContents()
    const other = /^(Started|Completed|Missed|Ended|New|Moved|Paused|Resumed|Updated) /
    for (const [name, own] of [
      ['New', /^New (campaign|campaigns|game), | started$/],
      ['Claimed', undefined],
      ['Missed', /^Missed /],
      ['Completed', /^Completed /]
    ] as const) {
      await view(name)
      for (const title of await titles()) {
        if (own) expect(title).toMatch(own)
        else expect(title).not.toMatch(other)
      }
      if ((await entries.count()) === 0) {
        await expect(history.getByText('Nothing found')).toBeVisible()
      }
    }
    await view('Claimed')
    await expect(entries.first()).toBeVisible()
    const claimed = await entries.count()
    const [firstReward = ''] = await titles()

    // The totals count the same claims.
    const totals = history.getByRole('region', { name: '30 days' })
    await expect(totals.getByText('Drops claimed').locator('..')).toHaveText(
      `Drops claimed${claimed}`
    )
    // Twitch is the only platform with a history, so there's no platform filter.
    await expect(history.getByRole('group', { name: 'Platform' })).toHaveCount(0)

    // The search finds by reward, game, campaign or channel.
    await view('Everything')
    await expect(watched).toBeVisible()
    const search = history.getByRole('searchbox', { name: 'Search history' })
    await search.fill(firstReward)
    await expect(entries.first()).toContainText(firstReward)
    await search.fill('no such thing anywhere')
    await expect(history.getByText('Nothing found')).toBeVisible()
    await search.fill(MINING_GAME.displayName)
    await expect(watched).toBeVisible()
    for (const text of await entries.allTextContents()) {
      expect(text).toContain(MINING_GAME.displayName)
    }
    await search.fill('')

    // Library & app: the list change, and the pause and resume, newest first.
    await view('Library & app')
    await expect(entries.first()).toContainText('Moved Rocket League to Excluded')
    await expect(entries.filter({ hasText: 'Paused collecting' })).toHaveCount(1)
    await expect(entries.filter({ hasText: 'Resumed collecting' })).toHaveCount(1)

    // The range picker changes what the totals cover.
    const allTime = history
      .getByRole('group', { name: 'Range' })
      .getByRole('button', { name: 'All time' })
    await allTime.click()
    await expect(allTime).toHaveAttribute('aria-pressed', 'true')
    await expect(history.getByRole('region', { name: 'All time' })).toBeVisible()

    // The range is remembered on this device.
    await pageLink(page, 'Drops').click()
    await pageLink(page, 'History').click()
    await expect(allTime).toHaveAttribute('aria-pressed', 'true')
  } finally {
    await app.close()
  }
})
