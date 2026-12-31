// A platform's mark: its own logo in one flat color (the design's assets/icons/brand-*.svg).
import type { CSSProperties, ReactNode } from 'react'
import { PLATFORM_INFO, type Platform } from '../platform'
import styles from './ui.module.css'

export function PlatformMark(props: {
  platform: Platform
  /** 10 beside text, 11 on a cover, 12 beside a title and in switches, 14 on sign-in buttons. */
  size?: number
  /** 12, beside a title. */
  large?: boolean
  /** Beside the platform's name, which already says it. */
  decorative?: boolean
  /** On a game's artwork, dark in both themes: the dark theme's colors. */
  onArt?: boolean
  /** White at half strength with a line through it: not collected. */
  off?: boolean
  /** Never seen on this platform. */
  faint?: boolean
  style?: CSSProperties
}): ReactNode {
  const {
    platform,
    large = false,
    size = large ? 12 : 10,
    decorative = false,
    onArt,
    off,
    faint,
    style
  } = props
  const { name } = PLATFORM_INFO[platform]
  const className = [
    styles['mark'],
    styles[platform],
    onArt ? styles['onDark'] : '',
    off ? styles['off'] : '',
    faint ? styles['faint'] : ''
  ]
  return (
    <span
      className={className.filter(Boolean).join(' ')}
      style={{ width: size, height: size, ...style }}
      data-platform={platform}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name, title: name })}
    >
      <svg viewBox={LOGOS[platform].viewBox} fill="currentColor" aria-hidden="true">
        <path d={LOGOS[platform].path} />
      </svg>
    </span>
  )
}

const LOGOS: Record<Platform, { viewBox: string; path: string }> = {
  // Phosphor Icons, twitch-logo (fill), MIT.
  twitch: {
    viewBox: '20 32 216 216',
    path: 'M208,32H48A16,16,0,0,0,32,48V192a16,16,0,0,0,16,16H64v32a8,8,0,0,0,13.12,6.15L122.9,208h42.2a16,16,0,0,0,10.25-3.71l42.89-35.75A15.93,15.93,0,0,0,224,156.25V48A16,16,0,0,0,208,32ZM128,136a8,8,0,0,1-16,0V88a8,8,0,0,1,16,0Zm48,0a8,8,0,0,1-16,0V88a8,8,0,0,1,16,0Z'
  },
  // Simple Icons, kick, CC0.
  kick: {
    viewBox: '0 0 24 24',
    path: 'M1.333 0h8v5.333H12V2.667h2.667V0h8v8H20v2.667h-2.667v2.666H20V16h2.667v8h-8v-2.667H12v-2.666H9.333V24h-8Z'
  }
}
