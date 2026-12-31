import type { CSSProperties, ReactNode } from 'react'
import styles from './ui.module.css'

export function ProgressBar(props: {
  label: string
  /** 0 to 100. */
  value: number
  /** The fill; accent unless said (grey when paused, success when claimed). */
  color?: string | undefined
  track?: string
  style?: CSSProperties
}): ReactNode {
  const value = Math.max(0, Math.min(100, props.value))
  return (
    <div
      className={styles['progress']}
      style={{ background: props.track, ...props.style }}
      role="progressbar"
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
    >
      <b style={{ width: `${value}%`, background: props.color }} />
    </div>
  )
}
