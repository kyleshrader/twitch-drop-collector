// The rows of a menu.
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import styles from './ui.module.css'

export function MenuItem(props: {
  icon?: IconName
  /** A choice: its tick shows when on, and keeps its place when not. */
  checked?: boolean
  /** At the right: a viewer count, or the sign that it opens the browser. */
  end?: ReactNode
  disabled?: boolean
  label?: string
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
      aria-pressed={checked}
      onClick={props.onClick}
    >
      {icon && <Icon name={icon} />}
      {checked !== undefined && (
        <Icon name="check" className={styles['menuTick']} style={{ opacity: checked ? 1 : 0 }} />
      )}
      <span className={`${styles['grow']} ${styles['cut']}`}>{props.children}</span>
      {end}
    </button>
  )
}

export const MenuRule = (): ReactNode => <hr className={styles['rule']} />
export const MenuLabel = (props: { children: ReactNode }): ReactNode => (
  <div className={styles['label']}>{props.children}</div>
)
