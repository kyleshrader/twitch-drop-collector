// The rows of a menu.
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import styles from './ui.module.css'

export function MenuItem(props: {
  icon?: IconName
  /** A choice: its tick shows when on, and keeps its place when not. */
  checked?: boolean
  /** The tick's sign, where it says something else: the channel the app chose plays. */
  mark?: IconName
  /** Semibold: what is on now. */
  strong?: boolean
  /** Shown but can't be chosen, with its reason still readable. */
  unavailable?: boolean
  /** At the right: a viewer count, or the sign that it opens the browser. */
  end?: ReactNode
  disabled?: boolean
  label?: string
  title?: string | undefined
  onClick?: () => void
  children: ReactNode
}): ReactNode {
  const { icon, checked, end } = props
  return (
    <button
      type="button"
      className={styles['item']}
      disabled={props.disabled}
      aria-label={props.label}
      title={props.title}
      aria-pressed={checked}
      aria-disabled={props.unavailable}
      onClick={props.unavailable ? undefined : props.onClick}
    >
      {icon && <Icon name={icon} />}
      {checked !== undefined && (
        <Icon
          name={props.mark ?? 'check'}
          className={styles['menuTick']}
          style={{ opacity: checked ? 1 : 0 }}
        />
      )}
      <span
        className={`${styles['grow']} ${styles['cut']}`}
        style={props.strong ? { fontWeight: 600 } : undefined}
      >
        {props.children}
      </span>
      {end}
    </button>
  )
}

export const MenuRule = (): ReactNode => <hr className={styles['rule']} />
export const MenuLabel = (props: { children: ReactNode }): ReactNode => (
  <div className={styles['label']}>{props.children}</div>
)
