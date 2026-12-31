// The Up next queue (docs/new-ui/queue-rules.md). Pure: campaigns, settings and time go in; the
// ordered pieces, estimates and the miner's ranking come out. Nothing here is stored: a custom
// order is a list of campaign IDs, and pieces are worked out from it on every read.
import type { QueueMove, QueueSettings } from '@tdc/config'
import {
  campaignRemainingMinutes,
  canEarnCampaign,
  hasBadgeOrEmote,
  isActive,
  isEligible,
  isUnlinked,
  remainingMinutes,
  waitsForLink,
  type EarnContext
} from '../domain/rules'
import type { Campaign, Drop, Game, MiningPreferences } from '../domain/types'

/**
 * What Twitch does with watch time, which the estimates and the split rule follow. Twitch's Drops
 * campaign guide settles it: a campaign's drops progress together, and every campaign live on a
 * channel gets the watch time, so the only way to hold a campaign back is to watch channels it
 * doesn't accept; splits follow channel lists (docs/new-ui/queue-rules.md). The other values are
 * kept for the tests that pin down why these matter.
 */
export interface QueueRules {
  split: 'free' | 'byChannels' | 'never'
  dropProgress: 'together' | 'oneAtATime'
  campaignProgress: 'separate' | 'together'
}
export const TWITCH_QUEUE_RULES: QueueRules = {
  split: 'byChannels',
  dropProgress: 'together',
  campaignProgress: 'together'
}

/** The queue settings the queue reads (all but `paused`), with Twitch's rules. */
export type QueueOptions = Omit<QueueSettings, 'paused'> & QueueRules

/** The queue's options from its settings (pausing is the runtime's business, not the queue's). */
export function queueOptions(settings: QueueSettings): QueueOptions {
  const { paused, ...options } = settings
  void paused
  return { ...options, ...TWITCH_QUEUE_RULES }
}

export type ListState = 'priority' | 'notSet' | 'excluded'
/** Why a campaign in the queue isn't mined. noProgress: watching it didn't count, linked or not. */
export type NotMinedReason = 'notLinked' | 'badgesOff' | 'priorityOnly' | 'noProgress'

export interface QueueEntry {
  campaign: Campaign
  /** Minutes still needed, by the dropProgress rule. */
  needMinutes: number
  /** Estimated minutes from now until it starts progressing (mined campaigns only). */
  startsInMinutes?: number
  /** Estimated minutes from now until it's finished; the same as its start when it finishes along the way. */
  finishesInMinutes?: number
  /**
   * Won't finish before it ends, by the estimate; savedAtTop when first place would save it.
   * moveAbove is the closest place higher where it finishes in time (absent when none does).
   */
  warning?: { savedAtTop: boolean; moveAbove?: { campaignId: string; game: string } }
  /** In a custom order: not in the stored order yet. */
  isNew: boolean
  mined: boolean
  notMined?: NotMinedReason
  /** campaignProgress "together": earlier campaigns whose watching also progresses this one. */
  progressesWith: string[]
}

export interface QueuePiece {
  /** The first campaign's ID: stable while the piece keeps its first campaign. */
  key: string
  game: Game
  list: ListState
  /** Another piece in the queue has the same game. */
  split: boolean
  /** Holds the Collect now campaign. */
  focus: boolean
  entries: QueueEntry[]
}

export interface Queue {
  pieces: QueuePiece[]
  /** Excluded games' campaigns, one piece per game. */
  excluded: QueuePiece[]
  /** Every queued campaign in order, the current one included: what a custom order starts from. */
  order: string[]
  /** Minutes the current campaign still needs (0 without one). */
  currentNeedMinutes: number
  /** Queue position of every mined campaign (lower is better): the miner's ranking. */
  rank: ReadonlyMap<string, number>
}

const MINUTE = 60_000
const minutesUntil = (at: Date, now: Date): number => (at.getTime() - now.getTime()) / MINUTE

const openDrops = (c: Campaign, now: Date): Drop[] =>
  c.drops.filter(
    (d) => !d.claimed && d.requiredMinutes > 0 && d.endsAt > now && !waitsForLink(d, c)
  )

/** Minutes the campaign still needs: its longest drop chain, or every drop in turn. */
export function neededMinutes(c: Campaign, rule: QueueOptions['dropProgress'], now: Date): number {
  if (rule === 'together') return campaignRemainingMinutes(c)
  return openDrops(c, now).reduce((sum, d) => sum + Math.max(0, remainingMinutes(d)), 0)
}

/** The channels a campaign accepts, as a comparable key ('' for any channel). */
export const channelKey = (c: Campaign): string =>
  c.allowedChannels
    .map((a) => a.id)
    .sort()
    .join(',')

/** Watching one channel could progress both (either accepts any channel, or they share one). */
function shareChannel(a: Campaign, b: Campaign): boolean {
  if (a.game.id !== b.game.id) return false
  if (a.allowedChannels.length === 0 || b.allowedChannels.length === 0) return true
  return a.allowedChannels.some((x) => b.allowedChannels.some((y) => y.id === x.id))
}

function listOf(game: Game, preferences: MiningPreferences): ListState {
  if (preferences.exclude.includes(game.name)) return 'excluded'
  return preferences.priority.includes(game.name) ? 'priority' : 'notSet'
}

/** A campaign worth queueing: running, with something left to watch for. */
function isQueueable(c: Campaign, now: Date): boolean {
  return isActive(c, now) && openDrops(c, now).some((d) => remainingMinutes(d) > 0)
}

function notMinedReason(
  c: Campaign,
  ctx: EarnContext,
  preferences: MiningPreferences,
  list: ListState
): NotMinedReason | undefined {
  if (c.stalled) return 'noProgress'
  if (!isEligible(c, ctx.preferences)) return hasBadgeOrEmote(c) ? 'badgesOff' : 'notLinked'
  if (list === 'notSet' && preferences.priorityMode === 'priorityOnly') return 'priorityOnly'
  return undefined
}

/** What groups campaigns into one card under the layout. */
function pieceKeyOf(c: Campaign, layout: QueueOptions['layout']): string {
  return layout === 'campaigns' ? c.id : c.game.id
}

/** What must stay together under the split rule (undefined: nothing). */
function bondOf(c: Campaign, split: QueueOptions['split']): string | undefined {
  if (split === 'free') return undefined
  return split === 'never' ? c.game.id : `${c.game.id}|${channelKey(c)}`
}

/** Pulls campaigns that must stay together up to the first one's position (stable otherwise). */
export function normaliseOrder(
  order: readonly Campaign[],
  split: QueueOptions['split']
): Campaign[] {
  if (split === 'free') return [...order]
  const groups = new Map<string, Campaign[]>()
  const result: Campaign[][] = []
  for (const c of order) {
    const bond = bondOf(c, split)!
    const group = groups.get(bond)
    if (group) {
      group.push(c)
    } else {
      const fresh = [c]
      groups.set(bond, fresh)
      result.push(fresh)
    }
  }
  return result.flat()
}

interface Member {
  campaign: Campaign
  list: ListState
  need: number
  endsIn: number
  notMined?: NotMinedReason
}

/**
 * A one-off move: `id` goes directly before `above`, and only ever up. What must stay together
 * moves as one, and nothing is put inside another such group, so the split rule can't undo it.
 */
function applyMove(order: Member[], move: QueueMove, split: QueueOptions['split']): Member[] {
  const from = order.findIndex((m) => m.campaign.id === move.id)
  const to = order.findIndex((m) => m.campaign.id === move.above)
  if (from < 0 || to < 0 || from <= to) return order
  const moved = order[from]!
  const bond = bondOf(moved.campaign, split)
  const target = bondOf(order[to]!.campaign, split)
  // Within its own group, only the campaign moves.
  const block =
    bond === undefined || bond === target
      ? [moved]
      : order.filter((m) => bondOf(m.campaign, split) === bond)
  const before =
    target === undefined || bond === target
      ? order[to]!
      : order.find((m) => bondOf(m.campaign, split) === target)!
  const rest = order.filter((m) => !block.includes(m))
  rest.splice(rest.indexOf(before), 0, ...block)
  return rest
}

/** Keeps the members that must stay together in one run (see normaliseOrder). */
function keepTogether(order: readonly Member[], split: QueueOptions['split']): Member[] {
  const byCampaign = new Map(order.map((m) => [m.campaign, m]))
  return normaliseOrder(
    order.map((m) => m.campaign),
    split
  ).map((c) => byCampaign.get(c)!)
}

/**
 * The moves worth keeping: those whose campaigns haven't ended or been fully claimed. `campaigns`
 * is a loaded list (an empty one prunes nothing); `knownEnds` covers campaigns no longer listed.
 */
export function pruneMoves(
  moves: readonly QueueMove[],
  campaigns: readonly Campaign[],
  now: Date,
  knownEnds: ReadonlyMap<string, Date> = new Map()
): QueueMove[] {
  if (campaigns.length === 0) return [...moves]
  const listed = new Map(campaigns.map((c) => [c.id, c]))
  const over = (id: string): boolean => {
    const c = listed.get(id)
    if (c) return c.endsAt <= now || (c.drops.length > 0 && c.drops.every((d) => d.claimed))
    const end = knownEnds.get(id)
    return end !== undefined && end <= now
  }
  return moves.filter((m) => !over(m.id) && !over(m.above))
}

/** Collected, and both Not set and unlinked: after everything else. */
const isLast = (m: Member): boolean => !m.notMined && m.list === 'notSet' && isUnlinked(m.campaign)

/** The automatic sorts: compared unit by unit (a game, a game's channel set, or a campaign). */
function autoOrder(
  members: readonly Member[],
  options: QueueOptions,
  preferences: MiningPreferences
): Member[] {
  const sort = options.sort === 'custom' ? options.baseSort : options.sort
  const byEnd = (a: Member, b: Member): number => a.endsIn - b.endsIn
  const units = new Map<string, Member[]>()
  for (const m of [...members].sort(byEnd)) {
    // A game's last-of-all campaigns don't ride along with its others.
    const key = pieceKeyOf(m.campaign, options.layout) + (isLast(m) ? '|last' : '')
    units.set(key, [...(units.get(key) ?? []), m])
  }
  const tier = (m: Member): number => {
    if (isLast(m)) return preferences.priority.length + 2
    if (m.list !== 'priority') return preferences.priority.length + 1
    return sort === 'priority' ? preferences.priority.indexOf(m.campaign.game.name) : 0
  }
  /** For "Linked games first": skipped and unlinked campaigns after the linked ones. */
  const behind = (m: Member): number => (m.notMined || isUnlinked(m.campaign) ? 1 : 0)
  // Within a grouped game the soonest to end goes first, so a longer campaign isn't missed.
  const key = (m: Member): number => {
    if (sort === 'priority') return m.list === 'priority' ? m.endsIn : m.need
    return sort === 'ending' ? m.endsIn : m.endsIn - m.need
  }
  const best = (unit: readonly Member[]): readonly number[] => {
    const scores = unit.map((m) => [tier(m), options.linkedFirst ? behind(m) : 0, key(m)])
    return scores.sort(compareScores)[0]!
  }
  return [...units.values()]
    .map((unit) => ({ unit, score: best(unit) }))
    .sort((a, b) => compareScores(a.score, b.score))
    .flatMap(({ unit }) => unit)
}

function compareScores(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** The stored custom order, with campaigns that left dropped and new ones slotted in. */
function customOrder(
  members: readonly Member[],
  options: QueueOptions
): { ordered: Member[]; added: Set<string> } {
  const byId = new Map(members.map((m) => [m.campaign.id, m]))
  const ordered = options.order.flatMap((id) => {
    const m = byId.get(id)
    return m ? [m] : []
  })
  const known = new Set(ordered.map((m) => m.campaign.id))
  const added = new Set<string>()
  const fresh = members.filter((m) => !known.has(m.campaign.id)).sort((a, b) => a.endsIn - b.endsIn)
  for (const m of fresh) {
    added.add(m.campaign.id)
    if (isLast(m)) continue
    // After the last campaign that ends sooner, so the user's top choices stay on top, and
    // before any last-of-all ones at the end.
    const tail = ordered.findLastIndex((o) => !isLast(o)) + 1
    const sooner = ordered.findLastIndex((o) => o.endsIn <= m.endsIn)
    ordered.splice(options.newInCustom === 'end' ? tail : Math.min(sooner + 1, tail), 0, m)
  }
  ordered.push(...fresh.filter(isLast))
  return { ordered, added }
}

export function buildQueue(input: {
  campaigns: readonly Campaign[]
  preferences: MiningPreferences
  options: QueueOptions
  ctx: EarnContext
  /** The campaign being mined: shown in Current, so left out of the pieces. */
  current?: Campaign
}): Queue {
  const { campaigns, preferences, options, ctx, current } = input
  const { now } = ctx
  const members: Member[] = []
  const excludedMembers: Member[] = []
  for (const c of campaigns) {
    if (!isQueueable(c, now)) continue
    const list = listOf(c.game, preferences)
    const reason = notMinedReason(c, ctx, preferences, list)
    const member: Member = {
      campaign: c,
      list,
      need: neededMinutes(c, options.dropProgress, now),
      endsIn: minutesUntil(c.endsAt, now),
      ...(reason ? { notMined: reason } : {})
    }
    if (list === 'excluded') excludedMembers.push(member)
    else members.push(member)
  }

  const custom = options.sort === 'custom' ? customOrder(members, options) : undefined
  let ordered = custom ? custom.ordered : autoOrder(members, options, preferences)
  if (!custom) {
    ordered = keepTogether(ordered, options.split)
    for (const move of options.moves) ordered = applyMove(ordered, move, options.split)
  }
  const focus = options.focus
    ? ordered.find((m) => m.campaign.id === options.focus && !m.notMined)
    : undefined
  if (focus) ordered = [focus, ...ordered.filter((m) => m !== focus)]
  ordered = keepTogether(ordered, options.split)

  // The miner's ranking: queue position, mined campaigns only (the current one keeps its place).
  const rank = new Map<string, number>()
  ordered.forEach((m, i) => {
    if (!m.notMined && canEarnCampaign(m.campaign, ctx)) rank.set(m.campaign.id, i)
  })

  // Play the queue forward: the current campaign first, then each mined campaign in turn.
  const currentMember = current ? ordered.find((m) => m.campaign.id === current.id) : undefined
  const currentNeed =
    currentMember?.need ?? (current ? neededMinutes(current, options.dropProgress, now) : 0)
  const credit = new Map<string, number>()
  const creditedBy = new Map<string, string[]>()
  const together = options.campaignProgress === 'together'
  const shareProgress = (from: Campaign, minutes: number, later: readonly Member[]): void => {
    if (!together || minutes <= 0) return
    for (const m of later) {
      if (m.notMined || m.campaign.id === from.id || !shareChannel(from, m.campaign)) continue
      credit.set(m.campaign.id, (credit.get(m.campaign.id) ?? 0) + minutes)
      creditedBy.set(m.campaign.id, [...(creditedBy.get(m.campaign.id) ?? []), from.id])
    }
  }
  const queued = ordered.filter((m) => m !== currentMember)
  if (current) shareProgress(current, currentNeed, queued)
  let clock = currentNeed
  const estimates = new Map<
    string,
    Pick<QueueEntry, 'startsInMinutes' | 'finishesInMinutes' | 'warning'>
  >()
  // For each place in the queue: when it's reached, and the minutes watched there.
  const clockAt: number[] = []
  const spent: number[] = []
  queued.forEach((m, i) => {
    clockAt[i] = clock
    spent[i] = 0
    if (m.notMined) return
    const need = Math.max(0, m.need - (credit.get(m.campaign.id) ?? 0))
    spent[i] = need
    const startsIn = clock
    clock += need
    const late = clock > m.endsIn
    estimates.set(m.campaign.id, {
      startsInMinutes: startsIn,
      finishesInMinutes: clock,
      ...(late ? { warning: { savedAtTop: currentNeed + m.need <= m.endsIn } } : {})
    })
    shareProgress(m.campaign, need, queued.slice(i + 1))
  })

  // Where a late campaign would fit: the same estimate, played with the move made.
  const gets = (from: Campaign, to: Campaign, minutes: number): number =>
    together && minutes > 0 && from.id !== to.id && shareChannel(from, to) ? minutes : 0
  /** Minutes `m` has been given by the time place `p` is reached. */
  const creditAt = (m: Member, from: number, p: number): number => {
    let sum = 0
    for (let j = from; j < p; j++) sum += gets(queued[j]!.campaign, m.campaign, spent[j]!)
    return sum
  }
  /** Whether `late` finishes in time when `run` is played from place `p`. */
  const fits = (late: Member, run: readonly Member[], p: number, given: number[]): boolean => {
    let at = clockAt[p]!
    const done: { campaign: Campaign; need: number }[] = []
    for (let k = 0; k < run.length; k++) {
      const m = run[k]!
      if (m.notMined) continue
      const shared = done.reduce((n, d) => n + gets(d.campaign, m.campaign, d.need), given[k]!)
      const need = Math.max(0, m.need - shared)
      at += need
      if (m === late) return at <= late.endsIn
      done.push({ campaign: m.campaign, need })
    }
    return false
  }
  const fromCurrent = (m: Member): number => (current ? gets(current, m.campaign, currentNeed) : 0)
  const sameGroup = (a: Member, b: Member): boolean => {
    const bond = bondOf(a.campaign, options.split)
    return bond !== undefined && bond === bondOf(b.campaign, options.split)
  }
  /** Nothing can go above Collect now, or above what it pulls to the top with it. */
  let firstPlace = 0
  if (focus) {
    while (
      firstPlace < queued.length &&
      (queued[firstPlace] === focus || sameGroup(queued[firstPlace]!, focus))
    ) {
      firstPlace++
    }
  }
  const placeAbove = (late: Member, i: number): Member | undefined => {
    if (late.endsIn < currentNeed) return undefined
    let start = i
    while (start > 0 && sameGroup(queued[start - 1]!, late)) start--
    const group = [late, ...queued.filter((m) => m !== late && sameGroup(m, late))]
    // Higher within its own group first: those places are the closest.
    const top = Math.max(start, focus && queued[0] === focus ? 1 : 0)
    for (let t = i - 1; t >= top; t--) {
      const run = [...queued.slice(start, t), late, ...queued.slice(t, i)]
      const given = run.map((m) => fromCurrent(m) + creditAt(m, 0, start))
      if (fits(late, run, start, given)) return queued[t]
    }
    // Then above each group higher up; the last place that works is the closest.
    // A custom order is re-read from the moved campaign, so it leads its group there.
    const block = custom ? group : [...group].sort((a, b) => queued.indexOf(a) - queued.indexOf(b))
    const given = block.map(fromCurrent)
    let found: Member | undefined
    let counted = 0
    for (let p = firstPlace; p < start; p++) {
      if (p > 0 && sameGroup(queued[p]!, queued[p - 1]!)) continue
      block.forEach((m, k) => (given[k]! += creditAt(m, counted, p)))
      counted = p
      if (fits(late, block, p, given)) found = queued[p]
    }
    return found
  }
  queued.forEach((m, i) => {
    const warning = estimates.get(m.campaign.id)?.warning
    if (!warning) return
    const above = placeAbove(m, i)
    if (above) {
      warning.moveAbove = { campaignId: above.campaign.id, game: above.campaign.game.name }
    }
  })

  const entry = (m: Member): QueueEntry => ({
    campaign: m.campaign,
    needMinutes: m.need,
    ...estimates.get(m.campaign.id),
    isNew: custom?.added.has(m.campaign.id) ?? false,
    mined: !m.notMined,
    ...(m.notMined ? { notMined: m.notMined } : {}),
    progressesWith: creditedBy.get(m.campaign.id) ?? []
  })

  const pieces: QueuePiece[] = []
  for (const m of queued) {
    const last = pieces.at(-1)
    const key = pieceKeyOf(m.campaign, options.layout)
    if (last && pieceKeyOf(last.entries[0]!.campaign, options.layout) === key) {
      last.entries.push(entry(m))
      last.focus ||= m === focus
    } else {
      pieces.push({
        key: m.campaign.id,
        game: m.campaign.game,
        list: m.list,
        split: false,
        focus: m === focus,
        entries: [entry(m)]
      })
    }
  }
  for (const p of pieces) p.split = pieces.some((o) => o !== p && o.game.id === p.game.id)

  const excludedGames = new Map<string, QueuePiece>()
  for (const m of [...excludedMembers].sort((a, b) => a.endsIn - b.endsIn)) {
    const piece = excludedGames.get(m.campaign.game.id)
    if (piece) {
      piece.entries.push(entry(m))
    } else {
      excludedGames.set(m.campaign.game.id, {
        key: m.campaign.id,
        game: m.campaign.game,
        list: 'excluded',
        split: false,
        focus: false,
        entries: [entry(m)]
      })
    }
  }

  return {
    pieces,
    excluded: [...excludedGames.values()],
    order: ordered.map((m) => m.campaign.id),
    currentNeedMinutes: currentNeed,
    rank
  }
}
