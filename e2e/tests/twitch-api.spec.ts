// The Twitch checks: a response that no longer matches what the app expects is logged to
// logs/twitch-api.log (redacted), told by the bell, and shown on the Twitch checks page, where
// it can be opened, reported, dismissed, and collecting paused.
import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  lane,
  launchApp,
  newUserDataDir,
  openFromMenu,
  priorityOnlyDir,
  signIn,
  twitchEndpoints
} from './app'
import { startMockTwitch, type MockTwitch } from './mock-twitch'

let twitch: MockTwitch
test.beforeEach(async () => {
  twitch = await startMockTwitch()
})
test.afterEach(async () => {
  await twitch.close()
})

test('a changed Twitch response is logged, told and shown with expected vs actual', async () => {
  const userDataDir = newUserDataDir()
  await writeFile(join(userDataDir, 'settings.json'), JSON.stringify({ version: 1, settings: {} }))
  // Twitch "changed" the avatar query: the picture comes back as a number, next to the user's
  // own ID and login (which must not end up in the log or the report).
  twitch.changed.set('UserAvatar', {
    user: { id: '4242', login: 'e2euser', profileImageURL: 70 }
  })
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  const ui = page.getByTestId('next-ui')
  try {
    await signIn(page)

    // Its own log file, with what was expected and what came back, and nothing personal.
    const logFile = join(userDataDir, 'logs', 'twitch-api.log')
    await expect.poll(() => existsSync(logFile)).toBe(true)
    const line = JSON.parse(readFileSync(logFile, 'utf8').trim().split('\n')[0]!) as {
      endpoint: string
      checks: { path: string; expected: unknown; actual: unknown }[]
    }
    expect(line.endpoint).toBe('UserAvatar')
    expect(line.checks[0]).toMatchObject({
      path: 'user.profileImageURL',
      expected: { type: ['string', 'null'] },
      actual: 70
    })
    expect(readFileSync(logFile, 'utf8')).not.toMatch(/4242|e2euser/)

    // The bell has one notice for it, which opens the Twitch checks page.
    await ui.getByRole('button', { name: /^Notifications, \d+$/ }).click()
    const notices = page.getByRole('dialog', { name: 'Notifications' })
    await expect(notices).toContainText('Twitch changed something')
    await notices.getByRole('button', { name: 'See what changed' }).click()
    await expect(ui.getByRole('heading', { name: 'Twitch checks', level: 2 })).toBeVisible()
    const row = ui.getByTestId('api-issue')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('Profile picture changed')

    // Test calls: one request on its own.
    const calls = ui.getByTestId('api-call')
    const search = calls.filter({ hasText: 'SearchGames' })
    await search.getByRole('button', { name: 'Test Search games' }).click()
    await expect(search).toContainText(/OK, \d+ ms/)
    // All of them: the avatar one still differs, and counts again on its issue.
    await ui.getByRole('button', { name: 'Test all' }).click()
    await expect(calls.filter({ hasText: /Waiting|Testing…|Not tested/ })).toHaveCount(0, {
      timeout: 20_000
    })
    await expect(calls.filter({ hasText: 'UserAvatar' })).toContainText('The answer changed')
    await expect(row).toContainText('2 times')

    // The issue: where it differs, expected vs actual. (The bell's button opened it already.)
    const head = row.getByRole('button', { name: /Profile picture changed/ })
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
    await expect(row).toContainText('user.profileImageURL')
    await expect(row.locator('pre').first()).toContainText('"text"')
    await expect(row.locator('pre').nth(1)).toContainText('"profileImageURL": 70')

    // Report on GitHub opens a filled-in new issue, without the user's ID or login.
    await app.evaluate(({ shell }) => {
      const opened: string[] = []
      ;(globalThis as { opened?: string[] }).opened = opened
      shell.openExternal = async (url: string) => {
        opened.push(url)
      }
    })
    await ui.getByRole('button', { name: 'Report on GitHub' }).click()
    const openedUrls = (): Promise<string[]> =>
      app.evaluate(() => (globalThis as { opened?: string[] }).opened ?? [])
    await expect.poll(openedUrls).toHaveLength(1)
    const [opened = ''] = await openedUrls()
    const report = new URL(opened)
    expect(`${report.origin}${report.pathname}`).toBe(
      'https://github.com/kyleshrader/stream-drop-collector/issues/new'
    )
    expect(report.searchParams.get('body')).toContain('user.profileImageURL')
    expect(opened).not.toMatch(/4242|e2euser/)

    // Pause collecting on Twitch, then resume.
    const paused = (): boolean =>
      (
        JSON.parse(readFileSync(join(userDataDir, 'settings.json'), 'utf8')) as {
          settings: { queue: { paused: boolean } }
        }
      ).settings.queue.paused
    await ui.getByRole('button', { name: 'Pause Twitch' }).click()
    await expect.poll(paused).toBe(true)
    await ui.getByRole('button', { name: 'Resume Twitch' }).click()
    await expect.poll(paused).toBe(false)

    // Dismissed: gone from the page, the bell and the Settings row.
    await ui.getByRole('button', { name: 'Dismiss', exact: true }).click()
    await expect(ui.getByText('No problems', { exact: true })).toBeVisible()
    await ui.getByRole('button', { name: /^Notifications, / }).click()
    await expect(notices).toBeVisible()
    await expect(notices).not.toContainText('Twitch changed something')
    await page.keyboard.press('Escape')
    await openFromMenu(page, 'Settings')
    const diagnostics = ui.getByRole('region', { name: 'Diagnostics' })
    await expect(diagnostics).toContainText('No problems')
    await expect(diagnostics).not.toContainText(/\d problems?/)
    await diagnostics.getByRole('link', { name: 'Open, Twitch checks' }).click()
    await expect(ui.getByRole('heading', { name: 'Twitch checks', level: 2 })).toBeVisible()

    // A simulated change goes through the same log and page. (Its button is in development
    // builds only, so this asks main as the button does.)
    await page.evaluate(() =>
      (window as unknown as { api: { invoke: (c: string) => Promise<unknown> } }).api.invoke(
        'apiIssues:demo'
      )
    )
    await expect(row).toHaveCount(1)
    await expect.poll(() => readFileSync(logFile, 'utf8')).toMatch(/"demo":true/)
  } finally {
    await app.close()
  }
})

test('an outage shows in the 30-day health, not as an API change', async () => {
  const userDataDir = priorityOnlyDir()
  // A 25-minute outage two days ago, as the app would have saved it.
  const start = new Date(Date.now() - 2 * 24 * 60 * 60_000)
  start.setHours(12, 0, 0, 0)
  const two = (n: number): string => String(n).padStart(2, '0')
  const day = `${start.getFullYear()}-${two(start.getMonth() + 1)}-${two(start.getDate())}`
  await writeFile(
    join(userDataDir, 'api-health.json'),
    JSON.stringify({
      version: 1,
      days: { [day]: { ok: 900, failed: 12 } },
      outages: [
        {
          startAt: start.toISOString(),
          lastAt: new Date(start.getTime() + 25 * 60_000).toISOString(),
          endpoints: ['ViewerDropsDashboard']
        }
      ]
    })
  )
  const { app, window: page } = await launchApp(userDataDir, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  const ui = page.getByTestId('next-ui')
  try {
    await signIn(page)
    await expect(lane(page)).toContainText('Nothing to collect on Twitch', { timeout: 15_000 })
    await page.evaluate(() => (location.hash = '#/twitch-api'))
    const strip = ui.getByRole('img', { name: /^Twitch didn’t answer on / })
    const days = strip.locator('span[title]')
    await expect(days).toHaveCount(30)
    await expect(days.nth(27)).toHaveAttribute('title', /didn’t answer$/)
    await expect(days.last()).toHaveAttribute('title', /all answered$/)

    // Twitch fails a request twice: it counts against today, and isn't reported as a change.
    twitch.failing.add('SearchGames')
    await ui.getByRole('button', { name: 'Test Search games' }).click()
    await expect(ui.getByTestId('api-call').filter({ hasText: 'SearchGames' })).toContainText(
      'Failed',
      { timeout: 15_000 }
    )
    // Today's bar is in the strip whatever its name now says.
    await expect(ui.getByRole('img').locator('span[title]').last()).toHaveAttribute(
      'title',
      /, 2 of \d+ failed$/,
      { timeout: 20_000 }
    )
    await expect(ui.getByText('No problems', { exact: true })).toBeVisible()
    await expect(ui.getByTestId('api-issue')).toHaveCount(0)
  } finally {
    await app.close()
  }
})
