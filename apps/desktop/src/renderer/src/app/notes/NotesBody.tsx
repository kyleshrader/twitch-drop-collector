// One version's notes, the same in the popup and on the page.
import type { ReactNode } from 'react'
import type { Highlight, VersionNotes } from '../../next/notes/versions'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import styles from './Notes.module.css'
import { text as t } from './text'

function Art(props: {
  art: Highlight['art']
  covers: readonly { game: string; url: string }[]
}): ReactNode {
  const { art, covers } = props
  return (
    <span className={styles['art']} aria-hidden="true">
      {art === 'platforms' ? (
        <>
          <span className={styles['twitch']} />
          <span className={styles['kick']} />
        </>
      ) : art === 'groups' && covers.length === 3 ? (
        covers.map(({ game, url }) => (
          <Cover
            key={game}
            game={game}
            url={url}
            width={23}
            height={32}
            radius={2}
            className={styles['cover']}
          />
        ))
      ) : (
        <Icon
          name={art === 'groups' ? 'groups' : 'gift'}
          size={28}
          stroke={1.7}
          className={styles['icon']}
        />
      )}
    </span>
  )
}

export function NotesBody(props: {
  notes: VersionNotes
  covers: readonly { game: string; url: string }[]
}): ReactNode {
  const { notes, covers } = props
  return (
    <>
      {notes.intro && <p className={styles['intro']}>{notes.intro}</p>}
      {notes.highlights?.map((h) => (
        <div key={h.title} className={styles['highlight']}>
          <Art art={h.art} covers={covers} />
          <div className={styles['grow']}>
            <h3 className={styles['highlightTitle']}>{h.title}</h3>
            <div className={styles['highlightText']}>{h.text}</div>
          </div>
        </div>
      ))}
      {notes.changes.length > 0 && (
        <div className={styles['list']}>
          <h3>{t.changed}</h3>
          <ul>
            {notes.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
