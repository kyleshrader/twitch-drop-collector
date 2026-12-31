// A drop's picture, the same everywhere apart from its size. Waiting: a thin border. Current: an
// accent border with a glow. Claimed: half opacity with a tick. With `popover`, pointing at it or
// focusing it shows a large picture with its name, minutes and status.
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DropArt } from './DropArt'
import { Icon } from './Icon'
import { useFit } from './popover-hooks'
import styles from './ui.module.css'

export type DropState = 'waiting' | 'current' | 'claimed'

export interface DropPictureProps {
  name: string
  imageUrl?: string | undefined
  state: DropState
  size: number
  /** 5 unless said; 3 on the smallest pictures. */
  radius?: number
  /** "Claimed", "22 m left" or "Due Wed 6:00 PM": in its name and its popover. */
  status?: string | undefined
  /** "38 / 60 min", in the popover. */
  minutes?: string | undefined
  popover?: boolean
  /** The claimed tick; off where the row already says so. */
  tick?: boolean
  /** The color around the tick: what the picture sits on. */
  tickRing?: string
  /** Pointed at or focused, and when that ends. */
  onActive?: ((active: boolean) => void) | undefined
  style?: CSSProperties | undefined
}

export function DropPicture(props: DropPictureProps): ReactNode {
  const { name, state, size, status, popover = false, tick = true, onActive } = props
  const [active, setActive] = useState(false)
  const panel = useRef<HTMLSpanElement>(null)
  const shown = popover && active
  useFit(panel, shown)
  const set = (on: boolean): void => {
    setActive(on)
    onActive?.(on)
  }
  const label = status ? `${name}, ${status}` : name
  const look = [
    styles['drop'],
    state === 'current' ? styles['current'] : '',
    state === 'claimed' ? styles['claimed'] : ''
  ].join(' ')
  const style: CSSProperties = {
    width: size,
    height: size,
    ...(props.radius === undefined ? {} : { borderRadius: props.radius }),
    ...props.style
  }
  const content = (
    <>
      <DropArt url={props.imageUrl} size={size > 60 ? 'card' : 'tile'} />
      {state === 'claimed' && tick && (
        <span
          className={styles['tick']}
          style={{ boxShadow: `0 0 0 2px ${props.tickRing ?? 'var(--card)'}` }}
        >
          <Icon name="check" size={8} stroke={3.2} />
        </span>
      )}
    </>
  )
  if (!popover && !onActive) {
    return (
      <span className={look} style={style} role="img" aria-label={label} title={label}>
        {content}
      </span>
    )
  }
  return (
    <button
      type="button"
      className={look}
      style={style}
      aria-label={label}
      onMouseEnter={() => set(true)}
      onMouseLeave={() => set(false)}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
    >
      {content}
      {shown && (
        <span ref={panel} className={`${styles['pop']} ${styles['dropPop']}`}>
          <span className={styles['stage']}>
            <DropArt url={props.imageUrl} size="large" />
          </span>
          <span className={styles['dropName']}>{name}</span>
          <span className={styles['dropMeta']}>
            <span>{props.minutes}</span>
            <span>{status}</span>
          </span>
        </span>
      )}
    </button>
  )
}
