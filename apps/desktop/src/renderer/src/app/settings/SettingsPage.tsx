// The design's App-Settings: the sections on the left, which scroll and follow the settings.
import { useMutation } from '@tanstack/react-query'
import type { SettingsPatchInput, SettingsView, UpdateView } from '@tdc/ipc-contract'
import { useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useUpdates } from '../../live'
import { useChecks } from '../checks/data'
import { useNow, useSettingsPatch } from '../data'
import { longDay } from '../notes/format'
import { useUpdateAction } from '../notes/update-action'
import { checkedWhen, updateButtons, updateLine, updateState } from '../notes/update-state'
import { VERSION_NOTES } from '../notes/versions'
import type { Platform } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { Button } from '../ui/Button'
import { buttonClass } from '../ui/button-class'
import { Icon, type IconName } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { Segmented } from '../ui/Segmented'
import { Spinner } from '../ui/Spinner'
import { AccountRow, SteamRow } from './AccountRows'
import { validProxy } from './proxy'
import { Row, SwitchRow } from './Row'
import styles from './Settings.module.css'
import { text as t } from './text'

const LEVELS = ['error', 'warn', 'info', 'debug'] as const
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

/** Its own saves, so only a proxy that couldn't be saved puts the field back. */
function ProxySetting(props: { value: string }): ReactNode {
  const { save, failed } = useSettingsPatch({ failText: t.saveFailed })
  return (
    <ProxyRow
      key={`${props.value}|${failed}`}
      value={props.value}
      onSave={(proxy) => save({ network: { proxy } })}
    />
  )
}

/** The proxy address: checked and saved when you leave the field or press Enter. */
function ProxyRow(props: { value: string; onSave: (value: string) => void }): ReactNode {
  const [draft, setDraft] = useState(props.value)
  const [wrong, setWrong] = useState(false)
  const commit = (): void => {
    const trimmed = draft.trim()
    const valid = validProxy(trimmed)
    setWrong(!valid)
    if (valid && trimmed !== props.value) props.onSave(trimmed)
  }
  return (
    <Row
      title={t.proxy}
      note={
        <>
          {t.proxyNote}
          {wrong && (
            <span className={styles['wrong']} role="alert">
              <Icon name="circleX" size={13} />
              {t.proxyInvalid}
            </span>
          )}
        </>
      }
    >
      <span className={`${styles['field']} ${wrong ? styles['bad'] : ''}`}>
        <input
          type="text"
          spellCheck={false}
          placeholder={t.proxyPlaceholder}
          aria-label={t.proxy}
          aria-invalid={wrong}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setWrong(false)
          }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit()
          }}
        />
      </span>
    </Row>
  )
}

/** "3 problems, last one today, 1:52 PM", and the way to the checks page. */
function ChecksRow(props: { platform: Platform; title: string; now: number }): ReactNode {
  const { platform, title, now } = props
  const issues = useChecks(platform)?.issues
  const last = issues?.[0]
  return (
    <Row
      title={title}
      mark={<PlatformMark platform={platform} decorative />}
      note={
        issues &&
        (last ? (
          <span className={`${styles['line']} ${styles['warnNote']}`}>
            <Icon name="warn" size={13} />
            {t.problems(issues.length, checkedWhen(Date.parse(last.lastAt), now))}
          </span>
        ) : (
          t.noProblems
        ))
      }
    >
      <a
        className={buttonClass()}
        href={routeHref({ page: platform === 'kick' ? 'kickApi' : 'twitchApi' })}
        aria-label={t.accountAction(t.open, title)}
      >
        <Icon name="activity" size={13} />
        {t.open}
      </a>
    </Row>
  )
}

/** The update's state in one line, with the card's main button. */
function UpdateRow(props: { updates: UpdateView | undefined; now: number }): ReactNode {
  const { updates, now } = props
  const act = useUpdateAction()
  if (!updates) return <Row title={t.appUpdates} />
  const state = updateState(updates)
  const failed = state === 'failed' || state === 'checkFailed'
  return (
    <Row
      title={t.appUpdates}
      note={
        <span className={`${styles['line']} ${failed ? styles['badNote'] : ''}`}>
          {state === 'checking' && <Spinner size={12} />}
          <span role="status">{updateLine(updates, now)}</span>
        </span>
      }
    >
      <div className={styles['actions']}>
        {state === 'available' && (
          <a className={buttonClass('ghost')} href={routeHref({ page: 'updateNotes' })}>
            {t.whatsNew}
          </a>
        )}
        {updateButtons(state)
          .filter((b) => b.channel !== 'updates:skip')
          .map((b) => (
            <Button key={b.label} variant={b.variant} onClick={() => act(b.channel)}>
              {b.label}
            </Button>
          ))}
      </div>
    </Row>
  )
}

export function SettingsPage(props: {
  settings: SettingsView
  sources: readonly PlatformState[]
}): ReactNode {
  const { settings, sources } = props
  const { save } = useSettingsPatch({ failText: t.saveFailed })
  const openLogs = useMutation({ mutationFn: () => invoke('app:openLogsFolder') })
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
    key: 'closeToTray' | 'launchAtLogin' | 'startMinimized' | 'askBeforeQuit' | 'trayNotifications',
    title: string,
    note?: string
  ): ReactNode => (
    <SwitchRow
      title={title}
      note={note}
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
        <SteamRow />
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
        {general('askBeforeQuit', t.askBeforeQuit, t.askBeforeQuitNote)}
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
        <SwitchRow
          title={t.notSet}
          note={t.notSetNote}
          on={mining.every((m) => m.priorityMode !== 'priorityOnly')}
          onChange={(on) => both({ priorityMode: on ? 'endingSoonest' : 'priorityOnly' })}
        />
        <SwitchRow
          title={t.unlinked}
          note={t.unlinkedNote}
          on={mining.every((m) => m.enableUnlinked)}
          onChange={(enableUnlinked) => both({ enableUnlinked })}
        />
        <SwitchRow
          title={t.badges}
          note={t.badgesNote}
          on={mining.every((m) => m.enableBadgesEmotes)}
          onChange={(enableBadgesEmotes) => both({ enableBadgesEmotes })}
        />
        <SwitchRow
          title={t.unfinishable}
          note={t.unfinishableNote}
          on={mining.every((m) => m.enableUnfinishable)}
          onChange={(enableUnfinishable) => both({ enableUnfinishable })}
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
        <SwitchRow
          title={t.autoUpdate}
          note={t.autoUpdateNote}
          on={settings.updates.mode === 'auto'}
          onChange={(on) => save({ updates: { mode: on ? 'auto' : 'notify' } })}
        />
        <SwitchRow
          title={t.beta}
          on={settings.updates.prereleases}
          onChange={(prereleases) => save({ updates: { prereleases } })}
        />
        <UpdateRow updates={updates} now={now} />
      </>
    ),
    network: (
      <>
        <ProxySetting value={settings.network.proxy} />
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
        <SwitchRow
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
        <ChecksRow platform="twitch" title={t.twitchChecks} now={now} />
        <ChecksRow platform="kick" title={t.kickChecks} now={now} />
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
            {id === 'collecting' && <p className={styles['foot']}>{t.order}</p>}
          </section>
        ))}
      </div>
    </div>
  )
}
