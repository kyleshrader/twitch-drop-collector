// The notifications (the design's App-Bell): every kind there is to tell, in its order, each with
// what solves it. Pure, so it's tested apart from the bell; use-notices.ts keeps what it
// remembers and does the actions.
import {
  gameKey,
  type ApiIssuesView,
  type CampaignView,
  type MinerView,
  type SettingsView,
  type UpdateView
} from '@tdc/ipc-contract'
import { barStrings } from './bar-strings'
import { boxArtOf } from './drops/art'
import { dropsThatFit } from './drops/model'
import { clockTime, minutesUntil } from './format'
import { isNeverLinked, owed } from './linking'
import { EXCLUDED, NOT_SET, placeOf, type Lists } from './lists'
import type { NewGame } from './new-games'
import { PLATFORM_INFO, type Platform } from './platform'
import type { PlatformState } from './sources'
import type { IconName } from './ui/Icon'

const t = barStrings.notices

/** The order they are listed in: what stopped, what waits for the user, plans, changes, news. */
const ORDER = [
  'expired',
  'problem',
  'claim',
  'linkLast',
  'link',
  'wontFinish',
  'cantFinish',
  'changed',
  'update',
  'newGames'
] as const
export type NoticeKind = (typeof ORDER)[number]

export type NoticeAction =
  | { type: 'signIn'; platform: Platform }
  | { type: 'reload'; platform: Platform }
  | { type: 'retryClaim'; platform: Platform; dropId: string; drop: string; game: string }
  | { type: 'inventory'; platform: Platform }
  | { type: 'link'; platform: Platform; game: string; url: string | undefined }
  | { type: 'move'; platform: Platform; campaignId: string; above: string }
  | { type: 'skip'; platform: Platform; campaignId: string }
  | { type: 'checks'; platform: Platform; issueId: string }
  | { type: 'download' }
  | { type: 'skipUpdate' }
  | { type: 'install' }
  | { type: 'notes' }
  | { type: 'newGames' }
  | { type: 'group'; game: string }
  | { type: 'notSet'; game: string }
  | { type: 'none' }

export interface NoticeButton {
  label: string
  tone?: 'fix' | 'ghost' | 'go'
  action: NoticeAction
  busy?: boolean
  /** Opens the list of groups inside the notification. */
  menu?: boolean
}

export type Dismissal = readonly number[] | string

export interface Notice {
  key: string
  kind: NoticeKind
  icon: IconName
  color: string
  title: string
  detail?: string
  marks: Platform[]
  /** Set where there is an ×: what was seen, so it stays away until this changes. */
  dismiss?: Dismissal
  buttons: NoticeButton[]
  covers?: { game: string; url: string | undefined }[]
  more?: number
  /** Download progress, 0 to 100. */
  progress?: number
  /** The whole row opens New games. */
  opensNewGames?: boolean
  /** When it came up: the newest of a kind is first. */
  at: number
}

/** A claim the user asked to try again. */
export interface Retry {
  phase: 'work' | 'ok' | 'again'
  platform: Platform
  dropId: string
  drop: string
  game: string
  /** When it got this way. */
  at: number
}

export interface Memory {
  /** When a notification was first seen. */
  seenAt: (key: string) => number
  dismissed: Readonly<Record<string, Dismissal>>
  retries: Readonly<Record<string, Retry>>
  /** When the New games page was last opened. */
  newGamesOpened: number
}

export interface NoticeInput {
  sources: readonly PlatformState[]
  lists: Lists
  updates: UpdateView | undefined
  updateMode: SettingsView['updates']['mode']
  issues: Record<Platform, ApiIssuesView | undefined>
  /** The new games still to sort, newest first. */
  toSort: readonly NewGame[]
  memory: Memory
  now: number
}

/** How long a finished claim or link stays. */
export const DONE_MS = 5000
const LAST_DAY_MS = 6 * 60 * 60_000
const PROBLEM_GONE_MS = 7 * 86_400_000
const COVERS = 7

const time = (at: number): string =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

/** A dismissed warning comes back once its numbers have moved by more than the clock does. */
const TOLERANCE = [2, 5]

export function stillDismissed(kind: NoticeKind, was: Dismissal, now: Dismissal): boolean {
  if (typeof was === 'string' || typeof now === 'string') return was === now
  // New games: nothing newer than what was dismissed.
  if (kind === 'newGames') return now[0]! <= was[0]!
  return now.every((n, i) => Math.abs(n - was[i]!) <= (TOLERANCE[i] ?? 0))
}

export const retryKey = (platform: Platform, dropId: string): string =>
  `claim:${platform}:${dropId}`

function platformNotices(state: PlatformState, input: NoticeInput): Notice[] {
  const { platform, miner, auth } = state
  const { memory, now, lists } = input
  const { name } = PLATFORM_INFO[platform]
  const out: Notice[] = []
  // Signing in again after it ran out, the notification stays until that worked.
  const expired = state.expired || (auth?.status === 'signingIn' && !!miner?.campaigns.length)
  if (expired) {
    const key = `expired:${platform}`
    out.push({
      key,
      kind: 'expired',
      icon: 'logIn',
      color: 'var(--warning-text)',
      title: t.expiredTitle(name),
      detail: t.expiredDetail(name),
      marks: [platform],
      buttons: [{ label: t.signIn, tone: 'fix', action: { type: 'signIn', platform } }],
      at: memory.seenAt(key)
    })
  }
  if (!state.present || !miner) return out
  if (miner.problem && !expired) {
    out.push({
      key: `problem:${platform}`,
      kind: 'problem',
      icon: 'warn',
      color: 'var(--error)',
      title: t.problemTitle(name),
      detail: t.problemDetail(name),
      marks: [platform],
      buttons: [{ label: t.tryNow, action: { type: 'reload', platform } }],
      at: Date.parse(miner.problem.since)
    })
  }
  out.push(...claimNotices(platform, miner, input))
  out.push(...linkNotices(platform, miner, lists, memory, now))
  out.push(...warningNotices(platform, miner, lists, memory, now))
  return out
}

function claimNotices(platform: Platform, miner: MinerView, input: NoticeInput): Notice[] {
  const { memory, now } = input
  const { name } = PLATFORM_INFO[platform]
  const base = { kind: 'claim' as const, marks: [platform] }
  const out: Notice[] = []
  const listed = new Set<string>()
  for (const campaign of miner.campaigns) {
    if (campaign.claimUntil && Date.parse(campaign.claimUntil) <= now) continue
    for (const drop of campaign.drops) {
      if (!drop.claimFailed || drop.claimed) continue
      const key = retryKey(platform, drop.id)
      listed.add(key)
      const retry = memory.retries[key]
      if (retry?.phase === 'ok') continue
      const action: NoticeAction = {
        type: 'retryClaim',
        platform,
        dropId: drop.id,
        drop: drop.name,
        game: campaign.game
      }
      const again = retry?.phase === 'again'
      const failedAt = again ? retry.at : Date.parse(drop.claimFailed.at)
      out.push({
        ...base,
        key,
        icon: 'x',
        color: 'var(--error)',
        title: again ? t.againTitle(drop.name) : t.claimTitle(drop.name),
        detail: again
          ? t.againDetail(name, time(failedAt))
          : t.claimDetail(campaign.game, time(failedAt)),
        buttons:
          retry?.phase === 'work'
            ? [{ label: t.trying, busy: true, action: { type: 'none' } }]
            : [
                { label: t.tryAgain, action },
                ...(again
                  ? [
                      {
                        label: t.openInventory(name),
                        tone: 'ghost' as const,
                        action: { type: 'inventory' as const, platform }
                      }
                    ]
                  : [])
              ],
        at: Date.parse(drop.claimFailed.at)
      })
    }
  }
  // The green line stays its 5 seconds, though the drop no longer says it failed.
  for (const [key, retry] of Object.entries(memory.retries)) {
    if (retry.platform !== platform || retry.phase !== 'ok' || now - retry.at >= DONE_MS) continue
    out.push({
      ...base,
      key,
      icon: 'check',
      color: 'var(--success)',
      title: t.claimedTitle(retry.drop),
      detail: retry.game,
      dismiss: String(retry.at),
      buttons: [],
      at: retry.at
    })
  }
  return out
}

function linkNotices(
  platform: Platform,
  miner: MinerView,
  lists: Lists,
  memory: Memory,
  now: number
): Notice[] {
  const out: Notice[] = []
  const covered = new Set<string>()
  const checkOf = (game: string) => miner.linkChecks?.find((c) => gameKey(c.game) === gameKey(game))
  for (const { campaign, drops, claimUntil } of owed(miner, now)) {
    if (isNeverLinked(lists, campaign.game, platform)) continue
    // Just linked: the green line below says so.
    if (checkOf(campaign.game)?.state === 'linked') continue
    const until = Date.parse(claimUntil)
    const last = until - now <= LAST_DAY_MS
    // The first reminder waits until nothing more can be earned.
    const earnable = campaign.drops.some((d) => !d.claimed && !d.awaitsConnection)
    if (!last && earnable && Date.parse(campaign.endsAt) > now) continue
    const key = `${last ? 'linkLast' : 'link'}:${platform}:${campaign.id}`
    const checking = checkOf(campaign.game)?.state === 'checking'
    covered.add(gameKey(campaign.game))
    const when =
      new Date(until).toDateString() === new Date(now).toDateString() && last
        ? t.today(time(until))
        : clockTime(until, now)
    out.push({
      key,
      kind: last ? 'linkLast' : 'link',
      icon: last ? 'clock' : 'link',
      color: 'var(--warning-text)',
      title: checking
        ? t.checkingTitle(campaign.game)
        : last
          ? t.lastTitle(drops.length, campaign.game)
          : t.readyTitle(drops.length, campaign.game),
      detail: checking
        ? t.checkingDetail
        : last
          ? t.lastDetail(when, drops.length)
          : t.readyDetail(when, drops.length),
      marks: [platform],
      buttons: [
        checking
          ? { label: t.checking, busy: true, action: { type: 'none' } }
          : {
              label: t.linkAccount,
              tone: 'fix',
              action: { type: 'link', platform, game: campaign.game, url: campaign.linkUrl }
            }
      ],
      at: memory.seenAt(key)
    })
  }
  for (const check of miner.linkChecks ?? []) {
    if (check.state !== 'linked' || !check.claiming) continue
    const done = (check.claimed ?? 0) >= check.claiming
    // The same place as the reminder it takes over from.
    const base = { kind: 'link' as const, marks: [platform], buttons: [] }
    if (!done) {
      if (covered.has(gameKey(check.game))) continue
      const key = `linking:${platform}:${gameKey(check.game)}`
      out.push({
        ...base,
        key,
        icon: 'link',
        color: 'var(--warning-text)',
        title: t.checkingTitle(check.game),
        detail: t.checkingDetail,
        buttons: [{ label: t.checking, busy: true, action: { type: 'none' } }],
        at: memory.seenAt(key)
      })
      continue
    }
    const key = `linked:${platform}:${gameKey(check.game)}:${check.startedAt}`
    const since = memory.seenAt(key)
    if (now - since >= DONE_MS || !check.claimed) continue
    out.push({
      ...base,
      key,
      icon: 'check',
      color: 'var(--success)',
      title: t.linkedTitle(check.claimed, check.game),
      detail: t.linkedDetail,
      dismiss: key,
      at: since
    })
  }
  return out
}

/** Only games in priority groups: the others say Won't finish in gray on Drops. */
function warningNotices(
  platform: Platform,
  miner: MinerView,
  lists: Lists,
  memory: Memory,
  now: number
): Notice[] {
  const byId = new Map(miner.campaigns.map((c) => [c.id, c]))
  const need = miner.queue?.currentNeedMinutes ?? 0
  return (miner.queue?.pieces ?? []).flatMap((piece) =>
    piece.entries.flatMap((entry): Notice[] => {
      const campaign = byId.get(entry.campaignId)
      if (!entry.warning || !campaign) return []
      const place = placeOf(lists, campaign.game)
      if (place === NOT_SET || place === EXCLUDED) return []
      const ends = minutesUntil(campaign.endsAt, now)
      if (ends <= 0) return []
      const { moveAbove, savedAtTop } = entry.warning
      const base = { icon: 'warn' as const, color: 'var(--warning)', marks: [platform] }
      if (!savedAtTop) {
        const of = campaign.drops.filter((d) => !d.claimed).length
        // The queue counts them; its own estimate only where it says nothing.
        const fits = entry.warning.dropsIfFirst ?? dropsThatFit(campaign, Math.max(0, ends - need))
        const key = `cant:${platform}:${campaign.id}`
        return [
          {
            ...base,
            key,
            kind: 'cantFinish',
            title: t.cantTitle(campaign.game),
            detail: fits > 0 ? t.cantDetail(fits, of) : t.cantAny,
            dismiss: [fits, of],
            buttons: [
              {
                label: t.skipCampaign,
                action: { type: 'skip', platform, campaignId: campaign.id }
              }
            ],
            at: memory.seenAt(key)
          }
        ]
      }
      const after = Math.max(0, ends - (entry.startsInMinutes ?? 0))
      const key = `wont:${platform}:${campaign.id}`
      return [
        {
          ...base,
          key,
          kind: 'wontFinish',
          title: t.wontTitle(campaign.game),
          detail: t.wontDetail(entry.needMinutes, after),
          dismiss: [entry.needMinutes, after],
          buttons: moveAbove
            ? [
                {
                  label: t.moveAbove(moveAbove.game),
                  tone: 'fix',
                  action: {
                    type: 'move',
                    platform,
                    campaignId: campaign.id,
                    above: moveAbove.campaignId
                  }
                }
              ]
            : [],
          at: memory.seenAt(key)
        }
      ]
    })
  )
}

function changedNotices(input: NoticeInput): Notice[] {
  return input.sources.flatMap(({ platform, present }): Notice[] => {
    if (!present) return []
    const recent = (input.issues[platform]?.issues ?? []).filter(
      (i) => i.severity !== 'info' && input.now - Date.parse(i.lastAt) < PROBLEM_GONE_MS
    )
    const newest = [...recent].sort((a, b) => b.firstAt.localeCompare(a.firstAt))[0]
    if (!newest) return []
    return [
      {
        key: `changed:${platform}`,
        kind: 'changed',
        icon: 'activity',
        color: 'var(--warning-text)',
        title: t.changedTitle(PLATFORM_INFO[platform].name),
        detail: t.changedDetail,
        marks: [platform],
        dismiss: recent
          .map((i) => i.id)
          .sort()
          .join(),
        buttons: [
          { label: t.seeChanged, action: { type: 'checks', platform, issueId: newest.id } }
        ],
        at: Date.parse(newest.firstAt)
      }
    ]
  })
}

function updateNotices({ updates, updateMode, memory }: NoticeInput): Notice[] {
  if (!updates?.version || updates.skipped) return []
  const { status, version, failedAt } = updates
  // Installing by itself, the app only says when it's done, or couldn't.
  const quiet = updateMode === 'auto'
  const failed = status === 'error' && failedAt === 'download'
  const shown =
    status === 'ready' ||
    failed ||
    (!quiet && (status === 'downloading' || (status === 'available' && !updates.dismissed)))
  if (!shown) return []
  const notes: NoticeButton = { label: t.whatsNew, tone: 'ghost', action: { type: 'notes' } }
  const base = {
    key: 'update',
    kind: 'update' as const,
    icon: 'download' as const,
    color: 'var(--accent-text)',
    marks: [],
    buttons: [] as NoticeButton[],
    at: memory.seenAt(`update:${version}:${status}`)
  }
  if (status === 'downloading') {
    return [{ ...base, title: t.downloading(version), progress: Math.round(updates.percent ?? 0) }]
  }
  if (status === 'ready') {
    return [
      {
        ...base,
        color: 'var(--success-text)',
        title: t.readyUpdate,
        detail: t.readyUpdateDetail(version),
        buttons: [{ label: t.restart, tone: 'go', action: { type: 'install' } }, notes]
      }
    ]
  }
  if (failed) {
    return [
      {
        ...base,
        icon: 'x',
        color: 'var(--error)',
        title: t.failedUpdate(version),
        detail: updates.error ?? t.dropped,
        buttons: [{ label: t.tryAgain, action: { type: 'download' } }]
      }
    ]
  }
  return [
    {
      ...base,
      title: t.updateTitle,
      detail: t.updateDetail(version),
      // Dismissing goes through main (updates:dismiss).
      dismiss: version,
      buttons: [
        { label: t.download, action: { type: 'download' } },
        notes,
        { label: t.skip, tone: 'ghost', action: { type: 'skipUpdate' } }
      ]
    }
  ]
}

/** One notification for all the new games since the page was last opened. */
function newGameNotices({ toSort, lists, sources, memory }: NoticeInput): Notice[] {
  const games = toSort.filter((g) => Date.parse(g.since) > memory.newGamesOpened)
  const [first] = games
  if (!first) return []
  const coverOf = (game: NewGame): { game: string; url: string | undefined } => {
    const campaign = game.campaigns[0]
    const miner = sources.find((s) => s.platform === campaign?.platform)?.miner
    const url = campaign && miner ? boxArtOf(miner, campaign) : campaign?.boxArtUrl
    return { game: game.game, url }
  }
  const base = {
    key: 'newGames',
    kind: 'newGames' as const,
    icon: 'spark' as const,
    color: 'var(--accent-text)',
    covers: games.slice(0, COVERS).map(coverOf),
    ...(games.length > COVERS ? { more: games.length - COVERS } : {}),
    dismiss: [Date.parse(first.since)],
    opensNewGames: true,
    at: Date.parse(first.since)
  }
  if (games.length > 1) {
    return [
      {
        ...base,
        title: t.newMany(games.length),
        detail: t.newNames(games.map((g) => g.game)),
        marks: [],
        buttons: [{ label: t.sortThem, action: { type: 'newGames' } }]
      }
    ]
  }
  const campaign: CampaignView | undefined = first.campaigns[0]
  return [
    {
      ...base,
      title: t.newOne(first.game),
      ...(campaign
        ? {
            detail: t.newOneDetail(
              campaign.name,
              campaign.drops.length,
              Math.max(0, ...campaign.drops.map((d) => d.requiredMinutes))
            )
          }
        : {}),
      marks: first.platforms,
      buttons: [
        ...(lists.groups.length > 0
          ? [
              {
                label: t.addToGroup,
                menu: true,
                action: { type: 'group' as const, game: first.game }
              }
            ]
          : []),
        { label: t.leaveNotSet, tone: 'ghost', action: { type: 'notSet', game: first.game } }
      ]
    }
  ]
}

export function buildNotices(input: NoticeInput): Notice[] {
  const all = [
    ...input.sources.flatMap((state) => platformNotices(state, input)),
    ...changedNotices(input),
    ...updateNotices(input),
    ...newGameNotices(input)
  ]
  return all
    .filter((n) => {
      const was = input.memory.dismissed[n.key]
      return was === undefined || n.dismiss === undefined || !stillDismissed(n.kind, was, n.dismiss)
    })
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.at - a.at)
}
