// A small label: 20 high, 12 px. Dashed for a game without a link.
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import styles from './ui.module.css'

export type TagTone = 'plain' | 'now' | 'next' | 'ok' | 'error' | 'warning'

export function Tag(props: {
  icon?: IconName
  dashed?: boolean
  tone?: TagTone
  title?: string
  children: ReactNode
}): ReactNode {
  const { icon, dashed, tone = 'plain', title } = props
  return (
    <span
      className={[styles['tag'], dashed ? styles['dashed'] : styles[`tag-${tone}`]].join(' ')}
      title={title}
    >
      {icon && <Icon name={icon} size={12} />}
      <span className={styles['caps']}>{props.children}</span>
    </span>
  )
}
