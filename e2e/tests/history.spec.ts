// The History page: claims (here, Twitch's own award times from the inventory), what was
// watched, and how campaigns ended, with views, a search, a game filter, and totals.
import { expect, test } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchApp, newUserDataDir, pageLink, player, signIn, twitchEndpoints } from './app'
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
    const current = player(page)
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
    const entries = ui.getByTestId('history-entry')
    await expect
      .poll(
        async () => {
          await pageLink(page, 'Up next').click()
          await historyLink.click()
          await expect(entries.first()).toBeVisible()
          return entries.filter({ hasText: /Watched for/ }).count()
        },
        { timeout: 15_000 }
      )
      .toBeGreaterThan(0)
    await expect(ui.getByRole('heading', { name: 'History', level: 1 })).toBeVisible()
    const watched = entries.filter({ hasText: /Watched for/ }).first()
    await expect(watched).toContainText(MINING_GAME.displayName)

    // Claims from Twitch's inventory say whose time it is.
    const claims = entries.and(page.locator('[data-kind="claim"]'))
    await expect(claims.first()).toBeVisible()
    await expect(claims.filter({ hasText: 'Time from Twitch' }).first()).toBeVisible()

    // New, Claimed, Missed and Completed each list only their own, or say there's none.
    const show = ui.getByRole('group', { name: 'Show' })
    for (const [name, own, none] of [
      ['New', '[data-kind="new"], [data-kind="newGame"]', 'No new campaigns in this range.'],
      ['Claimed', '[data-kind="claim"]', 'No drops claimed in this range.'],
      ['Missed', '[data-outcome="missed"]', 'No missed campaigns in this range.'],
      ['Completed', '[data-outcome="completed"]', 'No completed campaigns in this range.']
    ] as const) {
      const view = show.getByRole('button', { name, exact: true })
      await view.click()
      await expect(view).toHaveAttribute('aria-pressed', 'true')
      await expect(entries.and(page.locator(`:not(:is(${own}))`))).toHaveCount(0)
      if ((await entries.count()) === 0) await expect(ui.getByText(none)).toBeVisible()
    }
    await show.getByRole('button', { name: 'Everything' }).click()
    await expect(watched).toBeVisible()

    // The search finds by reward, game, campaign or channel.
    const title = (await claims.first().innerText())
      .split('\n')
      .find((l) => l.startsWith('Claimed '))!
    const firstReward = title.replace('Claimed ', '')
    const search = ui.getByRole('searchbox', { name: 'Search games, rewards and channels' })
    await search.fill(firstReward)
    await expect(entries.first()).toContainText(firstReward)
    await search.fill('no such thing anywhere')
    await expect(ui.getByText('Nothing matches these filters.')).toBeVisible()
    await ui.getByRole('button', { name: 'Clear filters' }).click()
    await expect(search).toHaveValue('')

    // The totals: claims by platform. (Nothing was watched for a whole minute, so no games.)
    const totals = ui.getByRole('complementary', { name: 'Totals' })
    const counted = String(await claims.count())
    await expect(totals.getByRole('row', { name: /^Drops claimed/ }).getByRole('cell')).toHaveText([
      counted,
      '0',
      counted
    ])
    // Kick has nothing of it.
    const platforms = ui.getByRole('group', { name: 'Platform' })
    await platforms.getByRole('button', { name: 'Kick' }).click()
    await expect(claims).toHaveCount(0)
    await platforms.getByRole('button', { name: 'Both' }).click()
    await search.fill(MINING_GAME.displayName)
    for (const text of await entries.allInnerTexts()) {
      expect(text).toContain(MINING_GAME.displayName)
    }
    await search.fill('')
    await expect(claims.first()).toBeVisible()

    // Library & app: the list change, and the pause and resume, newest first.
    await ui
      .getByRole('group', { name: 'Show' })
      .getByRole('button', { name: 'Library & app' })
      .click()
    await expect(entries.first()).toContainText('Rocket League excluded')
    await expect(entries.filter({ hasText: 'Paused all activity' })).toHaveCount(1)
    await expect(entries.filter({ hasText: 'Resumed mining' })).toHaveCount(1)
    await ui
      .getByRole('group', { name: 'Show' })
      .getByRole('button', { name: 'Everything' })
      .click()

    // The range is remembered on this device.
    const range = totals.getByRole('combobox', { name: 'Time range' })
    await range.selectOption({ label: 'All time' })
    await pageLink(page, 'Up next').click()
    await historyLink.click()
    await expect(range).toHaveValue('all')
  } finally {
    await app.close()
  }
})
