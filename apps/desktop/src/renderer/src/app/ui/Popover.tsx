// A button that opens a panel or menu under it (or over it). Enter or Space opens it with its
// first item focused; arrows move between items (keyboard.ts); Escape and outside clicks close it.
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useDismiss, useFit, useFitHeight } from './popover-hooks'
import styles from './ui.module.css'

export interface PopoverProps {
  /** The button's and panel's name. */
  label: string
  /** The button's content. */
  button: ReactNode
  buttonClass?: string | undefined
  buttonStyle?: CSSProperties
  /** The button has no text of its own: show the label, or this, as its tooltip. */
  tooltip?: boolean | string
  shortcut?: string
  /** Which edge of the button the panel lines up with. */
  align?: 'start' | 'end'
  up?: boolean
  /** Between the button and the panel. */
  gap?: number
  width?: number
  /** A menu's padding and type (the default), or a bare panel. */
  menu?: boolean
  panelClass?: string | undefined
  children: (close: () => void) => ReactNode
}

export function Popover(props: PopoverProps): ReactNode {
  const { label, button, align = 'start', up = false, gap = 6, width, menu = true } = props
  const [open, setOpen] = useState(false)
  const byKeyboard = useRef(false)
  const wrap = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  useDismiss(wrap, open, () => setOpen(false))
  useFitHeight(panel, open)
  useFit(panel, open)
  useLayoutEffect(() => {
    if (open && byKeyboard.current) {
      panel.current?.querySelector<HTMLElement>('button:not(:disabled), a[href]')?.focus()
    }
  }, [open])

  const close = (): void => {
    if (document.getElementById(id)?.contains(document.activeElement)) {
      document.getElementById(`${id}-button`)?.focus()
    }
    setOpen(false)
  }

  return (
    <span className={styles['anchor']} ref={wrap}>
      <button
        type="button"
        id={`${id}-button`}
        className={props.buttonClass}
        style={props.buttonStyle}
        aria-label={label}
        title={props.tooltip === true ? label : props.tooltip || undefined}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-keyshortcuts={props.shortcut}
        onClick={(event) => {
          // detail is 0 for Enter, Space and clicks from code (a shortcut).
          byKeyboard.current = event.detail === 0
          setOpen((was) => !was)
        }}
      >
        {button}
      </button>
      {open && (
        <div
          id={id}
          ref={panel}
          role="dialog"
          aria-label={label}
          data-keys="menu"
          className={[styles['pop'], menu ? styles['menu'] : '', props.panelClass].join(' ')}
          style={{
            width,
            [align === 'end' ? 'right' : 'left']: 0,
            [up ? 'bottom' : 'top']: `calc(100% + ${gap}px)`
          }}
        >
          {props.children(close)}
        </div>
      )}
    </span>
  )
}
