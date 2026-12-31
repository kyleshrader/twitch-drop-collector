import type { CSSProperties, ReactNode } from 'react'
import styles from './ui.module.css'

export function Spinner(props: { size?: number; style?: CSSProperties }): ReactNode {
  const { size = 14, style } = props
  return (
    <span
      className={styles['spin']}
      style={{ width: size, height: size, ...style }}
      aria-hidden="true"
    />
  )
}
