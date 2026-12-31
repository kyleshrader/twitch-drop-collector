// One setting: what it is, a line about it, and its control at the end.
import type { ReactNode } from 'react'
import { Switch } from '../ui/Switch'
import styles from './Settings.module.css'

export function Row(props: {
  title: string
  note?: ReactNode
  /** Before the title, for a platform. */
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
          <span>{title}</span>
        </div>
        {note && <div className={styles['note']}>{note}</div>}
      </div>
      {children}
    </div>
  )
}

export function SwitchRow(props: {
  title: string
  note?: string | undefined
  on: boolean
  onChange: (on: boolean) => void
}): ReactNode {
  return (
    <Row title={props.title} note={props.note}>
      <Switch label={props.title} checked={props.on} onChange={props.onChange} />
    </Row>
  )
}
