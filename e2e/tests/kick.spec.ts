// Twitch and Kick side by side: Kick's public campaigns before signing in, then signing in,
// watching and claiming against a mock Kick, with the priority groups shared by both.
import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  launchApp,
  logOf,
  newUserDataDir,
  priorityOnlyDir,
  openGame,
  pageLink,
  player,
  setPlace,
  signIn,
  twitchEndpoints
} from './app'
import { KICK_TOKEN, startMockKick, type MockKick } from './mock-kick'
import { MINING_GAME, startMockTwitch } from './mock-twitch'

let kick: MockKick
test.beforeEach(async () => {
  kick = await startMockKick()
})
test.afterEach(async () => {
  await kick.close()
})

const env = (): Record<string, string> => ({
  TDC_KICK_ORIGIN: kick.url,
  TDC_E2E_KICK_CHECK_MS: '500'
})

test('shows Kick’s public campaigns signed out, and nothing else is asked of Kick', async () => {
  const { app, window: page } = await launchApp(newUserDataDir(), env())
  const ui = page.getByTestId('next-ui')
  try {
    await expect(
      ui.getByRole('heading', { name: 'Sign in to start collecting drops' })
    ).toBeVisible()
    await expect(player(page, 'Twitch')).toContainText('Not signed in')
    await expect(player(page, 'Kick')).toContainText('Not signed in')

    // The Library has the current campaign's game, not the one Kick still lists after it ended.
    await openGame(page, 'Rust')
    await expect(ui.getByRole('region', { name: 'Kick', exact: true }).first()).toContainText(
      'Rustmas on Kick'
    )
    await expect(ui.getByRole('button', { name: 'View on Kick' })).toBeVisible()
    await ui.getByRole('link', { name: 'Library' }).last().click()
    await expect(ui.getByRole('main')).not.toContainText('Some Ended Game')
    expect(new Set(kick.requests)).toEqual(new Set(['/api/v1/drops/campaigns']))
  } finally {
    await app.close()
  }
})

test('signs in to Kick, watches and claims, without Twitch', async () => {
  const userDataDir = priorityOnlyDir()
  const { app, window: page } = await launchApp(userDataDir, env())
  const ui = page.getByTestId('next-ui')
  const current = player(page, 'Kick')
  try {
    await signIn(page, 'Kick')
    await expect(current).toContainText('No campaigns to mine right now', { timeout: 15_000 })
    await setPlace(page, 'Rust', 'Priority')

    await expect(current).toContainText('Cookie Knife', { timeout: 15_000 })
    await expect(current.getByRole('link', { name: 'RustyKick' })).toHaveAttribute(
      'href',
      'https://kick.com/rustykick'
    )
    await expect
      .poll(() => kick.watched)
      .toContainEqual(expect.objectContaining({ channel_id: 501, livestream_id: 9001 }))

    // Kick reports the first drop finished: it's claimed once, and the next one goes on.
    kick.minutes = 65
    await expect(ui.getByRole('region', { name: 'Completed' })).toContainText('Cookie Knife')
    await expect(current).toContainText('Gift Bed')
    expect(kick.claims).toEqual([{ campaign_id: 'KRUST', reward_id: 'KNIFE' }])
    await expect.poll(logOf(userDataDir)).toContain('Kick drop claimed: Rust')
    await pageLink(page, 'History').click()
    await expect(ui.getByTestId('history-entry').first()).toBeVisible()
    await expect(ui.getByRole('main')).toContainText('Claimed Cookie Knife')

    // The token is nowhere in plain text.
    expect(logOf(userDataDir)()).not.toContain(KICK_TOKEN)
    const session = join(userDataDir, 'kick-session.bin')
    if (existsSync(session)) expect(readFileSync(session, 'latin1')).not.toContain(KICK_TOKEN)

    await ui.getByRole('button', { name: 'Accounts' }).click()
    await ui.getByRole('button', { name: 'Sign out of Kick' }).click()
    await expect(current.getByRole('button', { name: 'Sign in with Kick' })).toBeVisible()
    expect(existsSync(session)).toBe(false)
  } finally {
    await app.close()
  }
})

test('collects on both at once, from the same priority groups', async () => {
  const twitch = await startMockTwitch()
  const userDataDir = priorityOnlyDir()
  const { app, window: page } = await launchApp(userDataDir, {
    ...env(),
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  const ui = page.getByTestId('next-ui')
  const settings = (): Record<string, { priority: string[] }> =>
    JSON.parse(readFileSync(join(userDataDir, 'settings.json'), 'utf8')).settings
  try {
    await signIn(page, 'Twitch')
    await expect(player(page, 'Twitch')).toContainText('No campaigns to mine right now', {
      timeout: 15_000
    })
    await signIn(page, 'Kick')
    await expect(player(page, 'Kick')).toContainText('No campaigns to mine right now', {
      timeout: 15_000
    })
    await setPlace(page, MINING_GAME.displayName, 'Priority')
    await setPlace(page, 'Rust', 'Priority')
    await expect(player(page, 'Twitch')).toContainText(`${MINING_GAME.displayName}, watching`, {
      timeout: 15_000
    })
    await expect(player(page, 'Kick')).toContainText('Rust, watching RustyKick', {
      timeout: 15_000
    })
    await expect.poll(() => settings()['mining']?.priority).toEqual(['Black Desert', 'Rust'])
    expect(settings()['kickMining']?.priority).toEqual(['Black Desert', 'Rust'])

    // Pausing one leaves the other going.
    await player(page, 'Kick').getByRole('button', { name: 'Pause Kick' }).click()
    await expect(player(page, 'Kick')).toContainText('Paused')
    await expect(player(page, 'Twitch')).toContainText('watching')
    await player(page, 'Kick').getByRole('button', { name: 'Resume Kick' }).click()
    await expect(player(page, 'Kick')).toContainText('watching', { timeout: 15_000 })

    // Collected only on Twitch: Kick stops, and its list no longer has the game.
    await openGame(page, 'Rust')
    await ui
      .getByRole('group', { name: 'Collect on' })
      .getByRole('button', { name: 'Twitch' })
      .click()
    await expect(player(page, 'Kick')).toContainText('No campaigns to mine right now', {
      timeout: 15_000
    })
    await expect.poll(() => settings()['kickMining']?.priority).toEqual(['Black Desert'])
    expect(settings()['mining']?.priority).toEqual(['Black Desert', 'Rust'])
  } finally {
    await app.close()
    await twitch.close()
  }
})
