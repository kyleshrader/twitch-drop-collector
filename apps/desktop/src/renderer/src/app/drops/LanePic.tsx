// A drop on the axis. Drops that would overlap share one picture with a +N badge, and its popover
// lists them all.
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DropArt } from '../ui/DropArt'
import { Icon } from '../ui/Icon'
import { useFit } from '../ui/popover-hooks'
import ui from '../ui/ui.module.css'
import { laneText } from './lane-text'
import styles from './Lanes.module.css'

export interface PicDrop {
  id: string
  name: string
  imageUrl: string | undefined
  /** "Claimed", "22 m left" or "Due Wed 6:00 PM". */
  status: string
  /** "38 / 60 min". */
  minutes: string
}

export type PicState = 'waiting' | 'current' | 'claimed' | 'owed'

export function LanePic(props: {
  drops: readonly PicDrop[]
  size: number
  state: PicState
  onActive?: ((id: string | undefined) => void) | undefined
  style?: CSSProperties
}): ReactNode {
  const { drops, size, state, onActive } = props
  const [active, setActive] = useState(false)
  const panel = useRef<HTMLSpanElement>(null)
  useFit(panel, active)
  const first = drops[0]!
  const several = drops.length > 1
  const set = (on: boolean): void => {
    setActive(on)
    onActive?.(on ? first.id : undefined)
  }
  const done = state === 'claimed' || state === 'owed'
  return (
    <button
      type="button"
      className={[
        ui['drop'],
        state === 'current' ? ui['current'] : '',
        state === 'claimed' ? ui['claimed'] : '',
        state === 'owed' ? styles['owed'] : ''
      ].join(' ')}
      style={{ width: size, height: size, ...props.style }}
      aria-label={several ? drops.map((d) => d.name).join(', ') : `${first.name}, ${first.status}`}
      onMouseEnter={() => set(true)}
      onMouseLeave={() => set(false)}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
    >
      <DropArt url={first.imageUrl} size="tile" />
      {done && (
        <span
          className={`${ui['tick']} ${state === 'owed' ? styles['linkBadge'] : ''}`}
          style={{ boxShadow: '0 0 0 2px var(--section)' }}
        >
          <Icon name={state === 'owed' ? 'link' : 'check'} size={8} stroke={3.2} />
        </span>
      )}
      {several && size >= 26 && (
        <span className={styles['more']}>{laneText.moreDrops(drops.length - 1)}</span>
      )}
      {active && (
        <span ref={panel} className={`${ui['pop']} ${ui['dropPop']}`}>
          {several ? (
            drops.map((d) => (
              <span key={d.id} className={styles['setRow']}>
                <span className={`${ui['drop']} ${styles['setArt']}`}>
                  <DropArt url={d.imageUrl} size="tile" />
                </span>
                <span className={styles['grow']}>
                  <span className={`${styles['cut']} ${styles['setName']}`}>{d.name}</span>
                  <span className={`${styles['num']} ${styles['setStatus']}`}>{d.status}</span>
                </span>
              </span>
            ))
          ) : (
            <>
              <span className={ui['stage']}>
                <DropArt url={first.imageUrl} size="large" />
              </span>
              <span className={ui['dropName']}>{first.name}</span>
              <span className={ui['dropMeta']}>
                <span>{first.minutes}</span>
                <span>{first.status}</span>
              </span>
            </>
          )}
        </span>
      )}
    </button>
  )
}
