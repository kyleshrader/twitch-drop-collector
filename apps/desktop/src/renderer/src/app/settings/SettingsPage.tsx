// The design's App-Settings: the sections on the left, which scroll and follow the settings.
import { useMutation } from '@tanstack/react-query'
import type { SettingsPatchInput, SettingsView } from '@tdc/ipc-contract'
import { useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useApiIssues, useSteam, useUpdates } from '../../live'
import { VERSION_NOTES } from '../../next/notes/versions'
import { useNow, useOpenExternal, useSettingsPatch } from '../data'
import { ago, whenLabel } from '../format'
import { longDay } from '../notes/format'
import { CALLS, PLATFORM_INFO } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { useSteamActions } from '../steam/connect'
import { steamRow, STEAM_SETTINGS_URL } from '../steam/connection'
import { SteamImport } from '../steam/SteamImport'
import { Button } from '../ui/Button'
import { buttonClass } from '../ui/button-class'
import { Face } from '../ui/Face'
import { Icon, type IconName } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { Segmented } from '../ui/Segmented'
import { validProxy } from './proxy'
import styles from './Settings.module.css'
import { text as t } from './text'

const LEVELS = ['info', 'debug', 'warn', 'error'] as const
const QUALITY = [1, 2, 3, 4, 5, 6] as const
const THEMES = ['system', 'dark', 'light'] as const

const SECTIONS = [
  { id: 'accounts', icon: 'link' },
  { id: 'general', icon: 'settings' },
  { id: 'collecting', icon: 'gift' },
  { id: 'updates', icon: 'spark' },
  { id: 'network', icon: 'channel' },
  { id: 'diagnostics', icon: 'activity' }
] as const satisfies readonly { id: keyof typeof t.sections; icon: IconName }[]

function Row(props: {
  title: string
  note?: ReactNode
  /** Before the title, for an account or a platform. */
  mark?: ReactNode
  face?: ReactNode
  children?: ReactNode
}): ReactNode {
  const { title, note, mark, face, children } = props
  return (
    <div className={styles['row']}>
      {face}
      <div className={styles['grow']}>
        <div className={styles['title']}>
          {mark}
          {title}
        </div>
        {note && <div className={styles['note']}>{note}</div>}
      </div>
      {children}
    </div>
  )
}

function Switch(props: {
  title: string
  note?: string
  on: boolean
  onChange: (on: boolean) => void
}): ReactNode {
  return (
    <Row title={props.title} note={props.note}>
      <input
        type="checkbox"
        role="switch"
        className={styles['switch']}
        aria-label={props.title}
        checked={props.on}
        onChange={(event) => props.onChange(event.target.checked)}
      />
    </Row>
  )
}

function AccountRow(props: { state: PlatformState; now: number }): ReactNode {
  const { platform, auth, miner } = props.state
  const { name, campaignsUrl } = PLATFORM_INFO[platform]
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const cancel = useMutation({ mutationFn: CALLS[platform].cancelSignIn })
  const signOut = useMutation({ mutationFn: CALLS[platform].signOut })
  const openExternal = useOpenExternal()
  const login = auth?.status === 'signedIn' ? auth.user.login : undefined
  const faceClass = `${styles['face']} ${styles[platform]}`
  const note =
    login !== undefined
      ? miner?.lastSyncAt
        ? t.checked(login, ago(miner.lastSyncAt, props.now))
        : login
      : auth?.status === 'signingIn'
        ? t.signingIn
        : auth?.status === 'signedOut'
          ? (auth.message ?? t.signedOut)
          : undefined
  return (
    <Row
      title={name}
      note={
        note && (
          <span className={styles['cut']} title={note} role="status">
            {note}
          </span>
        )
      }
      mark={<PlatformMark platform={platform} decorative />}
      face={
        login !== undefined ? (
          <Face login={login} url={miner?.avatarUrl} className={faceClass} />
        ) : (
          <span className={faceClass} aria-hidden="true" />
        )
      }
    >
      <div className={styles['actions']}>
        {login !== undefined ? (
          <>
            <Button
              aria-label={t.accountAction(t.dropsPage, name)}
              onClick={() => openExternal(campaignsUrl)}
            >
              <Icon name="external" size={13} />
              {t.dropsPage}
            </Button>
            <Button
              variant="ghost"
              aria-label={t.accountAction(t.signOut, name)}
              onClick={() => signOut.mutate()}
            >
              {t.signOut}
            </Button>
          </>
        ) : auth?.status === 'signingIn' ? (
          <Button
            variant="ghost"
            aria-label={t.accountAction(t.cancel, name)}
            onClick={() => cancel.mutate()}
          >
            {t.cancel}
          </Button>
        ) : (
          <Button
            aria-label={t.accountAction(t.signIn, name)}
            disabled={auth?.status !== 'signedOut' || signIn.isPending}
            onClick={() => signIn.mutate()}
          >
            {t.signIn}
          </Button>
        )}
      </div>
    </Row>
  )
}

function SteamRow(props: { sources: readonly PlatformState[] }): ReactNode {
  const view = useSteam()
  const account = view?.account
  // Each second, so "Try again in N min" ends on time.
  const row = steamRow(view, useNow(1000))
  const steam = useSteamActions()
  const openExternal = useOpenExternal()
  const [importing, setImporting] = useState(false)

  const connect = (disabled = false): ReactNode => (
    <Button
      aria-label={t.accountAction(t.connect, t.steam)}
      disabled={disabled}
      onClick={() => steam.connect()}
    >
      {t.connect}
    </Button>
  )
  const cancel = (
    <Button variant="ghost" aria-label={t.accountAction(t.cancel, t.steam)} onClick={steam.cancel}>
      {t.cancel}
    </Button>
  )
  const note =
    row.kind === 'browser'
      ? t.steamBrowser
      : row.kind === 'reading'
        ? t.steamReading
        : row.kind === 'private'
          ? t.steamPrivate
          : row.kind === 'failed'
            ? t.steamFailed
            : row.kind === 'busy'
              ? t.steamBusy(row.minutes)
              : undefined
  const busy = row.kind === 'busy'

  return (
    <Row
      title={t.steam}
      note={
        note !== undefined ? (
          <span role="status">{note}</span>
        ) : account ? (
          <span className={styles['cut']} title={account.name}>
            {t.steamAccount(account.name, account.games.length)}
          </span>
        ) : (
          t.notConnected
        )
      }
      face={
        <span className={`${styles['face']} ${styles['steam']}`} aria-hidden="true">
          <Icon name="steam" />
        </span>
      }
    >
      <div className={styles['actions']}>
        {row.kind === 'browser' ? (
          cancel
        ) : row.kind === 'private' ? (
          <>
            <Button onClick={() => openExternal(STEAM_SETTINGS_URL)}>
              <Icon name="external" size={13} />
              {t.openSteamSettings}
            </Button>
            <Button onClick={steam.checkAgain}>{t.checkAgain}</Button>
            {/* With an account to go back to. */}
            {account && cancel}
          </>
        ) : row.kind === 'reading' ? null : account ? (
          <>
            {(row.kind === 'failed' || busy) && connect(busy)}
            <Button
              aria-label={t.accountAction(t.importGames, t.steam)}
              onClick={() => setImporting(true)}
            >
              <Icon name="steam" size={13} />
              {t.importGames}
            </Button>
            <Button
              variant="ghost"
              aria-label={t.accountAction(t.disconnect, t.steam)}
              onClick={steam.disconnect}
            >
              {t.disconnect}
            </Button>
          </>
        ) : (
          connect(busy)
        )}
      </div>
      {importing && account && (
        <SteamImport sources={props.sources} onClose={() => setImporting(false)} />
      )}
    </Row>
  )
}

/** The proxy address: saved when it's valid and you leave the field or press Enter. */
function ProxyRow(props: { value: string; onSave: (value: string) => void }): ReactNode {
  const [draft, setDraft] = useState(props.value)
  const trimmed = draft.trim()
  const valid = validProxy(trimmed)
  const commit = (): void => {
    if (valid && trimmed !== props.value) props.onSave(trimmed)
  }
  return (
    <Row
      title={t.proxy}
      note={
        <>
          {t.proxyNote}
          {!valid && (
            <span className={styles['error']} role="alert">
              {t.proxyInvalid}
            </span>
          )}
        </>
      }
    >
      <span className={styles['field']}>
        <input
          type="text"
          spellCheck={false}
          placeholder={t.proxyPlaceholder}
          aria-label={t.proxy}
          aria-invalid={!valid}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
          }}
        />
      </span>
    </Row>
  )
}

/** "Checked today, 9:12 AM" */
const checkedAt = (at: number, now: number): string =>
  t.lastChecked(
    whenLabel(new Date(at).toISOString(), now).replace(/^(Today|Yesterday)/, (day) =>
      day.toLowerCase()
    )
  )

export function SettingsPage(props: {
  settings: SettingsView
  sources: readonly PlatformState[]
}): ReactNode {
  const { settings, sources } = props
  const { save, failed } = useSettingsPatch()
  const openLogs = useMutation({ mutationFn: () => invoke('app:openLogsFolder') })
  const issues = useApiIssues()
  const updates = useUpdates()
  const now = useNow()

  // The list follows the scroll, except just after a click in it: the last sections can't
  // reach the top, and the clicked one has to stay chosen.
  const [at, setAt] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  const sections = useRef<(HTMLElement | null)[]>([])
  const held = useRef(-Infinity)
  const topOf = (el: HTMLElement, box: HTMLElement): number =>
    el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
  const go = (index: number, clickedAt: number): void => {
    held.current = clickedAt
    setAt(index)
    const box = scroller.current
    const el = sections.current[index]
    if (box && el) box.scrollTop = topOf(el, box) - 14
  }
  const follow = (scrolledAt: number): void => {
    const box = scroller.current
    if (!box || scrolledAt - held.current < 250) return
    let found = 0
    sections.current.forEach((el, i) => {
      if (el && topOf(el, box) - 60 <= box.scrollTop) found = i
    })
    setAt(found)
  }

  /** One switch for both platforms. */
  const both = (patch: NonNullable<SettingsPatchInput['mining']>): void =>
    save({ mining: patch, kickMining: patch })
  const mining = [settings.mining, settings.kickMining]
  const general = (
    key: 'closeToTray' | 'launchAtLogin' | 'startMinimized' | 'trayNotifications',
    title: string,
    note?: string
  ): ReactNode => (
    <Switch
      title={title}
      {...(note ? { note } : {})}
      on={settings.general[key]}
      onChange={(on) => save({ general: { [key]: on } })}
    />
  )

  const version = updates?.currentVersion
  const released = VERSION_NOTES.find((n) => n.version === version)?.date
  const games = settings.lists.groups.reduce((n, g) => n + g.games.length, 0)

  const content: Record<(typeof SECTIONS)[number]['id'], ReactNode> = {
    accounts: (
      <>
        {sources.map((state) => (
          <AccountRow key={state.platform} state={state} now={now} />
        ))}
        <SteamRow sources={sources} />
      </>
    ),
    general: (
      <>
        <Row title={t.theme}>
          <Segmented
            label={t.theme}
            options={THEMES.map((value) => ({ value, label: t.themes[value] }))}
            value={settings.general.theme}
            onChange={(theme) => save({ general: { theme } })}
          />
        </Row>
        {general('closeToTray', t.closeToTray)}
        {general('launchAtLogin', t.launchAtLogin)}
        {general('startMinimized', t.startMinimized, t.startMinimizedNote)}
        {general('trayNotifications', t.notifications, t.notificationsNote)}
      </>
    ),
    collecting: (
      <>
        <Row title={t.groups} note={t.groupsNote(settings.lists.groups.length, games)}>
          <a
            className={buttonClass()}
            href={routeHref({ page: 'priority' })}
            aria-label={t.accountAction(t.open, t.groups)}
          >
            <Icon name="groups" size={13} />
            {t.open}
          </a>
        </Row>
        <Switch
          title={t.notSet}
          note={t.notSetNote}
          on={mining.every((m) => m.priorityMode !== 'priorityOnly')}
          onChange={(on) => both({ priorityMode: on ? 'endingSoonest' : 'priorityOnly' })}
        />
        <Switch
          title={t.unlinked}
          note={t.unlinkedNote}
          on={mining.every((m) => m.enableUnlinked)}
          onChange={(enableUnlinked) => both({ enableUnlinked })}
        />
        <Switch
          title={t.badges}
          note={t.badgesNote}
          on={mining.every((m) => m.enableBadgesEmotes)}
          onChange={(enableBadgesEmotes) => both({ enableBadgesEmotes })}
        />
      </>
    ),
    updates: (
      <>
        <Row title={t.whatsNew} note={version && t.version(version, released && longDay(released))}>
          <a
            className={buttonClass()}
            href={routeHref({ page: 'updateNotes' })}
            aria-label={t.accountAction(t.open, t.whatsNew)}
          >
            <Icon name="note" size={13} />
            {t.open}
          </a>
        </Row>
        <Switch
          title={t.autoUpdate}
          note={t.autoUpdateNote}
          on={settings.updates.mode === 'auto'}
          onChange={(on) => save({ updates: { mode: on ? 'auto' : 'notify' } })}
        />
        <Switch
          title={t.beta}
          on={settings.updates.prereleases}
          onChange={(prereleases) => save({ updates: { prereleases } })}
        />
        <Row
          title={t.appUpdates}
          note={
            updates && (updates.lastChecked ? checkedAt(updates.lastChecked, now) : t.neverChecked)
          }
        >
          <a className={buttonClass()} href={routeHref({ page: 'updates' })}>
            {t.checkNow}
          </a>
        </Row>
      </>
    ),
    network: (
      <>
        <ProxyRow
          key={settings.network.proxy}
          value={settings.network.proxy}
          onSave={(proxy) => save({ network: { proxy } })}
        />
        <Row title={t.connection} note={t.connectionNote}>
          <select
            className={styles['select']}
            aria-label={t.connection}
            value={settings.network.connectionQuality}
            onChange={(event) =>
              save({ network: { connectionQuality: Number(event.target.value) } })
            }
          >
            {QUALITY.map((q) => (
              <option key={q} value={q}>
                {t.connectionLevel(q)}
              </option>
            ))}
          </select>
        </Row>
      </>
    ),
    diagnostics: (
      <>
        <Row title={t.logDetail}>
          <select
            className={styles['select']}
            aria-label={t.logDetail}
            value={settings.logging.level}
            onChange={(event) =>
              save({ logging: { level: event.target.value as (typeof LEVELS)[number] } })
            }
          >
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {t.levels[level]}
              </option>
            ))}
          </select>
        </Row>
        <Switch
          title={t.crashReports}
          note={t.crashReportsNote}
          on={settings.general.crashReports}
          onChange={(crashReports) => save({ general: { crashReports } })}
        />
        <Row title={t.logs}>
          <Button onClick={() => openLogs.mutate()}>
            <Icon name="folder" size={13} />
            {t.openFolder}
          </Button>
        </Row>
        <Row
          title={t.twitchChecks}
          note={issues && t.problems(issues.errors, issues.warnings)}
          mark={<PlatformMark platform="twitch" decorative />}
        >
          <a
            className={buttonClass()}
            href={routeHref({ page: 'twitchApi' })}
            aria-label={t.accountAction(t.open, t.twitchChecks)}
          >
            <Icon name="activity" size={13} />
            {t.open}
          </a>
        </Row>
        <Row
          title={t.kickChecks}
          note={t.notAvailable}
          mark={<PlatformMark platform="kick" decorative />}
        >
          <Button disabled aria-label={t.accountAction(t.open, t.kickChecks)}>
            <Icon name="activity" size={13} />
            {t.open}
          </Button>
        </Row>
      </>
    )
  }

  return (
    <div className={styles['page']} data-testid="settings-page">
      <nav className={styles['nav']} aria-label={t.heading}>
        <h1>{t.heading}</h1>
        {SECTIONS.map(({ id, icon }, i) => (
          <button
            key={id}
            type="button"
            className={styles['navItem']}
            aria-current={at === i ? 'true' : undefined}
            onClick={(event) => go(i, event.timeStamp)}
          >
            <Icon name={icon} />
            {t.sections[id]}
          </button>
        ))}
      </nav>
      <div
        ref={scroller}
        className={styles['content']}
        onScroll={(event) => follow(event.timeStamp)}
      >
        {failed && (
          <p className={styles['error']} role="alert">
            {t.saveFailed}
          </p>
        )}
        {SECTIONS.map(({ id }, i) => (
          <section
            key={id}
            ref={(el) => {
              sections.current[i] = el
            }}
            aria-label={t.sections[id]}
          >
            <h2>{t.sections[id]}</h2>
            <div className={styles['card']}>{content[id]}</div>
          </section>
        ))}
      </div>
    </div>
  )
}
