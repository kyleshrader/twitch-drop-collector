// A platform's mark: Twitch a purple square, Kick a green circle, so they differ by shape too.
import type { CSSProperties, ReactNode } from 'react'
import { PLATFORM_INFO, type Platform } from '../platform'
import styles from './ui.module.css'

export function PlatformMark(props: {
  platform: Platform
  large?: boolean
  /** Beside the platform's name, which already says it. */
  decorative?: boolean
  style?: CSSProperties
}): ReactNode {
  const { platform, large = false, decorative = false, style } = props
  const { name } = PLATFORM_INFO[platform]
  return (
    <span
      className={[styles['mark'], styles[platform], large ? styles['large'] : ''].join(' ')}
      style={style}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': name, title: name })}
    />
  )
}
