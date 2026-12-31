import { describe, expect, it } from 'vitest'
import type { PlatformState } from '../sources'
import {
  axisHours,
  labelsShown,
  laneState,
  pack,
  pastPlaces,
  pictureSize,
  timelineOf
} from './LaneModel'
import type { Lane } from './model'

const drop = { id: 'd1', requiredMinutes: 60, minutes: 10, claimed: false }
const campaign = (id: string) => ({ id, game: id, drops: [drop] })
const entry = (campaignId: string) => ({ campaignId, mined: true, needMinutes: 50 })

const source = (miner: object, more: Partial<PlatformState> = {}): PlatformState =>
  ({
    platform: 'twitch',
    auth: { status: 'signedIn', verified: true },
    signedIn: true,
    expired: false,
    present: true,
    miner: { status: 'idle', campaigns: [], channels: [], queue: { pieces: [] }, ...miner },
    ...more
  }) as never

const queued = (ids: string[]) => ({
  campaigns: ids.map(campaign),
  queue: { pieces: [{ entries: ids.map(entry) }], currentNeedMinutes: 50 }
})

describe('the timeline', () => {
  const now = Date.parse('2026-12-31T10:42:00Z')
  const due = (id: string, minutes: number, claimed = false) => ({
    drop: { id, claimed, minutes: 0, requiredMinutes: 60, awaitsConnection: false },
    due: minutes
  })
  const ending = (id: string, minutes: number) => ({
    id,
    endsAt: new Date(now + minutes * 60_000).toISOString()
  })
  const lane = (paused: boolean): Lane =>
    ({
      paused,
      campaign: ending('er', 77),
      claimed: [],
      ahead: [due('a', 58), due('b', 118), due('c', 178)],
      blocks: [
        // Stopped, the first one was laid after all three drops.
        {
          campaign: ending('dbd', 200),
          start: paused ? 178 : 58,
          end: paused ? 298 : 178,
          drops: [
            due('done', 0, true),
            ...(paused ? [238, 298] : [118, 178]).map((m) => due('d', m))
          ]
        },
        {
          campaign: ending('rust', 250),
          start: paused ? 298 : 178,
          end: paused ? 418 : 298,
          drops: (paused ? [358, 418] : [238, 298]).map((m) => due('r', m))
        },
        {
          campaign: ending('gone', 250),
          start: paused ? 418 : 238,
          end: paused ? 478 : 298,
          drops: [due('g', paused ? 478 : 298)]
        }
      ]
    }) as never
  const drawn = (paused: boolean) => {
    const line = timelineOf(lane(paused), now)
    return {
      todo: line.todo.map((d) => d.drop.id),
      late: line.late.map((d) => d.drop.id),
      blocks: line.blocks.map((b) => [b.campaign.id, b.start, b.end, b.drops.length])
    }
  }

  it('leaves off drops that finish after their campaign ends, collecting or stopped', () => {
    const expected = {
      todo: ['a'],
      late: ['b', 'c'],
      // Rust keeps the one it can still finish; the last campaign can finish none.
      blocks: [
        ['dbd', 58, 178, 3],
        ['rust', 178, 238, 1]
      ]
    }
    expect(drawn(false)).toEqual(expected)
    expect(drawn(true)).toEqual(expected)
  })
})

describe('what a lane shows', () => {
  it('has none when signed out', () => {
    const out = source({}, { present: false, signedIn: false, auth: { status: 'signedOut' } })
    expect(laneState(out, false)).toBeUndefined()
  })

  it('checks the session, then loads the campaigns', () => {
    const restoring = source({}, { present: false, auth: { status: 'restoring' } })
    expect(laneState(restoring, false)).toMatchObject({ kind: 'wait', loading: false })
    expect(laneState(source({ status: 'loading' }), false)).toMatchObject({
      kind: 'wait',
      loading: true
    })
  })

  it('keeps the campaign when it stops', () => {
    const miner = { ...queued(['a', 'b']), lastWatched: { login: 'x', campaignId: 'a' } }
    expect(laneState(source({ ...miner, status: 'paused' }), false)).toMatchObject({
      kind: 'lane',
      halt: 'offline'
    })
    expect(laneState(source({ ...miner, problem: { since: '' } }), false)).toMatchObject({
      halt: 'problem'
    })
    expect(laneState(source(miner), true)).toMatchObject({ halt: 'paused' })
    // The engine says "paused" for the user's pause too; only without it is it offline.
    expect(laneState(source({ ...miner, status: 'paused', userPaused: true }), true)).toMatchObject(
      {
        halt: 'paused'
      }
    )
    expect(laneState(source(miner, { expired: true }), false)).toMatchObject({ halt: 'expired' })
  })

  it('is a line when it starts stopped', () => {
    expect(laneState(source({}, { expired: true }), false)).toMatchObject({
      kind: 'idle',
      why: 'expired'
    })
    expect(laneState(source({ problem: { since: '' } }), false)).toMatchObject({
      why: 'problem'
    })
  })

  it('says whether there is nothing to watch or nothing to collect', () => {
    expect(laneState(source({}), false)).toMatchObject({ why: 'empty' })
    expect(laneState(source(queued(['a'])), false)).toMatchObject({ why: 'alone' })
    expect(laneState(source(queued(['a', 'b'])), false)).toMatchObject({
      why: 'nolive',
      campaign: { id: 'a' }
    })
  })
})

describe('drops on the axis', () => {
  it('share a place when their pictures would overlap', () => {
    const places = pack([0, 20, 60, 120], (x) => x, 52)
    expect(places.map((p) => p.items)).toEqual([[0, 20], [60], [120]])
  })

  it('keep the newest claimed drop apart from the ones before it', () => {
    expect(pastPlaces(['a', 'b']).map((p) => p.items)).toEqual([['a'], ['b']])
    expect(pastPlaces(['a', 'b', 'c']).map((p) => p.items)).toEqual([['a', 'b'], ['c']])
  })

  it('shrink to 28 before they share', () => {
    expect(pictureSize([60, 120], 2, false)).toBe(52)
    expect(pictureSize([20, 40, 60], 2, false)).toBe(33)
    expect(pictureSize([10, 15], 1, true)).toBe(28)
  })

  it('leave out a label that would touch the one before', () => {
    expect(labelsShown([0, 30, 60, 90], 54)).toEqual([true, false, true, false])
  })

  it('show 3 to 9 hours, and 12 when wide', () => {
    expect(axisHours(874, 1440)).toBe(8.5)
    expect(axisHours(460, 920)).toBe(4.5)
    expect(axisHours(1800, 1600)).toBe(9)
    expect(axisHours(1364, 1920)).toBe(12)
  })
})
