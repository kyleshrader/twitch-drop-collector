// One version's notes, the same in the popup and on the page.
import type { ReactNode } from 'react'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import styles from './Notes.module.css'
import { text as t } from './text'
import type { Highlight, VersionNotes } from './versions'

function Art(props: {
  art: Highlight['art']
  covers: readonly { game: string; url: string }[]
}): ReactNode {
  const { art, covers } = props
  return (
    <span className={styles['art']} aria-hidden="true">
      {art === 'platforms' ? (
        <>
          <PlatformMark platform="twitch" size={22} onArt decorative />
          <PlatformMark platform="kick" size={22} onArt decorative />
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

export function NoteList(props: { items: readonly string[] }): ReactNode {
  return (
    <ul>
      {props.items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function NotesBody(props: {
  notes: VersionNotes
  covers: readonly { game: string; url: string }[]
}): ReactNode {
  const { notes, covers } = props
  const lists = [
    { title: t.changed, items: notes.changes },
    { title: t.fixed, items: notes.fixed ?? [] }
  ].filter((list) => list.items.length > 0)
  return (
    <>
      {notes.highlights?.map((h) => (
        <div key={h.title} className={styles['highlight']}>
          <Art art={h.art} covers={covers} />
          <div className={styles['grow']}>
            <h3 className={styles['highlightTitle']}>{h.title}</h3>
            <div className={styles['highlightText']}>{h.text}</div>
          </div>
        </div>
      ))}
      {lists.map(({ title, items }) => (
        <div key={title} className={styles['list']}>
          <h3>{title}</h3>
          <NoteList items={items} />
        </div>
      ))}
    </>
  )
}
