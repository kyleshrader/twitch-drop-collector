// A paused platform, through the real Twitch runtime with a fake Twitch: it reads, and nothing else.
import inventoryFixture from '@tdc/api/fixtures/twitch/inventory.json'
import campaignDetailsFixture from '@tdc/api/fixtures/twitch/campaign-details.json'
import campaignsFixture from '@tdc/api/fixtures/twitch/campaigns.json'
import { TWITCH_ENDPOINTS, type HttpRequest, type HttpResponse, type WebSocketLike } from '@tdc/api'
import { createSettingsService } from '@tdc/config'
import type { AuthService, Connectivity } from '@tdc/core'
import type { Logger } from '@tdc/kernel'
import { openStorage } from '@tdc/storage'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMiningRuntime, type MiningRuntime } from './runtime'

const NOW = new Date('2026-10-30T12:00:00Z')

const logger: Logger = {
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  child: () => logger
}

/** The fixture inventory with one drop finished and waiting to be claimed. */
function claimableInventory(): unknown {
  const data = structuredClone(inventoryFixture[0]!.data)
  const crimson = data.currentUser.inventory.dropCampaignsInProgress.find(
    (c) => c.game.name === 'Crimson Desert'
  )!
  const drop = crimson.timeBasedDrops[0]!
  drop.self.isClaimed = false
  drop.self.currentMinutesWatched = drop.requiredMinutesWatched
  drop.self.dropInstanceID = `10000001#${crimson.id}#${drop.id}`
  return data
}

function answer(body: { operationName: string; variables?: { dropID?: string } }): unknown {
  switch (body.operationName) {
    case 'Inventory':
      return { data: claimableInventory() }
    case 'ViewerDropsDashboard':
      return { data: campaignsFixture[0]!.data }
    case 'DropCampaignDetails':
      return { data: campaignDetailsFixture[0]!.data }
    default:
      return { errors: [{ message: 'not in this test' }] }
  }
}

let runtime: MiningRuntime | undefined
afterEach(async () => {
  await runtime?.stop()
  runtime = undefined
  vi.useRealTimers()
})

async function setup(paused: boolean) {
  // The fixtures’ day, with time still passing (the request limit counts it).
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true, now: NOW })
  /** Every request sent: GraphQL operations by name, anything else by address. */
  const sent: string[] = []
  const http = {
    request: async (request: HttpRequest): Promise<HttpResponse> => {
      // As the real client: an aborted request is never sent.
      request.signal?.throwIfAborted()
      const bodies = [request.json].flat() as { operationName?: string }[]
      if (request.url !== TWITCH_ENDPOINTS.gql) {
        sent.push(request.url)
        return { status: 404, text: '', headers: new Headers() } as unknown as HttpResponse
      }
      sent.push(...bodies.map((b) => b.operationName!))
      const answers = bodies.map((b) => answer(b as { operationName: string }))
      return {
        status: 200,
        text: JSON.stringify(Array.isArray(request.json) ? answers : answers[0]),
        headers: new Headers()
      } as unknown as HttpResponse
    }
  }
  const settings = await createSettingsService({
    store: { read: async () => undefined, write: async () => {} },
    logger
  })
  if (paused) await settings.update({ queue: { paused: true } })
  // A live connection that never opens; being asked for one is what the test watches.
  const connect = vi.fn(() => ({ send: () => {}, close: () => {} }) as unknown as WebSocketLike)
  const auth = {
    state: () => ({ status: 'signedIn', user: { id: '10000001', login: 'test_user' } }),
    onChange: () => () => {},
    start: async () => {},
    accessToken: async () => 'token',
    gqlAuth: { headers: async () => ({}) }
  } as unknown as AuthService
  const connectivity = {
    state: () => 'online',
    onChange: () => () => {}
  } as unknown as Connectivity
  const storage = openStorage({ file: ':memory:', clock: { now: () => new Date() }, logger })
  runtime = createMiningRuntime({
    http,
    auth,
    settings,
    storage,
    endpoints: TWITCH_ENDPOINTS,
    connect,
    connectivity,
    onClaim: vi.fn(),
    logger
  })
  return { runtime, settings, sent, connect }
}

/** Requests that only read the campaigns (and the account’s picture). */
const READS = new Set(['Inventory', 'ViewerDropsDashboard', 'DropCampaignDetails', 'UserAvatar'])
const loaded = (runtime: MiningRuntime) =>
  vi.waitFor(() => expect(runtime.view().lastSyncAt).toBeDefined(), { timeout: 5000 })

describe('a paused Twitch', () => {
  it('has its campaigns and queue after a start, and only reads', async () => {
    const { runtime, sent, connect } = await setup(true)
    await loaded(runtime)
    runtime.reload()
    runtime.selectChannel('123')
    await vi.waitFor(() => expect(sent.filter((s) => s === 'Inventory')).toHaveLength(2), {
      timeout: 5000
    })
    const view = runtime.view()
    // The drops the fixtures say were claimed this month, recorded from the read.
    expect(view).toMatchObject({ status: 'paused', userPaused: true })
    expect(view.dropsThisMonth).toBeGreaterThan(0)
    expect(view.campaigns.length).toBeGreaterThan(0)
    expect(view.queue?.order.length).toBeGreaterThan(0)
    expect(sent.filter((s) => !READS.has(s))).toEqual([])
    expect(connect).not.toHaveBeenCalled()
  })

  it('stops asking for more than the campaigns when paused while running', async () => {
    const { runtime, settings, sent } = await setup(false)
    await vi.waitFor(() => expect(sent).toContain('DropsPage_ClaimDropRewards'), { timeout: 5000 })
    await settings.update({ queue: { paused: true } })
    const after = sent.length
    runtime.reload()
    await vi.waitFor(() => expect(sent.slice(after)).toContain('Inventory'), { timeout: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(sent.slice(after).filter((s) => !READS.has(s))).toEqual([])
  })

  it('claims when not paused (so the test above means something)', async () => {
    const { sent } = await setup(false)
    await vi.waitFor(() => expect(sent).toContain('DropsPage_ClaimDropRewards'), { timeout: 5000 })
  })
})
