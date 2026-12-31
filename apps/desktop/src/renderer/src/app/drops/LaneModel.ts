// What each platform's lane is showing (the design's "Current" states) and how its drops share
// the axis. Pure, so it's tested apart from the page.
import type { CampaignView } from '@tdc/ipc-contract'
import type { Platform } from '../platform'
import type { PlatformState } from '../sources'
import { endsIn, laneOf, type Block, type Lane, type LaneDrop } from './model'

/** Why a lane with a campaign isn't collecting. */
export type Halt = 'paused' | 'offline' | 'expired' | 'problem'

export type LaneState =
  /** `restoring` the session, then the campaigns coming in. */
  | { kind: 'wait'; platform: Platform; loading: boolean }
  | { kind: 'lane'; platform: Platform; lane: Lane; halt: Halt | undefined }
  | {
      kind: 'idle'
      platform: Platform
      why: 'nolive' | 'alone' | 'empty' | 'expired' | 'problem' | 'offline'
      /** nolive: goes first when a channel is live. alone: the only campaign. */
      campaign?: CampaignView | undefined
      paused: boolean
    }

export function laneState(source: PlatformState, saved: boolean): LaneState | undefined {
  const { platform, auth, miner } = source
  if (auth?.status === 'restoring') return { kind: 'wait', platform, loading: false }
  // Signing in again after the session ran out keeps the lane it had.
  const expired = source.expired || (auth?.status === 'signingIn' && !!miner?.campaigns.length)
  if (!source.present && !expired) return undefined
  const paused = miner?.userPaused ?? saved
  if (!miner) {
    return expired
      ? { kind: 'idle', platform, why: 'expired', paused }
      : { kind: 'wait', platform, loading: false }
  }
  const empty = miner.campaigns.length === 0
  const starting = miner.status === 'loading' || (miner.status === 'stopped' && !paused)
  if (!expired && empty && starting && !miner.problem) {
    const unchecked = auth?.status === 'signedIn' && !auth.verified
    return { kind: 'wait', platform, loading: !unchecked }
  }
  const stopped: Halt | undefined = expired
    ? 'expired'
    : miner.status === 'paused' && !paused
      ? 'offline'
      : miner.problem
        ? 'problem'
        : undefined
  const halt = stopped ?? (paused ? 'paused' : undefined)
  const lane = laneOf({ platform, miner, paused: halt !== undefined })
  if (lane.campaign && !empty) return { kind: 'lane', platform, lane, halt }
  if (stopped) return { kind: 'idle', platform, why: stopped as 'expired', paused }
  if (miner.status === 'error' && empty) return { kind: 'idle', platform, why: 'problem', paused }
  const queued = (miner.queue?.pieces ?? []).flatMap((p) => p.entries).filter((e) => e.mined)
  const first = miner.campaigns.find((c) => c.id === queued[0]?.campaignId)
  const why = !first ? 'empty' : queued.length === 1 ? 'alone' : 'nolive'
  return { kind: 'idle', platform, why, campaign: first, paused }
}

export const laneHeight = (state: LaneState | undefined, compact: boolean): number =>
  !state ? 0 : state.kind === 'idle' ? 84 : compact ? 112 : 134

/** A finished drop that can only be claimed once the game account is linked. */
export const isOwed = (d: LaneDrop): boolean =>
  !d.drop.claimed && d.drop.awaitsConnection && d.drop.minutes >= d.drop.requiredMinutes

/** Left of the time now: what's claimed, or waits for the link. The rest is still ahead. */
export function splitDrops(lane: Lane): { past: LaneDrop[]; todo: LaneDrop[] } {
  return {
    past: [...lane.claimed, ...lane.ahead.filter(isOwed)],
    todo: lane.ahead.filter((d) => !isOwed(d))
  }
}

export interface Timeline {
  todo: LaneDrop[]
  /** Drops of the current campaign that would only finish after it ends. */
  late: LaneDrop[]
  blocks: Block[]
}

/**
 * What the first range draws: only drops that finish before their campaign ends. The engine moves
 * on after the last of those, so a late one would sit on top of the next campaign.
 */
export function timelineOf(lane: Lane, now: number): Timeline {
  const { todo: open } = splitDrops(lane)
  const ends = lane.campaign ? endsIn(lane.campaign, now) : 0
  const todo = open.filter((d) => d.due <= ends)
  // Stopped, the blocks were laid end to end at full length: what's left off closes up.
  let clock = Math.max(0, ...todo.map((d) => d.due))
  const blocks = lane.blocks.flatMap((block): Block[] => {
    const start = lane.paused ? clock : block.start
    const drops = block.drops
      .map((d) => (d.drop.claimed ? d : { ...d, due: d.due - block.start + start }))
      .filter((d) => d.drop.claimed || d.due <= endsIn(block.campaign, now))
    const end = Math.max(start, ...drops.filter((d) => !d.drop.claimed).map((d) => d.due))
    if (end <= start) return []
    clock = end
    return [{ ...block, start, end, drops }]
  })
  return { todo, late: open.filter((d) => d.due > ends), blocks }
}

export interface Packed<T> {
  x: number
  /** Everything at this place; the first one is drawn. */
  items: T[]
}

/** Pictures that would overlap share one place. `list` is in order along the axis. */
export function pack<T>(list: readonly T[], xOf: (item: T) => number, size: number): Packed<T>[] {
  const places: Packed<T>[] = []
  for (const item of list) {
    const x = xOf(item)
    const last = places.at(-1)
    if (last && x - last.x < size - 1) last.items.push(item)
    else places.push({ x, items: [item] })
  }
  return places
}

/** The first two claimed places: all but the newest share one when there are more than two. */
export const pastPlaces = <T>(past: readonly T[]): Packed<T>[] =>
  pack(
    past.map((item, i) => ({
      item,
      x: past.length > 2 ? (i < past.length - 1 ? 0 : 40) : i * 40
    })),
    (p) => p.x,
    29
  ).map((p) => ({ x: p.x, items: p.items.map((i) => i.item) }))

/** Crowded drops shrink from the lane's size to 28 before they share a place. */
export function pictureSize(lefts: readonly number[], px: number, compact: boolean): number {
  const full = compact ? 44 : 52
  const times = new Set(lefts).size
  if (lefts.length < 2 || times < 2) return full
  const gap = ((lefts.at(-1)! - lefts[0]!) * px) / (times - 1)
  return Math.max(28, Math.min(full, Math.floor(gap - 7)))
}

/** Which of the labels under the drops fit: one that would touch the one before is left out. */
export function labelsShown(xs: readonly number[], room: number): boolean[] {
  let last = -99
  return xs.map((x) => {
    const fits = x - last >= room
    if (fits) last = x
    return fits
  })
}

/** The hours the first range shows: as many as fit, from 3 to 9, and to 12 from 1700 wide. */
export const axisHours = (track: number, width: number): number =>
  Math.max(3, Math.min(width >= 1700 ? 12 : 9, Math.round((track / 103) * 2) / 2))
