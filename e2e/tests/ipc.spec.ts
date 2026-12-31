import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, openFromMenu, signIn, twitchEndpoints } from './app'
import { startMockTwitch, type MockTwitch } from './mock-twitch'

let app: ElectronApplication
let page: Page
let twitch: MockTwitch

test.beforeAll(async () => {
  twitch = await startMockTwitch()
  ;({ app, window: page } = await launchApp(undefined, {
    TDC_TWITCH_ENDPOINTS: JSON.stringify(twitchEndpoints(twitch.url))
  }))
})

test.afterAll(async () => {
  await app.close()
  await twitch.close()
})

/** Calls window.api.invoke from the renderer, exactly as page code would. */
function rawInvoke(channel: string, input?: unknown): Promise<unknown> {
  return page.evaluate(
    ([c, i]) =>
      (
        window as unknown as { api: { invoke: (c: string, i: unknown) => Promise<unknown> } }
      ).api.invoke(c, i),
    [channel, input] as const
  )
}

test('the renderer shows data from a real IPC round trip', async () => {
  const version = await app.evaluate(({ app }) => app.getVersion())
  // Settings shows the version main reports.
  await signIn(page)
  await openFromMenu(page, 'Settings')
  await expect(page.getByRole('region', { name: 'Updates' })).toContainText(`Version ${version}`)
})

test('main rejects an invalid payload sent from the renderer', async () => {
  const result = await rawInvoke('shell:openExternal', { url: 'file:///etc/passwd' })
  expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } })
})

test('the preload refuses channels outside the contract', async () => {
  expect(await rawInvoke('shell:runCommand', 'calc.exe')).toMatchObject({
    ok: false,
    error: { code: 'UNKNOWN_CHANNEL' }
  })
})

test('a valid request reaches the handler', async () => {
  await app.evaluate(({ shell }) => {
    const opened: string[] = []
    ;(globalThis as { __opened?: string[] }).__opened = opened
    shell.openExternal = async (url: string): Promise<void> => {
      opened.push(url)
    }
  })
  await rawInvoke('shell:openExternal', { url: 'https://www.twitch.tv/drops/inventory' })
  await expect
    .poll(() => app.evaluate(() => (globalThis as { __opened?: string[] }).__opened))
    .toEqual(['https://www.twitch.tv/drops/inventory'])
})
