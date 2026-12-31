// Up next's timeline: when each platform gets to each game, from the queue's own estimates. Pure,
// so it's tested apart from the page. Times are minutes from now.
import { gameKey, type CampaignView } from '@tdc/ipc-contract'
import { minutesUntil } from '../format'
import type { Platform } from '../platform'
import type { Source } from './shelves'

export const RANGES = ['8h', '24h', 'week'] as const
export type Range = (typeof RANGES)[number]
export const RANGE_MINUTES: Record<Range, number> = { '8h': 480, '24h': 1440, week: 10_080 }

export interface TimedDrop {
  name: string
  at: number
}
/** A stretch of one game: its campaigns that follow each other or run together. */
export interface Block {
  key: string
  name: string
  boxArtUrl?: string
  campaigns: { id: string; name: string }[]
  start: number
  end: number
  /** Being collected now. */
  current: boolean
  drops: TimedDrop[]
  /** A campaign that ends before it's finished: when, and how many minutes too soon. */
  late?: { at: number; by: number }
}
export interface Lane {
  platform: Platform
  paused: boolean
  blocks: Block[]
}

/** The estimates aren't to the minute: finishing this close to a campaign's end is in time. */
const CLOSE = 5

/**
 * When each unclaimed drop is due in a campaign that finishes at `end`. A campaign's drops progress
 * together, unless it needs longer than its longest drop: then they follow each other.
 */
function dropTimes(c: CampaignView, need: number, start: number, end: number): TimedDrop[] {
  const open = c.drops
    .map((d) => ({ name: d.name, left: d.requiredMinutes - d.minutes, claimed: d.claimed }))
    .filter((d) => !d.claimed && d.left > 0)
    .sort((a, b) => a.left - b.left)
  const inTurn = need > (open.at(-1)?.left ?? 0) + 1
  let sum = 0
  return open.map(({ name, left }) => {
    sum += left
    const after = Math.min(need, inTurn ? sum : left)
    return { name, at: Math.max(start, end - (need - after)) }
  })
}

function blocksOf({ miner }: Source, now: number): Block[] {
  const byId = new Map(miner.campaigns.map((c) => [c.id, c]))
  const blocks: Block[] = []
  const add = (
    c: CampaignView,
    at: { start: number; end: number; need: number; current: boolean; late: boolean }
  ): void => {
    const { start, end, need, current } = at
    const key = gameKey(c.game)
    const endsAt = minutesUntil(c.endsAt, now)
    // Drops due after the campaign ends won't be collected.
    const drops = dropTimes(c, need, start, end).filter(
      (d) => d.at <= endsAt + (at.late ? 0 : CLOSE)
    )
    const late = at.late ? { at: endsAt, by: Math.max(1, end - endsAt) } : undefined
    const last = blocks.at(-1)
    // A campaign that finished along the way takes no time of its own.
    const same = end > start ? last : blocks.findLast((b) => b.key === key)
    if (same?.key === key) {
      same.campaigns.push({ id: c.id, name: c.name })
      same.end = Math.max(same.end, end)
      same.drops.push(...drops)
      if (late) same.late ??= late
      if (c.boxArtUrl) same.boxArtUrl ??= c.boxArtUrl
      return
    }
    blocks.push({
      key,
      name: c.game,
      ...(c.boxArtUrl ? { boxArtUrl: c.boxArtUrl } : {}),
      campaigns: [{ id: c.id, name: c.name }],
      start,
      end,
      current,
      drops,
      ...(late ? { late } : {})
    })
  }
  const active = byId.get(miner.active?.campaignId ?? '')
  const need = miner.queue?.currentNeedMinutes ?? 0
  if (active && need > 0) {
    const late = need > minutesUntil(active.endsAt, now) + CLOSE
    add(active, { start: 0, end: need, need, current: true, late })
  }
  for (const entry of (miner.queue?.pieces ?? []).flatMap((p) => p.entries)) {
    const c = byId.get(entry.campaignId)
    const start = entry.startsInMinutes
    if (!c || !entry.mined || start === undefined) continue
    add(c, {
      start,
      end: entry.finishesInMinutes ?? start + entry.needMinutes,
      need: entry.needMinutes,
      current: false,
      late: entry.warning !== undefined
    })
  }
  return blocks
}

/** One lane per signed-in platform. */
export const lanesOf = (sources: readonly Source[], now: number): Lane[] =>
  sources
    .filter((s) => s.signedIn)
    .map((s) => ({
      platform: s.platform,
      paused: s.miner.userPaused === true,
      blocks: blocksOf(s, now)
    }))

/** Drops due inside the range. */
export const dropsWithin = (lanes: readonly Lane[], minutes: number): number =>
  lanes.flatMap((l) => l.blocks.flatMap((b) => b.drops)).filter((d) => d.at <= minutes).length

/** The lane's drops as marks, with ones too close to tell apart joined. */
export function marksOf(lane: Lane, minutes: number): { at: number; names: string[] }[] {
  const marks: { at: number; names: string[] }[] = []
  const drops = lane.blocks
    .flatMap((b) => b.drops)
    .filter((d) => d.at <= minutes)
    .sort((a, b) => a.at - b.at)
  for (const { name, at } of drops) {
    const last = marks.at(-1)
    if (last && at - last.at < minutes * 0.014) last.names.push(name)
    else marks.push({ at, names: [name] })
  }
  return marks
}

/** Whole hours, every third hour, or midnights, clear of the "Now" label and the right edge. */
export function ticksOf(range: Range, now: number): number[] {
  const minutes = RANGE_MINUTES[range]
  const at = new Date(now)
  at.setMinutes(0, 0, 0)
  if (range === 'week') at.setHours(0)
  if (range === '24h') at.setHours(at.getHours() - (at.getHours() % 3))
  const ticks: number[] = []
  for (;;) {
    if (range === 'week') at.setDate(at.getDate() + 1)
    else at.setHours(at.getHours() + (range === '24h' ? 3 : 1))
    const time = at.getTime()
    const from = (time - now) / 60_000
    if (from > minutes * 0.96) return ticks
    if (from > minutes * 0.05) ticks.push(time)
  }
}
