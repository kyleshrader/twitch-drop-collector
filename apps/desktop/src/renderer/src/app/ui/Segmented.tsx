// A few choices side by side, one of them on. Arrows move between them.
import type { ReactNode } from 'react'
import type { Platform } from '../platform'
import { PlatformMark } from './PlatformMark'
import styles from './ui.module.css'

export function Segmented<T extends string>(props: {
  label: string
  options: readonly { value: T; label: string; mark?: Platform }[]
  value: T
  onChange: (value: T) => void
}): ReactNode {
  return (
    <div className={styles['seg']} role="group" aria-label={props.label} data-keys="row">
      {props.options.map(({ value, label, mark }) => (
        <button
          key={value}
          type="button"
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
        >
          {mark && <PlatformMark platform={mark} decorative />}
          {label}
        </button>
      ))}
    </div>
  )
}
