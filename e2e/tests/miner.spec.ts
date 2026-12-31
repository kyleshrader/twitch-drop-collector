// After sign-in the miner starts by itself, loads campaigns from (mock) Twitch and claims what's
// finished. With a game on Priority it watches that game's channels, follows progress and claims
// over PubSub, switches channels when a stream ends, and follows the user's channel pick.
import { expect, test, type ElectronApplication } from '@playwright/test'
import {
  launchApp,
  hearClaims,
  logOf,
  newUserDataDir,
  priorityOnlyDir,
  openGame,
  lane,
  pageLink,
  signOut,
  setPlace,
  signIn,
  twitchEndpoints
} from './app'
import {
  MINING_CHANNELS,
  MINING_DROPS,
  MINING_GAME,
  startMockTwitch,
  type MockTwitch
} from './mock-twitch'

let twitch: MockTwitch
test.beforeEach(async () => {
  twitch = await startMockTwitch()
})
test.afterEach(async () => {
  await twitch.close()
})

const IDLE = 'Nothing to collect on Twitch'

/** F5, sent as the OS would (Playwright's own key presses skip the window's input handler). */
const refresh = (app: ElectronApplication): Promise<void> =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F5' })
  )

test('the miner loads campaigns, claims finished drops and shows it all live', async () => {
  const {
    app,
    window: page,
    userDataDir
  } = await launchApp(priorityOnlyDir(), {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  const ui = page.getByTestId('next-ui')
  try {
    await hearClaims(app)
    await signIn(page)
    // Nothing is on the priority list, so the miner loads, claims, then idles.
    await expect(lane(page)).toContainText(IDLE, {
      timeout: 15_000
    })
    expect(twitch.gqlCalls).toEqual(
      expect.arrayContaining(['Inventory', 'ViewerDropsDashboard', 'DropCampaignDetails'])
    )
    // The three finished Crimson Desert drops in the fixture inventory were claimed.
    await expect.poll(() => twitch.claims.length).toBe(3)
    expect(twitch.claims.every((id) => id.startsWith('10000001#'))).toBe(true)
    // The claims are announced, together (logged instead of shown in test runs).
    await expect.poll(logOf(userDataDir), { timeout: 15_000 }).toContain("title: 'Claimed 3 drops'")
    expect(logOf(userDataDir)()).toContain("body: 'Crimson Desert on Twitch'")
    await pageLink(page, 'Drops').click()
    await expect(ui.getByRole('region', { name: 'Completed' })).toContainText('Crimson Desert')

    // A game whose rewards need a linked account says so, with the link.
    await openGame(page, 'Dark and Darker')
    await expect(ui.getByRole('button', { name: 'Link account' }).first()).toBeVisible()

    // Refreshing fetches the inventory again. (The mock still reports those drops unclaimed, so
    // they're claimed again; that's why this comes last.)
    const inventoryCalls = (): number => twitch.gqlCalls.filter((c) => c === 'Inventory').length
    const before = inventoryCalls()
    await refresh(app)
    await expect.poll(inventoryCalls).toBeGreaterThan(before)
  } finally {
    await app.close()
  }
})

test('a new user collects after signing in, with nothing to set up', async () => {
  const { app, window: page } = await launchApp(newUserDataDir(), {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  try {
    await signIn(page)
    const current = lane(page)
    await expect(current.getByRole('heading', { name: MINING_GAME.displayName })).toBeVisible({
      timeout: 15_000
    })
    await expect(current).toContainText('Watching')
    // Excluded is never collected. The other linked game has nobody live here.
    await setPlace(page, MINING_GAME.displayName, 'Excluded')
    await expect(current).toContainText('Nothing to watch on Twitch', { timeout: 15_000 })
  } finally {
    await app.close()
  }
})

test('the miner watches a priority game, follows progress, claims and switches channels', async () => {
  const {
    app,
    window: page,
    userDataDir
  } = await launchApp(priorityOnlyDir(), {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  })
  const [first, second, third] = MINING_CHANNELS
  const name = (c: (typeof MINING_CHANNELS)[number]): string => c.broadcaster.displayName
  const current = lane(page)
  const channel = (c: (typeof MINING_CHANNELS)[number]): ReturnType<typeof current.getByRole> =>
    current.getByRole('link', { name: name(c), exact: true })
  try {
    // With nothing on the priority list the miner loads campaigns, then idles.
    await signIn(page)
    await expect(current).toContainText(IDLE, { timeout: 15_000 })

    // On Priority, the most-watched live channel for the game is watched the way Twitch counts it.
    await setPlace(page, MINING_GAME.displayName, 'Priority')
    await expect(channel(first!)).toBeVisible({ timeout: 15_000 })
    await expect.poll(() => twitch.watched).toContain(first!.broadcaster.login)

    // Progress arrives over PubSub.
    const userDrops = 'user-drop-events.4242'
    await expect.poll(() => twitch.topics.has(userDrops)).toBe(true)
    twitch.publish(userDrops, {
      type: 'drop-progress',
      data: { drop_id: MINING_DROPS[0].id, current_progress_min: 59, required_progress_min: 60 }
    })
    const firstDrop = current.getByRole('progressbar', { name: MINING_DROPS[0].name })
    await expect(firstDrop).toHaveAttribute('aria-valuenow', '98') // 59 of 60, in percent

    // So does the claim; then the miner moves on to the next drop.
    twitch.publish(userDrops, {
      type: 'drop-claim',
      data: { drop_id: MINING_DROPS[0].id, drop_instance_id: 'e2e-claim-1' }
    })
    await expect.poll(() => twitch.claims).toContain('e2e-claim-1')
    await expect.poll(logOf(userDataDir)).toMatch(/Claimed a drop \{\s*game: 'Black Desert'/)
    await expect(current.getByRole('progressbar', { name: MINING_DROPS[1].name })).toBeVisible({
      timeout: 15_000
    })

    // The stream ends: the miner switches to the next channel.
    const streamState = `video-playback-by-id.${first!.broadcaster.id}`
    await expect.poll(() => twitch.topics.has(streamState)).toBe(true)
    twitch.offline.add(first!.broadcaster.login)
    twitch.publish(streamState, { type: 'stream-down' })
    await expect(channel(second!)).toBeVisible()
    await expect.poll(() => twitch.watched).toContain(second!.broadcaster.login)

    // The channel menu offers the channels streaming the game. The one that went offline is listed
    // apart with the reason, and can't be picked.
    await current.getByRole('button', { name: 'Change Twitch channel' }).click()
    const menu = page.getByRole('dialog', { name: 'Change Twitch channel' })
    await expect(menu.getByRole('button', { name: new RegExp(name(second!)) })).toBeVisible()
    const gone = menu.getByRole('button', { name: new RegExp(name(first!)) })
    await expect(gone).toContainText('Offline')
    await expect(gone).toHaveAttribute('aria-disabled', 'true')
    // The user picks a channel; letting the miner choose again keeps a channel that's as good.
    await menu.getByRole('button', { name: new RegExp(name(third!)) }).click()
    await expect(channel(third!)).toBeVisible()
    await current.getByRole('button', { name: 'Change Twitch channel' }).click()
    const auto = menu.getByRole('button', { name: 'Let the app choose' })
    await expect(auto).toHaveAttribute('aria-pressed', 'false')
    await auto.click()
    await expect(channel(third!)).toBeVisible()
    await current.getByRole('button', { name: 'Change Twitch channel' }).click()
    await expect(auto).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')

    // Taking the game off Priority stops watching it.
    await setPlace(page, MINING_GAME.displayName, 'Not set')
    await expect.poll(() => twitch.topics.size).toBe(2)
    await expect(current).toContainText(IDLE)

    // Signing out stops the miner.
    await signOut(page)
    await expect(page.getByRole('button', { name: 'Sign in with Twitch' })).toBeVisible()
    await expect.poll(() => twitch.topics.size).toBe(0)
  } finally {
    await app.close()
  }
})
