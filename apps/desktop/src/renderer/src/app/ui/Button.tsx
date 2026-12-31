// The design's buttons. Icon-only ones have a name, shown as their tooltip too.
import type { ComponentProps, ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import { buttonClass, type ButtonVariant } from './button-class'
import styles from './ui.module.css'

export function Button(props: ComponentProps<'button'> & { variant?: ButtonVariant }): ReactNode {
  const { variant, className, ...rest } = props
  return <button type="button" {...rest} className={buttonClass(variant, className)} />
}

export function IconButton(
  props: Omit<ComponentProps<'button'>, 'children'> & {
    label: string
    icon: IconName
    iconSize?: number
  }
): ReactNode {
  const { label, icon, iconSize = 16, className, ...rest } = props
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`${styles['iconButton']} ${className ?? ''}`}
    >
      <Icon name={icon} size={iconSize} />
    </button>
  )
}
