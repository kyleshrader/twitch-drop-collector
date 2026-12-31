// One drop shown large. An item with a clip turns, can be dragged round, and says so with an
// icon in the corner; until the clip plays, the still picture stays with a small line.
import { useState, type ReactNode } from 'react'
import { useItemView } from '../../live'
import { DropArt } from '../ui/DropArt'
import { Icon } from '../ui/Icon'
import { Spinner } from '../ui/Spinner'
import { useReducedMotion } from '../ui/turning'
import styles from './GamePage.module.css'
import { strings } from './strings'

const t = strings

export function Viewer(props: {
  url: string | undefined
  /** A clip already at hand. */
  video?: string | undefined
  label?: string
  className: string | undefined
}): ReactNode {
  const view = useItemView(props.url)
  const still = useReducedMotion()
  const video = still ? undefined : (props.video ?? view?.videoUrl)
  const [ready, setReady] = useState<string>()
  return (
    <span
      className={`${styles['viewer']} ${props.className ?? ''}`}
      title={video ? t.turn : undefined}
      onLoadedDataCapture={() => setReady(video)}
    >
      <span className={styles['fill']}>
        <DropArt url={props.url} size="large" video={props.video} label={props.label} turnable />
      </span>
      {video && ready === video && (
        <span className={styles['turnIcon']}>
          <Icon name="turn" />
        </span>
      )}
      {(video ? ready !== video : view?.downloading) && (
        <span className={styles['getting']} role="status">
          <Spinner size={12} />
          {t.getting}
        </span>
      )}
    </span>
  )
}
