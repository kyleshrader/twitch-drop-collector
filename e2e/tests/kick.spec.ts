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
  lane,
  signOut,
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

test('shows Kick’s public campaigns, and asks nothing else of Kick without a Kick sign-in', async () => {
  const twitch = await startMockTwitch()
  const { app, window: page } = await launchApp(newUserDataDir(), {
    ...env(),
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  const ui = page.getByTestId('next-ui')
  const asked = (): Set<string> => new Set(kick.requests)
  try {
    // Signed out, the sign-in page is all there is, and only the public list is requested.
    await expect(ui.getByRole('heading', { name: 'Sign in', level: 1 })).toBeVisible()
    await expect(ui.getByRole('button', { name: 'Sign in with Kick' })).toBeVisible()
    await expect.poll(asked).toEqual(new Set(['/api/v1/drops/campaigns']))

    // With Twitch alone, the Library has Kick's current campaign, not the one it still lists
    // after it ended.
    await signIn(page, 'Twitch')
    await openGame(page, 'Rust')
    await expect(ui.getByRole('article', { name: 'Rustmas on Kick' })).toBeVisible()
    await pageLink(page, 'Library').click()
    await expect(ui.getByRole('main')).not.toContainText('Some Ended Game')
    expect(asked()).toEqual(new Set(['/api/v1/drops/campaigns']))
  } finally {
    await app.close()
    await twitch.close()
  }
})

test('signs in to Kick, watches and claims, without Twitch', async () => {
  const userDataDir = priorityOnlyDir()
  const { app, window: page } = await launchApp(userDataDir, env())
  const ui = page.getByTestId('next-ui')
  const current = lane(page, 'Kick')
  try {
    await signIn(page, 'Kick')
    await expect(current).toContainText('Nothing to collect on Kick', { timeout: 15_000 })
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
    await expect.poll(logOf(userDataDir)).toContain('Claimed a Kick drop')
    await pageLink(page, 'History').click()
    await expect(
      ui.getByTestId('history-entry').filter({ hasText: 'Cookie Knife' }).first()
    ).toBeVisible()

    // The token is nowhere in plain text.
    expect(logOf(userDataDir)()).not.toContain(KICK_TOKEN)
    const session = join(userDataDir, 'kick-session.bin')
    if (existsSync(session)) expect(readFileSync(session, 'latin1')).not.toContain(KICK_TOKEN)

    // The only account: signing out goes back to the sign-in page.
    await signOut(page, 'Kick')
    await expect(ui.getByRole('button', { name: 'Sign in with Kick' })).toBeVisible()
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
    await expect(lane(page, 'Twitch')).toContainText('Nothing to collect on Twitch', {
      timeout: 15_000
    })
    await signIn(page, 'Kick')
    await pageLink(page, 'Drops').click()
    await expect(lane(page, 'Kick')).toContainText('Nothing to collect on Kick', {
      timeout: 15_000
    })
    await setPlace(page, MINING_GAME.displayName, 'Priority')
    await setPlace(page, 'Rust', 'Priority')
    const twitchLane = lane(page, 'Twitch')
    const kickLane = lane(page, 'Kick')
    await expect(twitchLane.getByRole('heading', { name: MINING_GAME.displayName })).toBeVisible({
      timeout: 15_000
    })
    await expect(twitchLane).toContainText('Watching')
    await expect(kickLane.getByRole('heading', { name: 'Rust' })).toBeVisible({ timeout: 15_000 })
    await expect(kickLane.getByRole('link', { name: 'RustyKick' })).toBeVisible()
    await expect.poll(() => settings()['mining']?.priority).toEqual(['Black Desert', 'Rust'])
    expect(settings()['kickMining']?.priority).toEqual(['Black Desert', 'Rust'])

    // Pausing one leaves the other going.
    await kickLane.getByRole('button', { name: 'Pause Kick' }).click()
    await expect(kickLane).toContainText('Paused')
    await expect(twitchLane).toContainText('Watching')
    await kickLane.getByRole('button', { name: 'Resume Kick' }).click()
    await expect(kickLane).toContainText('Watching', { timeout: 15_000 })

    // Collected only on Twitch: Kick stops, and its list no longer has the game.
    await openGame(page, 'Rust')
    await ui.getByRole('switch', { name: 'Collect Rust on Kick' }).click()
    await expect.poll(() => settings()['kickMining']?.priority).toEqual(['Black Desert'])
    expect(settings()['mining']?.priority).toEqual(['Black Desert', 'Rust'])
    await pageLink(page, 'Drops').click()
    await expect(kickLane).toContainText('Nothing to collect on Kick', { timeout: 15_000 })
  } finally {
    await app.close()
    await twitch.close()
  }
})
