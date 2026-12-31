import campaignDetailsFixture from '@tdc/api/fixtures/twitch/campaign-details.json'
import campaignsFixture from '@tdc/api/fixtures/twitch/campaigns.json'
import inventoryFixture from '@tdc/api/fixtures/twitch/inventory.json'
import { describe, expect, it, vi } from 'vitest'
import type { Campaign } from '../domain/types'
import { fakeGql, testLogger, type FakeGql } from '../test-support/fake-gql'
import { createInventoryService } from './inventory-service'

const NOW = new Date('2026-10-30T12:00:00Z')
const clone = <T>(value: T): T => structuredClone(value)

/** A fake Twitch answering with the live fixtures; details by campaign ID. */
function twitch(): FakeGql {
  const details = new Map(
    campaignDetailsFixture.map((item) => [item.data.user.dropCampaign.id, item.data])
  )
  return fakeGql({
    Inventory: () => clone(inventoryFixture[0]!.data),
    ViewerDropsDashboard: () => clone(campaignsFixture[0]!.data),
    DropCampaignDetails: (input) =>
      details.get((input as { campaignId: string }).campaignId) ?? {
        user: { id: '10000001', dropCampaign: null }
      }
  })
}

function setup(client = twitch(), now = NOW) {
  const claims = { record: vi.fn(() => true) }
  const service = createInventoryService({
    gql: client,
    userId: () => '10000001',
    claims,
    clock: { now: () => now },
    logger: testLogger()
  })
  return { service, claims, client }
}

/** Inventory where Crimson Desert's first drop is finished and claimable. */
function claimableInventory(): unknown {
  const data = clone(inventoryFixture[0]!.data)
  const crimson = data.currentUser.inventory.dropCampaignsInProgress.find(
    (c) => c.game.name === 'Crimson Desert'
  )!
  const drop = crimson.timeBasedDrops[0]!
  drop.self.isClaimed = false
  drop.self.currentMinutesWatched = drop.requiredMinutesWatched
  drop.self.dropInstanceID = `10000001#${crimson.id}#${drop.id}`
  return data
}

describe('inventory service', () => {
  it('fetches inventory, the campaign list and details, and builds campaigns', async () => {
    const { service, client } = setup()
    const changes = vi.fn()
    service.onChange(changes)

    const campaigns = await service.refresh()

    expect(campaigns.map((c) => c.game.name)).toEqual(
      expect.arrayContaining([
        'Crimson Desert',
        'Rainbow Six Siege',
        'Overwatch',
        'Dark and Darker'
      ])
    )
    // Details are requested only for active and upcoming list entries, keyed by user ID.
    expect(client.calls['DropCampaignDetails']).toEqual(
      campaignsFixture[0]!.data.currentUser.dropCampaigns
        .filter((c) => c.status === 'ACTIVE' || c.status === 'UPCOMING')
        .map((c) => ({ campaignId: c.id, userId: '10000001' }))
    )
    expect(changes).toHaveBeenCalledWith(campaigns)
  })

  it('still builds in-progress campaigns when the campaign list is missing', async () => {
    const client = twitch()
    client.handle('ViewerDropsDashboard', () => ({
      currentUser: { id: '10000001', login: 'test_user', dropCampaigns: null }
    }))
    const { service } = setup(client)
    const campaigns = await service.refresh()
    expect(campaigns.map((c) => c.game.name).sort()).toEqual(
      ['Crimson Desert', 'Overwatch', 'Rainbow Six Siege'].sort()
    )
  })

  it('applies progress to the drop’s campaign', async () => {
    const { service } = setup()
    await service.refresh()
    const overwatch = service.campaigns().find((c) => c.game.name === 'Overwatch')!
    const target = overwatch.drops.find((d) => !d.claimed)!
    const updated = service.updateDropMinutes(target.id, target.realMinutes + 5)
    expect(updated?.drops.find((d) => d.id === target.id)?.realMinutes).toBe(target.realMinutes + 5)
    expect(service.updateDropMinutes('unknown', 5)).toBeUndefined()
  })

  it('claims a finished drop, marks it claimed and records it', async () => {
    const client = twitch()
    client.handle('Inventory', () => claimableInventory())
    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: { status: 'ELIGIBLE_FOR_ALL' }
    }))
    const { service, claims } = setup(client)
    await service.refresh()
    const crimson = service.campaigns().find((c) => c.game.name === 'Crimson Desert')!
    const drop = crimson.drops[0]!

    expect(await service.claim(drop.id)).toBe(true)
    expect(client.calls['DropsPage_ClaimDropRewards']).toEqual([
      { dropInstanceId: `10000001#${crimson.id}#${drop.id}` }
    ])
    expect(service.find(drop.id)?.drop.claimed).toBe(true)
    expect(claims.record).toHaveBeenCalledWith(
      expect.objectContaining({ dropId: drop.id, gameName: 'Crimson Desert', claimedAt: NOW })
    )
  })

  it('reports a claim Twitch didn’t confirm, and leaves the drop unclaimed', async () => {
    const client = twitch()
    client.handle('Inventory', () => claimableInventory())
    client.handle('DropsPage_ClaimDropRewards', () => ({ claimDropRewards: null }))
    const { service, claims } = setup(client)
    await service.refresh()
    const drop = service.campaigns().find((c) => c.game.name === 'Crimson Desert')!.drops[0]!
    expect(await service.claim(drop.id)).toBe(false)
    expect(service.find(drop.id)?.drop.claimed).toBe(false)
    expect(claims.record).not.toHaveBeenCalled()
  })

  it('claims every finished drop that has a claim ID', async () => {
    // The live inventory really has three finished, unclaimed Crimson Desert drops.
    const client = twitch()
    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: { status: 'ELIGIBLE_FOR_ALL' }
    }))
    const { service } = setup(client)
    await service.refresh()
    const claimed = await service.claimAll()
    expect(claimed.map((d) => d.name)).toEqual(['60 min.', '120 min.', '180 min.'])
    expect(client.calls['DropsPage_ClaimDropRewards']).toHaveLength(3)
    const crimson = service.campaigns().find((c) => c.game.name === 'Crimson Desert')!
    expect(crimson.drops.every((d) => d.claimed)).toBe(true)
  })

  it('marks drops Twitch says were already claimed, without counting them as new', async () => {
    const client = twitch()
    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: { status: 'DROP_INSTANCE_ALREADY_CLAIMED' }
    }))
    const { service, claims } = setup(client)
    await service.refresh()
    expect(await service.claimAll()).toEqual([])
    const crimson = service.campaigns().find((c) => c.game.name === 'Crimson Desert')!
    expect(crimson.drops.every((d) => d.claimed)).toBe(true)
    expect(claims.record).not.toHaveBeenCalled()
  })

  it('never claims for a game account that isn’t connected', async () => {
    const client = twitch()
    client.handle('Inventory', () => {
      const data = clone(inventoryFixture[0]!.data)
      for (const c of data.currentUser.inventory.dropCampaignsInProgress) {
        c.self.isAccountConnected = false
      }
      return data
    })
    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: { status: 'ELIGIBLE_FOR_ALL' }
    }))
    const { service } = setup(client)
    await service.refresh()
    expect(await service.claimAll()).toEqual([])
    expect(client.calls['DropsPage_ClaimDropRewards'] ?? []).toHaveLength(0)
  })

  // The live answer when the game account isn't linked on the publisher's side, although the
  // campaign data says it's connected: ELIGIBLE_FOR_ALL, plus the flag and the error.
  it('treats ACCOUNT_LINK_REQUIRED as not linked, without claiming or retrying', async () => {
    const client = twitch()
    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: {
        status: 'ELIGIBLE_FOR_ALL',
        isUserAccountConnected: false,
        error: {
          code: 'ACCOUNT_LINK_REQUIRED',
          message: 'You must link your account to the reward’s client to claim this reward.'
        }
      }
    }))
    const { service, claims } = setup(client)
    await service.refresh()
    expect(await service.claimAll()).toEqual([])
    const crimson = (): Campaign =>
      service.campaigns().find((c) => c.game.name === 'Crimson Desert')!
    expect(crimson().linked).toBe(false)
    expect(crimson().drops.some((d) => d.claimed)).toBe(false)
    expect(claims.record).not.toHaveBeenCalled()

    // Still not linked after a reload, and not asked again.
    const asked = client.calls['DropsPage_ClaimDropRewards']!.length
    await service.refresh()
    expect(crimson().linked).toBe(false)
    expect(await service.claimAll()).toEqual([])
    expect(client.calls['DropsPage_ClaimDropRewards']).toHaveLength(asked)
  })

  it('keeps a stalled campaign stalled across reloads, until it’s linked', async () => {
    const client = twitch()
    let connected = false
    client.handle('Inventory', () => {
      const data = clone(inventoryFixture[0]!.data)
      for (const c of data.currentUser.inventory.dropCampaignsInProgress) {
        c.self.isAccountConnected = connected
      }
      return data
    })
    const { service } = setup(client)
    await service.refresh()
    const crimson = (): Campaign =>
      service.campaigns().find((c) => c.game.name === 'Crimson Desert')!
    service.markStalled(crimson().id)
    await service.refresh()
    expect(crimson().stalled).toBe(true)
    connected = true
    await service.refresh()
    expect(crimson().stalled).toBeUndefined()
    connected = false
    await service.refresh()
    expect(crimson().stalled).toBeUndefined()
  })

  it('treats any other claim error as a failure', async () => {
    const client = twitch()
    client.handle('Inventory', () => claimableInventory())
    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: { status: 'ELIGIBLE_FOR_ALL', error: { code: 'SOMETHING_ELSE' } }
    }))
    const { service, claims } = setup(client)
    await service.refresh()
    const drop = service.campaigns().find((c) => c.game.name === 'Crimson Desert')!.drops[0]!
    expect(await service.claim(drop.id)).toBe(false)
    expect(service.find(drop.id)?.drop.claimed).toBe(false)
    expect(claims.record).not.toHaveBeenCalled()
  })

  // Found live: for a campaign whose game account isn't connected, Twitch confirms the claim
  // but keeps listing the drop unclaimed, so every reload claimed and announced it again.
  it('asks Twitch about each drop once per run', async () => {
    const client = twitch()
    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: { status: 'ELIGIBLE_FOR_ALL' }
    }))
    const { service } = setup(client)
    await service.refresh()
    expect(await service.claimAll()).toHaveLength(3)
    await service.refresh()
    expect(await service.claimAll()).toEqual([])
    expect(client.calls['DropsPage_ClaimDropRewards']).toHaveLength(3)
  })

  it('records a claim ID that arrives later', async () => {
    const { service } = setup()
    await service.refresh()
    const drop = service
      .campaigns()
      .find((c) => c.game.name === 'Overwatch')!
      .drops.find((d) => !d.claimed)!
    service.setClaimId(drop.id, 'later-claim-id')
    expect(service.find(drop.id)?.drop.claimId).toBe('later-claim-id')
  })
})

describe('claims that fail, and links being looked for', () => {
  it('says why a claim failed, until it goes through', async () => {
    const client = twitch()
    client.handle('Inventory', () => claimableInventory())
    client.handle('DropsPage_ClaimDropRewards', () => ({ claimDropRewards: null }))
    const { service } = setup(client)
    await service.refresh()
    const find = (): Campaign => service.campaigns().find((c) => c.game.name === 'Crimson Desert')!
    const id = find().drops[0]!.id

    expect(await service.retryClaim(id)).toEqual({
      claimed: false,
      reason: 'Twitch didn’t confirm the claim'
    })
    expect(find().drops[0]!.claimFailed).toMatchObject({ at: NOW })

    client.handle('DropsPage_ClaimDropRewards', () => ({
      claimDropRewards: { status: 'ELIGIBLE_FOR_ALL' }
    }))
    expect(await service.retryClaim(id)).toEqual({ claimed: true })
    expect(find().drops[0]!.claimFailed).toBeUndefined()
  })

  it('finds a new link with one request', async () => {
    const client = twitch()
    let connected = false
    client.handle('ViewerDropsDashboard', () => {
      const data = clone(campaignsFixture[0]!.data)
      for (const c of data.currentUser.dropCampaigns) c.self.isAccountConnected = connected
      return data
    })
    const { service } = setup(client)
    await service.refresh()
    const game = campaignsFixture[0]!.data.currentUser.dropCampaigns.find(
      (c) => c.status === 'ACTIVE'
    )!.game.displayName
    expect(await service.checkLink(game)).toBe(false)
    connected = true
    const details = client.calls['DropCampaignDetails']!.length
    expect(await service.checkLink(game)).toBe(true)
    expect(client.calls['DropCampaignDetails']).toHaveLength(details)
  })
})
