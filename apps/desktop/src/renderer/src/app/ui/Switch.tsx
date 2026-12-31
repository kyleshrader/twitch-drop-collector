// The design's switches. With a platform, the knob is its logo and the on color is its own.
import type { CSSProperties, ReactNode } from 'react'
import type { Platform } from '../platform'
import { PlatformMark } from './PlatformMark'
import styles from './ui.module.css'

export function Switch(props: {
  platform?: Platform
  checked: boolean
  onChange: (checked: boolean) => void
  /** Its accessible name. */
  label: string
  /** 'sm' is 28 × 16; a platform's switch is 38 × 22. */
  size?: 'sm' | 'md'
  title?: string
  disabled?: boolean
  style?: CSSProperties
}): ReactNode {
  const { platform, checked, onChange, label, size = 'md', title, disabled, style } = props
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      disabled={disabled}
      style={style}
      className={
        platform
          ? `${styles['knobSwitch']} ${styles[platform]}`
          : `${styles['switch']} ${size === 'sm' ? styles['small'] : ''}`
      }
      onClick={() => onChange(!checked)}
    >
      {platform && (
        <span className={styles['knob']}>
          <PlatformMark platform={platform} size={12} decorative />
        </span>
      )}
    </button>
  )
}
