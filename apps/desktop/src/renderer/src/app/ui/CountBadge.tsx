// How many campaigns a game has had on a platform: a rounded square in the platform's color,
// Twitch first. Solid means one is running now.
import type { ReactNode } from 'react'
import { PLATFORM_INFO, type Platform } from '../platform'
import { strings } from '../strings'
import styles from './ui.module.css'

export function CountBadge(props: {
  platform: Platform
  count: number
  running: boolean
}): ReactNode {
  const { platform, count, running } = props
  const label = strings.badge(count, PLATFORM_INFO[platform].name, running)
  return (
    <span
      className={[styles['badge'], styles[platform], running ? styles['running'] : ''].join(' ')}
      role="img"
      aria-label={label}
      title={label}
    >
      <span className={styles['caps']}>{count}</span>
    </span>
  )
}

/** The counts on a cover, on their dark backing. */
export function BadgesOnArt(props: { children: ReactNode }): ReactNode {
  return <span className={styles['onArt']}>{props.children}</span>
}
