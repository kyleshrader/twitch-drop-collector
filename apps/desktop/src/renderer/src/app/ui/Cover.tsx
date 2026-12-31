// A game's box art (3:4), or its letter when there is none or it can't load.
import { imageSrc } from '@tdc/ipc-contract'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { letterCover } from './cover-art'
import styles from './ui.module.css'

export function Cover(props: {
  game: string
  url?: string | undefined
  /** Pixels; without a height it follows the width at 3:4. A width of '100%' fills. */
  width: number | string
  height?: number | string
  radius?: number
  /** The letter's size; by default it follows a pixel width. */
  letterSize?: number
  /** Around the letter, where the design gives its own. */
  letterPadding?: string
  /** Named for a screen reader; decorative without. */
  alt?: string
  className?: string | undefined
  style?: CSSProperties
}): ReactNode {
  const { game, url, width, height, radius, alt, className = '' } = props
  const [failed, setFailed] = useState<string>()
  const box: CSSProperties = {
    width,
    ...(height === undefined ? { aspectRatio: '3 / 4', height: 'auto' } : { height }),
    ...(radius === undefined ? {} : { borderRadius: radius }),
    ...props.style
  }
  if (url && failed !== url) {
    return (
      <img
        className={`${styles['cover']} ${className}`}
        style={box}
        src={imageSrc(url)}
        alt={alt ?? ''}
        loading="lazy"
        draggable={false}
        onError={() => setFailed(url)}
      />
    )
  }
  const { letter, background } = letterCover(game)
  const px = typeof width === 'number' ? width : 136
  const size = props.letterSize ?? Math.round(px >= 100 ? 64 : Math.max(12, px * 0.56))
  return (
    <span
      className={`${styles['letter']} ${className}`}
      style={{
        ...box,
        background,
        fontSize: size,
        padding: props.letterPadding ?? `${Math.round(size * 0.18)}px ${Math.round(size * 0.26)}px`
      }}
      {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
    >
      {letter}
    </span>
  )
}
