import type { Logger } from '@tdc/kernel'
import { describe, expect, it, vi } from 'vitest'
import { createApiHealth, dayKey, HEALTH_DAYS, type ApiHealth } from './api-health'

const logger: Logger = {
  error: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  debug: vi.fn(),
  child: () => logger
}
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

function setup(saved?: unknown): {
  health: ApiHealth
  writes: unknown[]
  wait: (ms: number) => void
  now: () => Date
  fail: (endpoint?: string, repeated?: boolean) => void
} {
  // Local noon, so the days don't depend on the machine's time zone.
  let at = new Date(2026, 11, 16, 12).getTime()
  const now = (): Date => new Date(at)
  const writes: unknown[] = []
  const health = createApiHealth({
    store: { read: async () => saved, write: async (data) => void writes.push(data) },
    clock: { now },
    logger
  })
  return {
    health,
    writes,
    wait: (ms) => (at += ms),
    now,
    fail: (endpoint = 'Inventory', repeated = true) =>
      health.failed({ endpoint, reason: '502: Bad Gateway', repeated })
  }
}

describe('API health', () => {
  it('counts requests per day over the last 30 days', () => {
    const { health, wait, now, fail } = setup()
    health.answered('Inventory')
    wait(DAY)
    health.answered('Inventory')
    fail('Inventory', false)

    const { days, outages } = health.view()
    expect(days).toHaveLength(HEALTH_DAYS)
    expect(days.at(-2)).toMatchObject({ ok: 1, failed: 0, outage: false })
    expect(days.at(-1)).toEqual({ date: dayKey(now()), ok: 1, failed: 1, outage: false })
    expect(outages).toEqual([])
  })

  it('makes failures minutes apart one outage, even while other requests work', () => {
    const { health, wait, now, fail } = setup()
    const startAt = now().toISOString()
    for (const endpoint of ['ViewerDropsDashboard', 'DropCampaignDetails', 'DropCampaignDetails']) {
      fail(endpoint)
      health.answered('Inventory')
      wait(5 * MINUTE)
    }
    const during = health.view()
    expect(during.outages).toEqual([
      {
        startAt,
        endAt: new Date(now().getTime() - 5 * MINUTE).toISOString(),
        ongoing: true,
        endpoints: ['ViewerDropsDashboard', 'DropCampaignDetails']
      }
    ])
    expect(during.days.at(-1)?.outage).toBe(true)

    health.answered('ViewerDropsDashboard')
    expect(health.view().outages[0]?.ongoing).toBe(true)
    health.answered('DropCampaignDetails')
    expect(health.view().outages[0]?.ongoing).toBe(false)
  })

  it('doesn’t call one failure, or failures hours apart, an outage', () => {
    const { health, wait, fail } = setup()
    fail()
    wait(60 * MINUTE)
    fail()
    wait(60 * MINUTE)
    // Failing once and then working on the retry never counts towards one.
    fail('Inventory', false)
    wait(5 * MINUTE)
    fail('Inventory', false)
    expect(health.view().outages).toEqual([])
    expect(health.view().days.at(-1)?.failed).toBe(4)
  })

  it('stops calling an outage ongoing once nothing has failed for a while', () => {
    const { health, wait, fail } = setup()
    fail()
    wait(5 * MINUTE)
    fail()
    expect(health.view().outages[0]?.ongoing).toBe(true)
    wait(16 * MINUTE)
    expect(health.view().outages[0]?.ongoing).toBe(false)
  })

  it('is saved, read back, added to, and forgets what’s older than 30 days', async () => {
    const first = setup()
    first.health.answered('Inventory')
    first.fail()
    first.wait(5 * MINUTE)
    first.fail()
    await first.health.flush()
    expect(first.writes).toHaveLength(1)

    const second = setup(first.writes[0])
    second.health.answered('Inventory')
    await second.health.load()
    expect(second.health.view().days.at(-1)).toMatchObject({ ok: 2, failed: 2, outage: true })
    expect(second.health.view().outages).toMatchObject([{ ongoing: false }])

    second.wait(31 * DAY)
    second.health.answered('Inventory')
    expect(second.health.view().outages).toEqual([])
    await second.health.flush()
    expect(second.writes[0]).toEqual({
      version: 1,
      days: { [dayKey(second.now())]: { ok: 1, failed: 0 } },
      outages: []
    })
  })

  it('starts over when the saved record is unreadable', async () => {
    const { health } = setup({ version: 1, days: 'nope' })
    await health.load()
    expect(health.view().days.every((d) => d.ok === 0 && d.failed === 0)).toBe(true)
  })
})
