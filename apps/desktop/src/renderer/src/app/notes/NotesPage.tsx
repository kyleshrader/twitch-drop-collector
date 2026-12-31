// The design's App-Notes: every version's notes, reached from Settings and the arrow's menu.
import type { SettingsView } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { VERSION_NOTES } from '../../next/notes/versions'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { Icon } from '../ui/Icon'
import { groupCovers } from './covers'
import { longDay, shortDay } from './format'
import styles from './Notes.module.css'
import { NotesBody } from './NotesBody'
import { text as t } from './text'

export function NotesPage(props: {
  settings: SettingsView
  sources: readonly PlatformState[]
  /** The installed version, once known. */
  current: string | undefined
}): ReactNode {
  const { settings, sources, current } = props
  const [chosen, setChosen] = useState<string>()
  const shown = VERSION_NOTES.find((n) => n.version === chosen) ?? VERSION_NOTES[0]
  if (!shown) return null
  return (
    <div className={styles['page']} data-testid="notes-page">
      <nav className={styles['nav']} aria-label={t.versions}>
        <div className={styles['navHead']}>
          <a
            className={styles['back']}
            href={routeHref({ page: 'settings' })}
            aria-label={t.back}
            title={t.settings}
          >
            <Icon name="back" />
          </a>
          <h1>{t.heading}</h1>
        </div>
        <div data-keys="list">
          {VERSION_NOTES.map(({ version, date }) => (
            <button
              key={version}
              type="button"
              className={styles['version']}
              aria-current={version === shown.version ? 'true' : undefined}
              data-key-active={version === shown.version ? '' : undefined}
              onClick={() => setChosen(version)}
            >
              <span className={styles['versionName']} title={version}>
                {version}
              </span>
              {date && <span className={styles['versionDate']}>{shortDay(date)}</span>}
            </button>
          ))}
        </div>
      </nav>
      <div className={styles['content']} key={shown.version}>
        <div className={styles['contentHead']}>
          <h2>{t.version(shown.version)}</h2>
          {shown.date && <span className={styles['muted']}>{longDay(shown.date)}</span>}
          {shown.version === current && <span className={styles['installed']}>{t.installed}</span>}
        </div>
        <div className={styles['card']}>
          <NotesBody notes={shown} covers={groupCovers(settings, sources)} />
        </div>
      </div>
    </div>
  )
}
