// The accounts, and the settings that don't live on a page of their own. Up next's options are in
// its sort menu, and the priority groups have their page.
import { useMutation } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useApiIssues } from '../../live'
import { miningOf, miningPatch, useSettingsPatch } from '../data'
import { icons } from '../icons'
import { PlatformName, Segmented } from '../parts'
import { CALLS, PLATFORM_INFO, PLATFORMS, type Platform } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import styles from './Pages.module.css'
import { validProxy } from './settings'

const t = strings.settings
const Icon = icons
const {
  settings: settingsPage,
  accounts,
  accountCard,
  mining,
  miningName,
  miningLink,
  sections,
  settingRow,
  settingName,
  settingNote,
  toggle,
  field,
  fieldError
} = styles
const { btn, grow } = ui

function Row(props: { name: string; note?: string; children: ReactNode }): ReactNode {
  return (
    <div className={settingRow}>
      <div className={grow}>
        <div className={settingName}>{props.name}</div>
        {props.note && <div className={settingNote}>{props.note}</div>}
      </div>
      {props.children}
    </div>
  )
}

function Toggle(props: { label: string; on: boolean; onChange: (on: boolean) => void }): ReactNode {
  return (
    <button
      type="button"
      role="switch"
      className={toggle}
      aria-checked={props.on}
      aria-label={props.label}
      onClick={() => props.onChange(!props.on)}
    />
  )
}

/** The proxy address: saved when it's valid and you leave the field or press Enter. */
function ProxyField(props: { value: string; onSave: (value: string) => void }): ReactNode {
  const [draft, setDraft] = useState(props.value)
  const trimmed = draft.trim()
  const valid = validProxy(trimmed)
  const commit = (): void => {
    if (valid && trimmed !== props.value) props.onSave(trimmed)
  }
  return (
    <div>
      <input
        className={field}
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
      {!valid && <div className={fieldError}>{t.proxyInvalid}</div>}
    </div>
  )
}

function AccountCard(props: { state: PlatformState }): ReactNode {
  const { platform, auth } = props.state
  const { name } = PLATFORM_INFO[platform]
  const s = strings.signedOut
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const signOut = useMutation({ mutationFn: CALLS[platform].signOut })
  return (
    <section className={accountCard} aria-label={name}>
      <div>
        <PlatformName platform={platform} />
        <span>{auth?.status === 'signedIn' ? auth.user.login : s.status}</span>
      </div>
      {auth?.status === 'signedIn' ? (
        <button
          type="button"
          className={btn}
          aria-label={strings.header.signOutOf(name)}
          onClick={() => signOut.mutate()}
        >
          {strings.header.signOut}
        </button>
      ) : (
        <button
          type="button"
          className={btn}
          disabled={auth?.status !== 'signedOut' || signIn.isPending}
          onClick={() => signIn.mutate()}
        >
          {s.signIn(name)}
        </button>
      )}
    </section>
  )
}

const LEVELS = ['error', 'warn', 'info', 'debug'] as const
const QUALITY = [1, 2, 3, 4, 5, 6] as const

export function SettingsPage(props: {
  settings: SettingsView
  sources: readonly PlatformState[]
}): ReactNode {
  const { settings, sources } = props
  const { save, failed } = useSettingsPatch()
  const openLogs = useMutation({ mutationFn: () => invoke('app:openLogsFolder') })
  const apiIssues = useApiIssues()
  const toggleRow = (
    name: string,
    note: string,
    on: boolean,
    onChange: (on: boolean) => void
  ): ReactNode => (
    <Row name={name} note={note}>
      <Toggle label={name} on={on} onChange={onChange} />
    </Row>
  )
  const general = (key: 'closeToTray' | 'launchAtLogin' | 'startMinimized' | 'trayNotifications') =>
    toggleRow(t.toggles[key].name, t.toggles[key].note, settings.general[key], (on) =>
      save({ general: { [key]: on } })
    )

  /** A mining setting: a switch for each platform it exists on. */
  const miningRow = (
    { name, note }: { name: string; note: string },
    on: (platform: Platform) => boolean,
    set: (platform: Platform, on: boolean) => void,
    twitchOnly = false
  ): ReactNode => (
    <>
      <div className={miningName}>
        <div className={settingName}>{name}</div>
        <div className={settingNote}>{note}</div>
      </div>
      {PLATFORMS.map((p) => (
        <div key={p}>
          {p === 'kick' && twitchOnly ? (
            <span className={settingNote}>{t.twitchOnly}</span>
          ) : (
            <Toggle
              label={t.onPlatform(name, PLATFORM_INFO[p].name)}
              on={on(p)}
              onChange={(value) => set(p, value)}
            />
          )}
        </div>
      ))}
    </>
  )

  return (
    <div className={settingsPage}>
      <h1>{t.heading}</h1>
      {failed && <p role="alert">{strings.saveFailed}</p>}
      <div className={accounts}>
        {sources.map((state) => (
          <AccountCard key={state.platform} state={state} />
        ))}
      </div>

      <section className={mining} aria-label={t.mining}>
        <h2>{t.mining}</h2>
        {PLATFORMS.map((p) => (
          <div key={p}>
            <PlatformName platform={p} />
          </div>
        ))}
        <div className={miningName}>
          <div className={settingName}>{t.priorityGroups}</div>
          <div className={settingNote}>{t.priorityGroupsNote}</div>
        </div>
        <div />
        <div className={miningLink}>
          <a className={btn} href={routeHref({ page: 'priority' })}>
            {strings.priority.edit}
          </a>
        </div>
        {miningRow(
          t.toggles.mineNotSet,
          (p) => miningOf(settings, p).priorityMode !== 'priorityOnly',
          (p, on) => save(miningPatch(p, { priorityMode: on ? 'endingSoonest' : 'priorityOnly' }))
        )}
        {miningRow(
          t.toggles.enableBadgesEmotes,
          (p) => miningOf(settings, p).enableBadgesEmotes,
          (p, on) => save(miningPatch(p, { enableBadgesEmotes: on })),
          true
        )}
      </section>

      <div className={sections}>
        <section aria-label={t.general}>
          <h2>{t.general}</h2>

          <Row name={t.theme}>
            <Segmented
              label={t.theme}
              options={(['system', 'dark', 'light'] as const).map((value) => ({
                value,
                label: t.themes[value]
              }))}
              value={settings.general.theme}
              onChange={(theme) => save({ general: { theme } })}
            />
          </Row>
          {general('closeToTray')}
          {general('launchAtLogin')}
          {general('startMinimized')}
          {general('trayNotifications')}
        </section>
        <section aria-label={t.network}>
          <h2>{t.network}</h2>

          <Row name={t.proxy} note={t.proxyNote}>
            <ProxyField
              key={settings.network.proxy}
              value={settings.network.proxy}
              onSave={(proxy) => save({ network: { proxy } })}
            />
          </Row>
          <Row name={t.connection} note={t.connectionNote}>
            <select
              className={field}
              aria-label={t.connection}
              value={settings.network.connectionQuality}
              onChange={(event) =>
                save({ network: { connectionQuality: Number(event.target.value) } })
              }
            >
              {QUALITY.map((q) => (
                <option key={q} value={q}>
                  {t.connectionLevels(q)}
                </option>
              ))}
            </select>
          </Row>
        </section>
        <section aria-label={t.updates}>
          <h2>{t.updates}</h2>

          {toggleRow(
            t.toggles.autoUpdate.name,
            t.toggles.autoUpdate.note,
            settings.updates.mode === 'auto',
            (on) => save({ updates: { mode: on ? 'auto' : 'notify' } })
          )}
          {toggleRow(
            t.toggles.prereleases.name,
            t.toggles.prereleases.note,
            settings.updates.prereleases,
            (on) => save({ updates: { prereleases: on } })
          )}
          <Row name={t.appUpdates}>
            <a className={btn} href={routeHref({ page: 'updates' })}>
              {t.checkNow}
            </a>
          </Row>
          <Row name={strings.updateNotes.heading} note={strings.updateNotes.settingsNote}>
            <a className={btn} href={routeHref({ page: 'updateNotes' })}>
              {strings.updateNotes.open}
            </a>
          </Row>
        </section>
        <section aria-label={t.diagnostics}>
          <h2>{t.diagnostics}</h2>

          <Row name={t.logLevel}>
            <select
              className={field}
              aria-label={t.logLevel}
              value={settings.logging.level}
              onChange={(event) =>
                save({ logging: { level: event.target.value as (typeof LEVELS)[number] } })
              }
            >
              {LEVELS.map((level) => (
                <option key={level} value={level}>
                  {t.logLevels[level]}
                </option>
              ))}
            </select>
          </Row>
          {toggleRow(
            t.toggles.crashReports.name,
            t.toggles.crashReports.note,
            settings.general.crashReports,
            (on) => save({ general: { crashReports: on } })
          )}
          <Row name={t.logs}>
            <button type="button" className={btn} onClick={() => openLogs.mutate()}>
              <Icon.folder />
              {t.openLogs}
            </button>
          </Row>

          <Row
            name={strings.twitchApi.settingsRow}
            note={strings.twitchApi.settingsNote(
              strings.twitchApi.counts(apiIssues?.errors ?? 0, apiIssues?.warnings ?? 0)
            )}
          >
            <a className={btn} href={routeHref({ page: 'twitchApi' })}>
              <Icon.twitchApi />
              {strings.twitchApi.open}
            </a>
          </Row>
        </section>
      </div>
    </div>
  )
}
