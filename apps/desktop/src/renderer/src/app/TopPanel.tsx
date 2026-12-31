// A panel hanging from the top bar, kept inside the window.
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useFit, useFitHeight } from './ui/popover-hooks'
import ui from './ui/ui.module.css'

export function TopPanel(props: {
  label: string
  className: string | undefined
  /** Opened from the keyboard: the first item gets focus, so arrows work straight away. */
  focus: boolean
  /** It sizes and scrolls itself. */
  fitted?: boolean
  children: ReactNode
}): ReactNode {
  const panel = useRef<HTMLDivElement>(null)
  useFitHeight(panel, !props.fitted)
  useFit(panel, true)
  const { focus } = props
  useLayoutEffect(() => {
    if (focus) {
      panel.current?.querySelector<HTMLElement>('button:not(:disabled), a[href]')?.focus()
    }
  }, [focus])
  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={props.label}
      data-keys="menu"
      className={`${ui['pop']} ${props.className}`}
    >
      {props.children}
    </div>
  )
}
