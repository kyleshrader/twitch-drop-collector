// A block standing in for content while it loads.
import type { CSSProperties, ReactNode } from 'react'
import styles from './ui.module.css'

export function Placeholder(props: {
  width: number | string
  height: number | string
  radius?: number
  style?: CSSProperties
}): ReactNode {
  const { width, height, radius, style } = props
  return (
    <span
      className={styles['placeholder']}
      style={{
        width,
        height,
        ...(radius === undefined ? {} : { borderRadius: radius }),
        ...style
      }}
      aria-hidden="true"
    />
  )
}
