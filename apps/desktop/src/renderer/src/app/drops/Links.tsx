// Link to claim and Link accounts (the design's App-Links): a row per game and platform, because
// one link covers all of a game's campaigns there.
import { gameKey, type LinkCheckView, type SettingsView } from '@tdc/ipc-contract'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLists, useSettingsPatch, useStoredFlag } from '../data'
import { ago, clockTime, hoursMinutes } from '../format'
import { useLinkAccount, useNeverLink } from '../linking'
import { NOT_SET, putGame, setCollectedOn } from '../lists'
import { PLATFORM_INFO, type PlatformChoice } from '../platform'
import { navigate, routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { DropArt } from '../ui/DropArt'
import { Icon, type IconName } from '../ui/Icon'
import { MenuItem, MenuRule } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import { Spinner } from '../ui/Spinner'
import ui from '../ui/ui.module.css'
import { boxArtOf } from './art'
import { SHOW_LINKS } from './jumps'
import styles from './Links.module.css'
import { listStrings as t } from './lists-strings'
import {
  linkGroupsOf,
  sidesOf,
  stoppedOf,
  type ClaimEntry,
  type LinkEntry,
  type LinkGroups
} from './model'
import { includePatch } from './queue-actions'
import { endsText, linkByText, startsIn } from './text'

export interface LinksProps {
  sources: readonly PlatformState[]
  settings: SettingsView
  now: number
  /** The platforms Up next's filter shows. */
  filter?: PlatformChoice
}

/** How long a linked game stays before its row leaves. */
const LEAVE_MS = 5000
function useGroups({ sources, settings, now, filter = 'both' }: LinksProps): LinkGroups {
  return useMemo(() => {
    const paused = { twitch: settings.queue.paused, kick: settings.kickQueue.paused }
    const sides = sidesOf(sources, paused).filter((s) => filter === 'both' || s.platform === filter)
    return linkGroupsOf(sides, settings.lists, now)
  }, [sources, settings, now, filter])
}

/**
 * The rows to draw: one that has just been linked drops out of the data at once, but stays for a
 * few seconds, saying so.
 */
function useLeaving<T extends LinkEntry>(
  rows: readonly T[],
  sources: readonly PlatformState[]
): { row: T; check: LinkCheckView | undefined }[] {
  const checks = new Map<string, LinkCheckView>(
    sources.flatMap((s) =>
      (s.miner?.linkChecks ?? []).map((c): [string, LinkCheckView] => [
        `${s.platform}:${gameKey(c.game)}`,
        c
      ])
    )
  )
  const linked = [...checks].filter(([, c]) => c.state === 'linked').map(([key]) => key)

  const [memory, setMemory] = useState<{ rows: readonly T[]; kept: readonly T[] }>({
    rows,
    kept: rows
  })
  if (memory.rows !== rows) {
    const current = new Set(rows.map((r) => r.key))
    const kept = [...rows]
    memory.kept.forEach((old, at) => {
      if (!current.has(old.key) && linked.includes(old.key)) kept.splice(at, 0, old)
    })
    setMemory({ rows, kept })
  }

  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  const timers = useRef(new Map<string, number>())
  const keys = linked.join('\n')
  useEffect(() => {
    const now = keys ? keys.split('\n') : []
    for (const key of now) {
      if (timers.current.has(key)) continue
      timers.current.set(
        key,
        window.setTimeout(() => setGone((was) => new Set([...was, key])), LEAVE_MS)
      )
    }
    for (const [key, timer] of timers.current) {
      if (now.includes(key)) continue
      window.clearTimeout(timer)
      timers.current.delete(key)
      setGone((was) => new Set([...was].filter((k) => k !== key)))
    }
  }, [keys])
  useEffect(() => {
    const all = timers.current
    return () => {
      all.forEach((timer) => window.clearTimeout(timer))
      all.clear()
    }
  }, [])

  // One no longer in the data is shown only while its check still says it was linked.
  const current = new Set(rows.map((r) => r.key))
  return memory.kept
    .filter((r) => (linked.includes(r.key) ? !gone.has(r.key) : current.has(r.key)))
    .map((row) => ({ row, check: checks.get(row.key) }))
}

interface Status {
  icon: IconName | undefined
  spin: boolean
  line: string
  under: string
  tone: 'ok' | 'muted'
}

/** What the last press of Link account has come to. */
function statusOf(
  check: LinkCheckView | undefined,
  owed: number | undefined,
  now: number
): Status | undefined {
  if (!check) return undefined
  if (check.state === 'checking') {
    return { icon: undefined, spin: true, line: t.checking, under: t.takesAWhile, tone: 'muted' }
  }
  if (check.state === 'notYet') {
    const at = check.checkedAt ?? check.startedAt
    return {
      icon: 'clock',
      spin: false,
      line: t.notYet,
      under: t.checked(ago(at, now)),
      tone: 'muted'
    }
  }
  const claiming = check.claiming ?? owed
  return {
    icon: 'check',
    spin: false,
    line: t.linked,
    under: claiming ? t.claiming(claiming) : t.canClaim,
    tone: 'ok'
  }
}

const cover = (e: LinkEntry, width: number, height: number): ReactNode => (
  <Cover game={e.game} url={boxArtOf(e.miner, e.campaign)} width={width} height={height} />
)

const gameLink = (e: LinkEntry, className: string | undefined): ReactNode => (
  <a
    className={`${styles['name']} ${className ?? ''}`}
    href={routeHref({ page: 'library', gameId: `name:${e.game}` })}
    title={e.game}
  >
    {e.game}
  </a>
)

const title = (e: LinkEntry, className?: string): ReactNode => (
  <div className={styles['title']}>
    <PlatformMark platform={e.platform} />
    {gameLink(e, className)}
  </div>
)

function Menu({ entry }: { entry: LinkEntry }): ReactNode {
  const { never } = useNeverLink()
  return (
    <Popover
      label={t.menu(entry.game)}
      tooltip
      align="end"
      width={236}
      buttonClass={ui['iconButton']}
      button={<Icon name="dots" size={16} stroke={3} />}
    >
      {(close) => (
        <>
          <MenuItem
            icon="gift"
            onClick={() => {
              close()
              navigate({ page: 'library', gameId: `name:${entry.game}` })
            }}
          >
            {t.openPage}
          </MenuItem>
          <MenuRule />
          <MenuItem
            icon="ban"
            onClick={() => {
              close()
              never(entry.game, entry.platform)
            }}
          >
            {t.neverLink}
          </MenuItem>
        </>
      )}
    </Popover>
  )
}

/** The button that opens the game's site; none while it's being looked for, or found. */
function LinkButton(props: {
  entry: LinkEntry
  check: LinkCheckView | undefined
  variant?: 'fix' | 'ghost' | undefined
  short?: boolean
}): ReactNode {
  const { entry, check, variant, short } = props
  const link = useLinkAccount()
  if (check && check.state !== 'notYet') return null
  const again = check?.state === 'notYet'
  return (
    <Button
      {...(variant && !(again && variant === 'fix') ? { variant } : {})}
      className={short ? styles['short'] : variant === 'fix' ? styles['tall'] : undefined}
      title={t.linkTip}
      aria-label={short ? t.linkAccountFor(entry.game) : undefined}
      onClick={() => link(entry.game, entry.platform, entry.url)}
    >
      {again ? t.checkAgain : short ? t.link : t.linkAccount}
      {!again && <Icon name="external" size={13} />}
    </Button>
  )
}

const statusIcon = (s: Status, color?: string): ReactNode =>
  s.spin ? (
    <Spinner style={{ color: 'var(--text-muted)' }} />
  ) : (
    s.icon && (
      <Icon
        name={s.icon}
        size={15}
        style={{
          color: color ?? (s.tone === 'ok' ? 'var(--success-text)' : 'var(--text-muted)')
        }}
      />
    )
  )

function ClaimRow(props: {
  entry: ClaimEntry
  check: LinkCheckView | undefined
  now: number
}): ReactNode {
  const { entry, check, now } = props
  const left = (entry.until - now) / 60_000
  // Amber in the last two days; the time left too in the last 12 hours.
  const calm = left > 2880
  const soon = left <= 720
  const status = statusOf(check, entry.drops.length, now)
  const linked = check?.state === 'linked'
  return (
    <article
      className={`${styles['claim']} ${linked || calm ? '' : styles['urgent']}`}
      data-key-card
      data-testid="claim-row"
      data-target={entry.campaign.id}
      aria-label={`${entry.game}, ${PLATFORM_INFO[entry.platform].name}`}
    >
      {cover(entry, 37, 49)}
      <div className={styles['claimName']}>
        {title(entry, styles['claimGame'])}
        <div className={styles['earned']}>{t.earned(entry.campaign.name, entry.drops.length)}</div>
      </div>
      <div className={styles['claimPics']}>
        {entry.drops.slice(0, 6).map((d) => (
          <span
            key={d.id}
            className={`${styles['pic']} ${styles['owed']}`}
            role="img"
            aria-label={d.name}
            title={d.name}
          >
            <DropArt url={d.imageUrl} size="tile" />
            <span className={styles['badge']}>
              <Icon name="link" size={8} stroke={3.2} />
            </span>
          </span>
        ))}
      </div>
      <div className={styles['claimStatus']} role="status">
        <div className={styles['statusLine']}>
          {status ? (
            statusIcon(status)
          ) : (
            <Icon
              name="clock"
              size={15}
              style={{ color: calm ? 'var(--text-muted)' : 'var(--warning)' }}
            />
          )}
          <span className={styles['cut']}>
            {status ? status.line : t.linkBy(linkByText(entry.until, now))}
          </span>
        </div>
        <div className={`${styles['statusUnder']} ${!status && soon ? styles['warn'] : ''}`}>
          {status ? status.under : t.timeLeft(startsIn(Math.max(0, left)))}
        </div>
      </div>
      <span className={styles['claimButton']}>
        <LinkButton entry={entry} check={check} variant={calm ? undefined : 'fix'} />
      </span>
      <Menu entry={entry} />
    </article>
  )
}

export function LinkToClaim(props: LinksProps): ReactNode {
  const groups = useGroups(props)
  const rows = useLeaving(groups.claims, props.sources)
  if (rows.length === 0) return null
  return (
    <section aria-labelledby="l-claim" data-target="link-to-claim">
      <div className={`${ui['heading']} ${styles['heading']}`} style={{ marginBottom: 6 }}>
        <h2>
          <span id="l-claim">{t.linkToClaim}</span>
          <span className={ui['count']}>{rows.length}</span>
        </h2>
        <span className={styles['note']}>{t.linkToClaimNote}</span>
      </div>
      <div className={styles['stack']} data-keys="cards">
        {rows.map(({ row, check }) => (
          <ClaimRow key={row.key} entry={row} check={check} now={props.now} />
        ))}
      </div>
    </section>
  )
}

type RestKind = 'now' | 'stuck' | 'next' | 'unsure'
type Rest = LinkEntry & { kind: RestKind; live?: boolean }

function WideRow(props: { entry: Rest; check: LinkCheckView | undefined; now: number }): ReactNode {
  const { entry, check, now } = props
  const status = statusOf(check, undefined, now)
  const ends = (Date.parse(entry.campaign.endsAt) - now) / 60_000
  const progress = (entry.live ? t.collectingOf : t.partlyOf)(
    hoursMinutes(entry.watched),
    hoursMinutes(entry.total)
  )
  return (
    <article className={styles['wide']} data-key-card data-testid="link-row">
      {cover(entry, 33, 44)}
      <div className={styles['wideName']}>
        {title(entry)}
        <div className={styles['ends']}>{t.endsIn(endsText(Math.max(0, ends)))}</div>
      </div>
      <div className={styles['wideStatus']}>
        {!status && entry.kind === 'now' ? (
          <>
            <div className={`${styles['cut']} ${styles['num']}`}>{progress}</div>
            <div className={styles['bar']}>
              <b
                style={{
                  width: `${entry.total ? (entry.watched / entry.total) * 100 : 0}%`,
                  background: entry.live ? 'var(--accent)' : 'var(--text-muted)'
                }}
              />
            </div>
          </>
        ) : (
          <div className={styles['statusRow']} role="status">
            {status ? statusIcon(status) : <Icon name="lock" size={15} />}
            <span>{status ? status.line : t.noCount}</span>
          </div>
        )}
      </div>
      <div className={styles['widePics']}>
        {entry.drops.slice(0, 6).map((d) => (
          <span key={d.id} className={styles['pic']} role="img" aria-label={d.name} title={d.name}>
            <DropArt url={d.imageUrl} size="tile" />
          </span>
        ))}
      </div>
      <LinkButton entry={entry} check={check} />
      <Menu entry={entry} />
    </article>
  )
}

/** When it starts, or why that isn't known. */
function tileLine(entry: Rest, now: number): string {
  const n = entry.drops.length
  const unsure = entry.kind === 'unsure'
  const { miner, platform } = entry
  const stopped = stoppedOf({ platform, miner, expired: false, paused: miner.userPaused === true })
  if (stopped !== 'paused' && entry.start !== undefined) {
    const when = clockTime(now + entry.start * 60_000, now)
    return unsure ? `${t.maybeLinked} ${t.startsAt(when)}` : t.starts(when, n)
  }
  const line =
    stopped === 'paused' ? t.pausedDrops(n) : stopped === 'nolive' ? t.noLiveDrops(n) : t.drops(n)
  return unsure ? `${t.maybeLinked} ${line}` : line
}

function Tile(props: { entry: Rest; check: LinkCheckView | undefined; now: number }): ReactNode {
  const { entry, check, now } = props
  const status = statusOf(check, undefined, now)
  const small = status ? status.line : tileLine(entry, now)
  return (
    <div className={styles['tile']} data-key-card data-testid="link-row">
      {cover(entry, 27, 36)}
      <div className={styles['grow']}>
        {title(entry, styles['tileGame'])}
        <div className={styles['small']} role="status">
          {small}
        </div>
      </div>
      {status?.spin && <Spinner style={{ color: 'var(--text-muted)' }} />}
      <LinkButton entry={entry} check={check} variant="ghost" short />
      <Menu entry={entry} />
    </div>
  )
}

/** The one-line groups at the end: games not collected, and never linked. */
function Folded(props: {
  line: string
  entries: readonly (LinkEntry & { why: string; action: string; run: () => void })[]
}): ReactNode {
  const { line, entries } = props
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className={styles['group']}>
      <div className={styles['fold']}>
        <span className={`${styles['grow']} ${styles['muted']} ${styles['cut']}`} title={line}>
          {line}
        </span>
        <Button
          variant="ghost"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          {open ? t.hide : t.show}
        </Button>
      </div>
      {open && (
        <div id={id} data-keys="cards">
          {entries.map((e) => (
            <div key={e.key} className={styles['left']} data-key-card>
              <span style={{ opacity: 0.6 }}>{cover(e, 25, 33)}</span>
              <PlatformMark platform={e.platform} />
              <span className={styles['cut']} style={{ fontWeight: 600 }} title={e.game}>
                {e.game}
              </span>
              <span className={styles['grow']} />
              <span className={`${styles['muted']} ${styles['cut']}`} style={{ fontSize: 13 }}>
                {e.why}
              </span>
              <Button onClick={e.run}>{e.action}</Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function LinkAccounts(props: LinksProps): ReactNode {
  const { sources, now } = props
  const groups = useGroups(props)
  const { lists, setLists } = useLists()
  const { askAgain } = useNeverLink()
  const { save } = useSettingsPatch()
  const [folded, setFolded] = useStoredFlag('tdc.next.collapsed.linkAccounts')
  const section = useRef<HTMLElement>(null)

  const all = useMemo(
    (): Rest[] => [
      ...groups.now.map((e) => ({ ...e, kind: 'now' as const })),
      ...groups.stuck.map((e) => ({ ...e, kind: 'stuck' as const })),
      ...groups.next.map((e) => ({ ...e, kind: 'next' as const })),
      ...groups.unsure.map((e) => ({ ...e, kind: 'unsure' as const }))
    ],
    [groups]
  )
  const rows = useLeaving(all, sources)

  useEffect(() => {
    let frame = 0
    const show = (): void => {
      setFolded(false)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        section.current?.scrollIntoView({ block: 'start' })
        section.current?.querySelector<HTMLElement>('h2 button')?.focus({ preventScroll: true })
      })
    }
    window.addEventListener(SHOW_LINKS, show)
    return () => {
      window.removeEventListener(SHOW_LINKS, show)
      cancelAnimationFrame(frame)
    }
  }, [setFolded])

  if (rows.length === 0 && groups.skip.length + groups.never.length === 0) return null

  const skip = groups.skip.map((e) => {
    const excluded = e.reason === 'excluded'
    const platform = PLATFORM_INFO[e.platform].name
    const why =
      e.reason === 'platform-off' ? t.reasons['platform-off'](platform) : t.reasons[e.reason]
    const settings =
      e.reason === 'unlinked-off' || e.reason === 'not-set-off' || e.reason === 'cant-finish'
    return {
      ...e,
      why,
      action: settings ? t.settings : e.reason === 'platform-off' ? t.turnOn : t.include,
      run: (): void => {
        if (settings || e.reason === 'badges-off') navigate({ page: 'settings' })
        else if (excluded) setLists(putGame(lists, e.game, NOT_SET))
        else if (e.reason === 'platform-off') {
          setLists(setCollectedOn(lists, e.game, e.platform, true))
        } else save(includePatch(props.settings, e.platform, e.campaign.id))
      }
    }
  })
  const never = groups.never.map((e) => ({
    ...e,
    why: t.notCollectedWhy,
    action: t.askAgain,
    run: () => askAgain(e.game, e.platform)
  }))

  const kinds: readonly [RestKind, string][] = [
    ['now', t.groupNow],
    ['stuck', t.groupStuck],
    ['next', t.groupNext],
    ['unsure', t.groupUnsure]
  ]
  return (
    <section aria-labelledby="l-rest" ref={section} className={styles['rest']}>
      <div className={`${ui['heading']} ${styles['heading']}`} style={{ marginBottom: 4 }}>
        <h2>
          <button
            type="button"
            className={`${ui['fold']} ${folded ? ui['shut'] : ''}`}
            aria-label={
              folded
                ? strings.section.expand(t.linkAccounts)
                : strings.section.collapse(t.linkAccounts)
            }
            aria-expanded={!folded}
            onClick={() => setFolded(!folded)}
          >
            <Icon name="down" size={13} />
          </button>
          <span id="l-rest">{t.linkAccounts}</span>
          <span className={ui['count']}>{rows.length}</span>
        </h2>
        <span className={styles['note']}>{t.linkAccountsNote}</span>
      </div>
      {!folded && (
        <>
          {kinds.map(([kind, label]) => {
            const own = rows.filter((r) => r.row.kind === kind)
            if (own.length === 0) return null
            const wide = kind === 'now' || kind === 'stuck'
            return (
              <div key={kind} className={styles['group']}>
                <h3>{label}</h3>
                <div className={wide ? styles['stack'] : styles['tiles']} data-keys="cards">
                  {own.map(({ row, check }) =>
                    wide ? (
                      <WideRow key={row.key} entry={row} check={check} now={now} />
                    ) : (
                      <Tile key={row.key} entry={row} check={check} now={now} />
                    )
                  )}
                </div>
              </div>
            )
          })}
          {skip.length > 0 && (
            <Folded
              line={t.notCollected(skip.length, skip.map((e) => e.game).join(', '))}
              entries={skip}
            />
          )}
          {never.length > 0 && (
            <Folded
              line={t.neverLinkedLine(never.length, never.map((e) => e.game).join(', '))}
              entries={never}
            />
          )}
        </>
      )}
    </section>
  )
}
