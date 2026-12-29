// Every version's notes, opened from Settings.
import { useRef, useState, type ReactNode } from 'react'
import { Notes } from '../notes/Notes'
import { releaseDay, VERSION_NOTES } from '../notes/versions'
import styles from '../notes/Notes.module.css'
import { routeHref } from '../router'
import { strings } from '../strings'

const t = strings.updateNotes
const { page, back, columns, versionList, articles } = styles

export function UpdateNotesPage(props: { current: string | undefined }): ReactNode {
  const list = useRef<HTMLDivElement>(null)
  const [chosen, setChosen] = useState(VERSION_NOTES[0]?.version)
  const note = (version: string, date: string | undefined): string | undefined =>
    version === props.current ? t.installed : date && releaseDay(date)
  return (
    <div className={page}>
      <a className={back} href={routeHref({ page: 'settings' })}>
        {strings.settings.heading}
      </a>
      <h1>{t.heading}</h1>
      <div className={columns}>
        <nav aria-label={t.versions} className={versionList}>
          {VERSION_NOTES.map(({ version, date }, i) => (
            <button
              key={version}
              type="button"
              aria-current={version === chosen}
              onClick={() => {
                setChosen(version)
                list.current?.children[i]?.scrollIntoView()
              }}
            >
              <b>{version}</b>
              <span>{note(version, date)}</span>
            </button>
          ))}
        </nav>
        <div ref={list} className={articles}>
          {VERSION_NOTES.map((notes) => (
            <article key={notes.version} aria-label={notes.version}>
              <Notes notes={notes} title={notes.version} note={note(notes.version, notes.date)} />
            </article>
          ))}
        </div>
      </div>
    </div>
  )
}
