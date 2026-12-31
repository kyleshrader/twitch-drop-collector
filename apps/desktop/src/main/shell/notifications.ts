// Desktop notifications (SPEC "Desktop notifications", TEXT "Desktop notifications"): at most one
// for each event, none while the app's window is in front, none at all with Notifications off.
// New games never get one. What was said about links is remembered over restarts.
import type { AuthStateView, MinerView } from '@tdc/ipc-contract'
import type { Clock, Logger } from '@tdc/kernel'
import { z } from 'zod'
import { PLATFORM_NAMES, type PlatformKey } from './platform-state'

/** Claims this close together are one notification. */
export const CLAIM_WINDOW_MS = 60_000
/** The last reminder goes this long before the last moment to link. */
export const LAST_REMINDER_MS = 6 * 60 * 60 * 1000
/** Reminders are checked this often too: the last one is due without anything changing. */
export const CHECK_EVERY_MS = 60_000
const FORGET_AFTER_MS = 7 * 24 * 60 * 60 * 1000

export interface Note {
  title: string
  body: string
  /** The one button. Where the system draws none, the notification itself still works. */
  action?: { label: string; run: () => void }
  onClick?: () => void
}

export interface NoteActions {
  openDrops(): void
  openLinkToClaim(): void
  openUpdateNotes(): void
  linkAccount(platform: PlatformKey, game: string, url: string | undefined): void
  signIn(platform: PlatformKey): void
  restartToInstall(): void
  downloadUpdate(): void
}

export interface Claim {
  gameName: string
  dropName: string
  rewards: string[]
}

export interface Notifications {
  claimed(platform: PlatformKey, claim: Claim): void
  auth(platform: PlatformKey, state: AuthStateView): void
  miner(platform: PlatformKey, view: MinerView): void
  update(news: { kind: 'available' | 'ready'; version: string; current: string }): void
  /** Reads what was already said. Link reminders wait for this. */
  load(): Promise<void>
  stop(): void
}

const Saved = z.object({
  links: z.record(
    z.string(),
    z.object({ first: z.boolean(), last: z.boolean(), claimUntil: z.string() })
  )
})
type Sent = z.infer<typeof Saved>['links']

export interface OwedCampaign {
  campaignId: string
  game: string
  url: string | undefined
  drops: number
  claimUntil: number
  /** Nothing more to earn in this game's campaigns, so the first reminder is due. */
  done: boolean
}

/** Finished drops waiting for a game account to be linked. */
export function owedCampaigns(
  view: MinerView,
  never: ReadonlySet<string>,
  now: number
): OwedCampaign[] {
  const open = view.campaigns.filter((c) => !c.linked && !c.linkUnknown && !c.archived)
  const earning = new Set(
    open
      .filter((c) => c.state === 'active' && c.drops.some((d) => !d.claimed && !d.awaitsConnection))
      .map((c) => c.game)
  )
  return open.flatMap((c) => {
    const drops = c.drops.filter((d) => !d.claimed && d.awaitsConnection).length
    const claimUntil = Date.parse(c.claimUntil ?? '')
    if (!drops || !(claimUntil > now) || never.has(c.game)) return []
    return [
      {
        campaignId: c.id,
        game: c.game,
        url: c.linkUrl,
        drops,
        claimUntil,
        done: !earning.has(c.game)
      }
    ]
  })
}

const time = (date: Date): string =>
  date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ')

const sameDay = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString()

/** "9:00 PM today", "Wed 6:00 PM", "Sat, Jan 9". */
export function linkBy(at: Date, now: Date): string {
  if (sameDay(at, now)) return `${time(at)} today`
  const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)
  if (at < week) return `${at.toLocaleDateString('en-US', { weekday: 'short' })} ${time(at)}`
  return at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

const dropsWord = (n: number): string => (n === 1 ? '1 drop' : `${n} drops`)

export function createNotifications(deps: {
  show: (note: Note) => void
  /** Whether the app's window is in front. */
  inFront: () => boolean
  enabled: () => boolean
  /** Games the user said never to link on a platform. */
  never: (platform: PlatformKey) => ReadonlySet<string>
  actions: NoteActions
  store: { read(): Promise<unknown>; write(data: unknown): Promise<void> }
  clock: Clock
  logger: Logger
}): Notifications {
  const { actions, clock, logger } = deps
  let sent: Sent = {}
  let loaded = false
  let claims: { platform: PlatformKey; claim: Claim }[] = []
  let claimTimer: ReturnType<typeof setTimeout> | undefined
  const views = new Map<PlatformKey, MinerView>()
  const expired = new Map<PlatformKey, boolean>()
  const problems = new Map<PlatformKey, string>()

  const show = (note: Note): void => {
    if (!deps.enabled() || deps.inFront()) return
    try {
      deps.show(note)
    } catch (error) {
      logger.warn('Showing a notification failed', { error })
    }
  }

  const flushClaims = (): void => {
    claimTimer = undefined
    const batch = claims
    claims = []
    const first = batch[0]
    if (!first) return
    const where = ({ platform, claim }: (typeof batch)[number]): string =>
      `${claim.gameName} on ${PLATFORM_NAMES[platform]}`
    const one = batch.every((b) => where(b) === where(first))
    const item = first.claim.rewards.join(', ') || first.claim.dropName
    show({
      title: batch.length === 1 ? `Claimed ${item}` : `Claimed ${batch.length} drops`,
      body: one ? where(first) : '',
      onClick: actions.openDrops
    })
  }

  const remind = (platform: PlatformKey): void => {
    const view = views.get(platform)
    if (!view || !loaded) return
    const now = clock.now()
    const at = now.getTime()
    const games = new Map<string, OwedCampaign[]>()
    for (const owed of owedCampaigns(view, deps.never(platform), at)) {
      games.set(owed.game, [...(games.get(owed.game) ?? []), owed])
    }
    let changed = false
    for (const [game, owed] of games) {
      const key = (c: OwedCampaign): string => `${platform}:${c.campaignId}`
      const late = owed.filter((c) => c.claimUntil - at <= LAST_REMINDER_MS && !sent[key(c)]?.last)
      // Too close for both: only the last one goes.
      const early = owed.filter(
        (c) => c.done && !sent[key(c)]?.first && c.claimUntil - at > LAST_REMINDER_MS
      )
      const due = late.length ? late : early
      if (!due.length) continue
      for (const c of due) {
        sent[key(c)] = {
          first: true,
          last: late.length > 0,
          claimUntil: new Date(c.claimUntil).toISOString()
        }
      }
      changed = true
      const count = due.reduce((n, c) => n + c.drops, 0)
      const until = new Date(Math.min(...due.map((c) => c.claimUntil)))
      const url = due.find((c) => c.url)?.url
      const when = linkBy(until, now)
      show({
        title: late.length
          ? `Last day for ${dropsWord(count)} in ${game}`
          : `${dropsWord(count)} ${count === 1 ? 'is' : 'are'} ready in ${game}`,
        body: late.length
          ? `${count === 1 ? 'It’s' : 'They’re'} lost if you don’t link by ${when}`
          : `Link your account by ${when} to claim ${count === 1 ? 'it' : 'them'}`,
        action: { label: 'Link account', run: () => actions.linkAccount(platform, game, url) },
        onClick: actions.openLinkToClaim
      })
    }
    if (!changed) return
    for (const [key, entry] of Object.entries(sent)) {
      if (Date.parse(entry.claimUntil) + FORGET_AFTER_MS < at) delete sent[key]
    }
    deps.store
      .write({ links: sent })
      .catch((error: unknown) => logger.warn('Saving the reminders failed', { error }))
  }

  const timer = setInterval(() => {
    for (const platform of views.keys()) remind(platform)
  }, CHECK_EVERY_MS)
  timer.unref?.()

  return {
    claimed(platform, claim) {
      claims.push({ platform, claim })
      claimTimer ??= setTimeout(flushClaims, CLAIM_WINDOW_MS)
    },
    auth(platform, state) {
      const now = state.status === 'signedOut' && state.reason === 'expired'
      const was = expired.get(platform) ?? false
      // Signing in again, or trying to, is what ends an expiry.
      if (state.status === 'signedIn') expired.set(platform, false)
      if (!now || was) return
      expired.set(platform, true)
      const name = PLATFORM_NAMES[platform]
      show({
        title: `Your ${name} session expired`,
        body: `Collecting on ${name} stops until you sign in`,
        action: { label: 'Sign in', run: () => actions.signIn(platform) },
        onClick: actions.openDrops
      })
    },
    miner(platform, view) {
      views.set(platform, view)
      const since = view.problem?.since
      if (since && problems.get(platform) !== since) {
        const name = PLATFORM_NAMES[platform]
        show({
          title: `Collecting on ${name} hit a problem`,
          body: `${name} isn’t answering. Trying again every minute`,
          onClick: actions.openDrops
        })
      }
      if (since) problems.set(platform, since)
      remind(platform)
    },
    update({ kind, version, current }) {
      show(
        kind === 'ready'
          ? {
              title: `${version} is ready to install`,
              body: 'It installs when you quit',
              action: { label: 'Restart now', run: actions.restartToInstall },
              onClick: actions.openUpdateNotes
            }
          : {
              title: `${version} is available`,
              body: `You have ${current}`,
              action: { label: 'Download', run: actions.downloadUpdate },
              onClick: actions.openUpdateNotes
            }
      )
    },
    async load() {
      try {
        const saved = Saved.safeParse(await deps.store.read())
        if (saved.success) sent = { ...saved.data.links, ...sent }
      } catch (error) {
        logger.warn('Reading the reminders failed', { error })
      }
      loaded = true
      for (const platform of views.keys()) remind(platform)
    },
    stop() {
      clearInterval(timer)
      clearTimeout(claimTimer)
    }
  }
}
