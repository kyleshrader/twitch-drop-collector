// What's new opens once after an update, never on a new install, and stays readable in Settings.
import { expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchApp, newUserDataDir } from './app'

interface Saved {
  settings: { internal: { notesSeen: string } }
}

test('update notes open once after an update, not on a new install', async () => {
  const dir = newUserDataDir()
  const file = join(dir, 'settings.json')
  const saved = (): Saved => JSON.parse(readFileSync(file, 'utf8')) as Saved

  const fresh = await launchApp(dir)
  await expect(fresh.window.getByRole('contentinfo')).toBeVisible()
  await expect(fresh.window.getByRole('dialog')).toHaveCount(0)
  await fresh.window.evaluate(() => (location.hash = '#/settings'))
  await fresh.window
    .getByRole('region', { name: 'Updates' })
    .getByRole('link', { name: 'View' })
    .click()
  await expect(fresh.window.getByRole('article').first()).toContainText('Priority groups')
  await fresh.app.close()

  const now = saved()
  const current = now.settings.internal.notesSeen
  expect(current).not.toBe('')
  now.settings.internal.notesSeen = '0.1.0-beta.3'
  writeFileSync(file, JSON.stringify(now))

  // Every version since the last one seen, newest first; Escape closes it for good.
  const updated = await launchApp(dir)
  const notes = updated.window.getByRole('dialog', { name: 'What’s new in 1.0.0' })
  await expect(notes.getByRole('heading', { level: 2 })).toHaveText([
    'What’s new in 1.0.0',
    '0.1.0-beta.4'
  ])
  await updated.window.keyboard.press('Escape')
  await expect(notes).toBeHidden()
  await expect.poll(() => saved().settings.internal.notesSeen).toBe(current)
  await updated.app.close()

  const again = await launchApp(dir)
  await expect(again.window.getByRole('contentinfo')).toBeVisible()
  await expect(again.window.getByRole('dialog')).toHaveCount(0)
  await again.app.close()
})
