// What a drop looks like, inside its picture: the still picture, and over it the item turning
// when there's a clip of it (Rust). Small places play a sheet of frames, large ones the clip.
import { imageSrc, ITEM_SHEETS, type ItemView } from '@tdc/ipc-contract'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode
} from 'react'
import { useItemView } from '../../live'
import { strings } from '../strings'
import { Icon } from './Icon'
import { draggedTime, turnOffset } from './item-frames'
import { Spinner } from './Spinner'
import { useReducedMotion, watchTurning } from './turning'
import styles from './ui.module.css'

/** Up to about 60 px, a card, or big enough for the clip itself. */
export type ArtSize = 'tile' | 'card' | 'large'

const sourceOf = (view: ItemView | undefined, size: ArtSize): string | undefined =>
  size === 'large' ? view?.videoUrl : size === 'card' ? view?.cardUrl : view?.tileUrl

/** One full turn of a sheet: the frames along a row, and the rows. */
function Sheet(props: {
  src: string
  kind: 'tile' | 'card'
  seconds: number
  /** Where in the turn it starts. */
  offset: number
  onReady: () => void
  onFail: () => void
}): ReactNode {
  const { src, kind, seconds, offset, onReady, onFail } = props
  // A background says nothing about loading, so the picture is fetched beside it.
  const load = useEffectEvent((ok: boolean) => (ok ? onReady() : onFail()))
  useEffect(() => {
    const image = new Image()
    image.onload = () => load(true)
    image.onerror = () => load(false)
    image.src = src
    return () => {
      image.onload = image.onerror = null
    }
  }, [src])
  return (
    <span className={styles['cell']}>
      <span
        className={`${styles['cell']} ${styles[`sheet-${kind}`]}`}
        style={{
          backgroundImage: `url("${src}")`,
          animationDuration: `${seconds / ITEM_SHEETS[kind].rows}s, ${seconds}s`,
          animationDelay: `-${offset}s`
        }}
      />
    </span>
  )
}

/** Dragging the clip sideways turns the item. */
function useDragTurn(): {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
} {
  const from = useRef<{ x: number; time: number; video: HTMLVideoElement }>(undefined)
  const drop = (): void => {
    void from.current?.video.play().catch(() => {})
    from.current = undefined
  }
  return {
    onPointerDown(event) {
      const video = event.currentTarget.querySelector('video')
      if (event.button !== 0 || !video?.duration) return
      event.currentTarget.setPointerCapture(event.pointerId)
      video.pause()
      from.current = { x: event.clientX, time: video.currentTime, video }
    },
    onPointerMove(event) {
      const start = from.current
      if (!start) return
      const { video, time, x } = start
      video.currentTime = draggedTime(time, event.clientX - x, video.duration)
    },
    onPointerUp: drop,
    onPointerCancel: drop
  }
}

export function DropArt(props: {
  url?: string | undefined
  size?: ArtSize
  /** A clip already at hand, for a large picture. */
  video?: string | undefined
  /** Names the clip, where it's more than decoration. */
  label?: string
  turnable?: boolean
  /** The drop's or item's name: its turn starts at a point of its own. */
  name?: string | undefined
}): ReactNode {
  const { url, size = 'tile', label, turnable = false } = props
  const view = useItemView(url)
  const still = useReducedMotion()
  const drag = useDragTurn()
  const [failed, setFailed] = useState<string>()
  const [broken, setBroken] = useState<string>()
  const [ready, setReady] = useState<string>()
  const wanted = still ? undefined : (size === 'large' && props.video) || sourceOf(view, size)
  const source = wanted === broken ? undefined : wanted
  const playing = source !== undefined && ready === source
  const picture = url !== undefined && failed !== url
  return (
    <span
      className={[
        styles['art'],
        source && turnable ? styles['turnable'] : '',
        playing && size !== 'large' ? styles['rustArt'] : '',
        view?.downloading ? styles['waitingArt'] : ''
      ].join(' ')}
      ref={source ? watchTurning : undefined}
      {...(turnable ? drag : {})}
    >
      {picture && (
        <img
          className={`${styles['stillArt']} ${playing ? styles['covered'] : ''}`}
          src={imageSrc(url)}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setFailed(url)}
        />
      )}
      {!picture && !playing && (
        <span className={styles['noPicture']}>
          <Icon name="gift" />
        </span>
      )}
      {source && (
        <span className={`${styles['motion']} ${playing ? '' : styles['covered']}`}>
          {size === 'large' ? (
            <video
              key={source}
              src={source}
              {...(label ? { 'aria-label': label } : { 'aria-hidden': true })}
              loop
              muted
              playsInline
              // Play and pause follow what's in sight (turning.ts); one that loads late starts here.
              // Not on canplay: every seek of a drag would start it again.
              onLoadedData={(event) => {
                setReady(source)
                const video = event.currentTarget
                if (!video.closest('[data-still]')) void video.play().catch(() => {})
              }}
              onError={() => setBroken(source)}
            />
          ) : (
            <Sheet
              key={source}
              src={source}
              kind={size}
              seconds={view!.seconds!}
              offset={turnOffset(props.name ?? url ?? source)}
              onReady={() => setReady(source)}
              onFail={() => setBroken(source)}
            />
          )}
        </span>
      )}
      {/* The viewer (turnable) says it in its own size. */}
      {size === 'large' && !turnable && !props.video && view?.downloading && (
        <span className={styles['getting']} role="status">
          <Spinner size={12} />
          {strings.picture.getting}
        </span>
      )}
    </span>
  )
}
