// The app before 1.0.0 had another name and data folder: the first start brings that data over.
import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchApp, openPriority, signIn, twitchEndpoints } from './app'
import { startMockTwitch } from './mock-twitch'

test('the first start brings the old folder’s data over, once', async () => {
  const base = mkdtempSync(join(tmpdir(), 'tdc-e2e-migration-'))
  const old = join(base, 'Twitch Drop Collector')
  const current = join(base, 'stream-drop-collector')
  mkdirSync(old)
  const groups = [{ id: 'priority', name: 'My favorites', games: ['Rust'] }]
  writeFileSync(
    join(old, 'settings.json'),
    JSON.stringify({ version: 2, settings: { general: {}, lists: { groups } } })
  )
  writeFileSync(join(old, 'api-health.json'), '{}')
  const twitch = await startMockTwitch()
  const env = { TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)) }
  const start = async (group: string, check: (page: Page) => Promise<void>): Promise<void> => {
    const { app, window: page } = await launchApp(current, env)
    try {
      await check(page)
      await openPriority(page)
      const region = page.getByRole('region', { name: group, exact: true })
      // A tile shows the game's picture: its name is in the link's label.
      await expect(region.getByRole('link', { name: /^Rust, / })).toBeVisible()
    } finally {
      await app.close()
    }
  }
  // Coming from an older version, so its notes open.
  await start('My favorites', async (page) => {
    await signIn(page)
    const notes = page.getByRole('dialog', { name: 'What’s new in v1.0' })
    await expect(notes).toContainText('Twitch Drop Collector is now Stream Drop Collector.')
    await notes.getByRole('button', { name: 'All versions' }).click()
    await expect(notes).toBeHidden()
    const all = page.getByTestId('notes-page')
    await expect(all.getByRole('heading', { name: 'What’s new', level: 1 })).toBeVisible()
    await expect(all.getByRole('navigation').getByRole('button')).toHaveCount(5)
    // Closing the app before this is on disk would show the notes again.
    await expect
      .poll(() => readFileSync(join(current, 'settings.json'), 'utf8'))
      .toContain('notesSeen')
  })
  const saved = JSON.parse(readFileSync(join(current, 'settings.json'), 'utf8')) as object
  expect(saved).toMatchObject({ settings: { internal: { dataMigration: 1 } } })

  // Later changes to the old folder don't come over again.
  writeFileSync(join(old, 'settings.json'), JSON.stringify({ version: 2, settings: {} }))
  await start('My favorites', async (page) => {
    // The sign-in came over too: the new folder's session restores by itself.
    await expect(
      page.getByRole('button', { name: 'Accounts and app menu', exact: true })
    ).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
  await twitch.close()
})
