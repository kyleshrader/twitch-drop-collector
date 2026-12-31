import styles from './ui.module.css'

export type ButtonVariant = 'plain' | 'ghost' | 'onArtwork' | 'go' | 'fix' | 'primary'

/** The class for a link or a popover's trigger that looks like a button. */
export const buttonClass = (variant: ButtonVariant = 'plain', more = ''): string =>
  [styles['btn'], variant === 'plain' ? '' : styles[variant], more].filter(Boolean).join(' ')
