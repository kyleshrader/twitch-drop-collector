// What's new opens once after an update, never on a new install, and stays readable in Settings.
import { expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchApp, newUserDataDir, openFromMenu, signIn, twitchEndpoints } from './app'
import { startMockTwitch } from './mock-twitch'

interface Saved {
  settings: { internal: { notesSeen: string } }
}

test('update notes open once after an update, not on a new install', async () => {
  const twitch = await startMockTwitch()
  const env = { TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url)) }
  const dir = newUserDataDir()
  const file = join(dir, 'settings.json')
  const saved = (): Saved => JSON.parse(readFileSync(file, 'utf8')) as Saved
  const menu = 'Accounts and app menu'

  const fresh = await launchApp(dir, env)
  await signIn(fresh.window)
  await expect(fresh.window.getByRole('button', { name: menu })).toBeVisible()
  await expect(fresh.window.getByRole('dialog')).toHaveCount(0)
  await openFromMenu(fresh.window, 'Settings')
  await fresh.window.getByRole('link', { name: 'Open, What’s new' }).click()
  await expect(fresh.window.getByTestId('notes-page')).toContainText('Priority groups')
  await fresh.app.close()

  const now = saved()
  const current = now.settings.internal.notesSeen
  expect(current).not.toBe('')
  now.settings.internal.notesSeen = '0.1.0-beta.3'
  writeFileSync(file, JSON.stringify(now))

  // Every version since the last one seen, newest first; Escape closes it for good.
  const updated = await launchApp(dir, env)
  const notes = updated.window.getByRole('dialog', { name: 'What’s new in v1.0' })
  await expect(notes.getByRole('heading', { level: 2 })).toHaveText('What’s new in v1.0')
  await expect(notes).toContainText('Also new since 0.1.0-beta.3')
  await expect(notes.getByRole('heading', { level: 3 }).filter({ hasText: /0\.1\.0/ })).toHaveText([
    /^0\.1\.0-beta\.4/
  ])
  await updated.window.keyboard.press('Escape')
  await expect(notes).toBeHidden()
  await expect.poll(() => saved().settings.internal.notesSeen).toBe(current)
  await updated.app.close()

  const again = await launchApp(dir, env)
  await expect(again.window.getByRole('button', { name: menu })).toBeVisible()
  await expect(again.window.getByRole('region', { name: 'Current' })).toBeVisible()
  await expect(again.window.getByRole('dialog')).toHaveCount(0)
  await again.app.close()
  await twitch.close()
})
