// A drop's picture, the same everywhere apart from its size. Waiting: a thin border. Current: an
// accent border with a glow. Claimed: half opacity with a tick. Finished and waiting for a link:
// amber with a link. With `popover`, pointing at it or focusing it shows a large picture with its
// name, minutes and status, or the list of the drops that share its place.
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useItemView } from '../../live'
import { strings } from '../strings'
import { DropArt } from './DropArt'
import { Icon } from './Icon'
import { useFit } from './popover-hooks'
import styles from './ui.module.css'

export type DropState = 'waiting' | 'current' | 'claimed' | 'link'

/** Another drop at the same time, behind the same picture. */
export interface SharedDrop {
  name: string
  imageUrl?: string | undefined
  status?: string | undefined
}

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
  /** The others at the same time: a +1 badge, and the popover lists them all. */
  also?: readonly SharedDrop[] | undefined
  /** A claimed item that keeps turning: everywhere but Drops. */
  turns?: boolean
  /** Pointed at or focused, and when that ends. */
  onActive?: ((active: boolean) => void) | undefined
  style?: CSSProperties | undefined
}

export function DropPicture(props: DropPictureProps): ReactNode {
  const { name, state, size, popover = false, tick = true, also = [], onActive } = props
  const status = props.status ?? (state === 'link' ? strings.picture.link : undefined)
  const [active, setActive] = useState(false)
  const panel = useRef<HTMLSpanElement>(null)
  const shown = popover && active
  useFit(panel, shown)
  const set = (on: boolean): void => {
    setActive(on)
    onActive?.(on)
  }
  const own = status ? `${name}, ${status}` : name
  const label = [own, ...also.map((d) => d.name)].join(', ')
  const rust = useItemView(props.imageUrl) !== undefined
  const look = [
    styles['drop'],
    rust ? styles['rust'] : '',
    state === 'current' ? styles['current'] : '',
    state === 'claimed' ? styles['claimed'] : '',
    state === 'claimed' && !props.turns ? styles['still'] : '',
    state === 'link' ? styles['owedLink'] : ''
  ].join(' ')
  const style: CSSProperties = {
    width: size,
    height: size,
    ...(props.radius === undefined ? {} : { borderRadius: props.radius }),
    ...props.style
  }
  const mark = tick && (state === 'claimed' || state === 'link')
  const content = (
    <>
      <DropArt url={props.imageUrl} name={name} size={size > 60 ? 'card' : 'tile'} />
      {mark && (
        <span
          className={`${styles['tick']} ${state === 'link' ? styles['linkBadge'] : ''}`}
          style={{ boxShadow: `0 0 0 2px ${props.tickRing ?? 'var(--card)'}` }}
        >
          <Icon name={state === 'link' ? 'link' : 'check'} size={8} stroke={3.2} />
        </span>
      )}
      {also.length > 0 && (
        <span className={styles['more']}>{strings.picture.more(also.length)}</span>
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
      // Not while a row is dragged across it.
      onMouseEnter={(e) => e.buttons === 0 && set(true)}
      onMouseLeave={() => set(false)}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
    >
      {content}
      {shown && (
        <span ref={panel} className={`${styles['pop']} ${styles['dropPop']}`}>
          {also.length === 0 ? (
            <>
              <span className={styles['stage']}>
                <DropArt url={props.imageUrl} name={name} size="large" />
              </span>
              <span className={styles['dropName']}>{name}</span>
              <span className={styles['dropMeta']}>
                <span>{props.minutes}</span>
                <span>{status}</span>
              </span>
            </>
          ) : (
            [{ name, imageUrl: props.imageUrl, status }, ...also].map((drop, i) => (
              <span key={i} className={styles['popRow']}>
                <span className={styles['drop']} style={{ width: 36, height: 36 }}>
                  <DropArt url={drop.imageUrl} name={drop.name} />
                </span>
                <span className={styles['grow']}>
                  <span className={`${styles['dropName']} ${styles['cut']}`}>{drop.name}</span>
                  <span className={styles['dropMeta']}>{drop.status}</span>
                </span>
              </span>
            ))
          )}
        </span>
      )}
    </button>
  )
}
