// A small question over the dimmed window (the design's App-Dialog): the safe button first and
// focused, and Esc is the same as pressing it.
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './Button'
import type { ButtonVariant } from './button-class'
import styles from './ui.module.css'

export interface DialogButton {
  label: string
  onClick: () => void
  tone?: ButtonVariant
}

export function Dialog(props: {
  title: string
  body: ReactNode
  safe: DialogButton
  confirm: DialogButton
  /** Under the text: "Don’t ask again". */
  extra?: ReactNode
  width?: number
}): ReactNode {
  const { title, body, safe, confirm, extra, width = 420 } = props
  const panel = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const bodyId = useId()

  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null
    panel.current?.querySelector<HTMLElement>('[data-safe]')?.focus()
    return () => before?.focus()
  }, [])

  const dialog = (
    <div
      className={styles['veil']}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) safe.onClick()
      }}
    >
      <div
        ref={panel}
        className={styles['dialog']}
        style={{ width }}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-keys="menu"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            safe.onClick()
            return
          }
          if (event.key !== 'Tab') return
          // Focus stays inside the question.
          const all = [...panel.current!.querySelectorAll<HTMLElement>('button, input, a[href]')]
          const at = all.indexOf(document.activeElement as HTMLElement)
          const next = (at + (event.shiftKey ? -1 : 1) + all.length) % all.length
          event.preventDefault()
          all[next]?.focus()
        }}
      >
        <div className={styles['dialogText']}>
          <h2 id={titleId}>{title}</h2>
          <p id={bodyId}>{body}</p>
          {extra}
        </div>
        <div className={styles['dialogButtons']}>
          <Button variant={safe.tone ?? 'ghost'} data-safe onClick={safe.onClick}>
            {safe.label}
          </Button>
          <Button variant={confirm.tone ?? 'plain'} onClick={confirm.onClick}>
            {confirm.label}
          </Button>
        </div>
      </div>
    </div>
  )
  // Over the whole window, wherever it was asked from; inside the shell, for its colors.
  const shell = document.querySelector('[data-testid="next-ui"]')
  return shell ? createPortal(dialog, shell) : dialog
}
