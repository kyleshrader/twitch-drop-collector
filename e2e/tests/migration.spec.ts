// The app before 1.0.0 had another name and data folder: the first start brings that data over.
import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchApp } from './app'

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
  const start = async (group: string, check: (page: Page) => Promise<void>): Promise<void> => {
    const { app, window: page } = await launchApp(current)
    try {
      await check(page)
      await page.evaluate(() => (location.hash = '#/priority'))
      await expect(page.getByRole('main')).toContainText(group)
    } finally {
      await app.close()
    }
  }
  // Coming from an older version, so its notes open.
  await start('My favorites', async (page) => {
    const notes = page.getByRole('dialog', { name: 'What’s new in 1.0.0' })
    await expect(notes).toContainText('Twitch Drop Collector has a new name.')
    await notes.getByRole('button', { name: 'Earlier versions' }).click()
    await expect(notes).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Update notes' })).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(5)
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
    await expect(page.getByRole('contentinfo')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
