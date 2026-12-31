// The one message bar (the design's App-Notice): an action that failed, or that can be undone.
// A new message replaces the old one.
import { useSyncExternalStore, useEffect, useState, type ReactNode } from 'react'
import { strings } from '../strings'
import { Button, IconButton } from './Button'
import { Icon } from './Icon'
import { currentMessage, messages, subscribe, UNDO_MS } from './message-store'
import styles from './ui.module.css'

/** Rendered once, in App. `up`: the bottom bar is showing. */
export function MessageBar(props: { up?: boolean }): ReactNode {
  const message = useSyncExternalStore(subscribe, currentMessage)
  // Waits while the pointer or focus is on it.
  const [heldId, setHeldId] = useState<number>()
  const held = heldId !== undefined && heldId === message?.id
  const setHeld = (on: boolean): void => setHeldId(on ? message?.id : undefined)
  useEffect(() => {
    if (message?.kind !== 'undo' || held) return
    const timer = window.setTimeout(() => {
      if (currentMessage()?.id === message.id) messages.close()
    }, UNDO_MS)
    return () => window.clearTimeout(timer)
  }, [message, held])
  if (!message) return null
  const bad = message.kind === 'failed'
  return (
    <div
      key={message.id}
      className={`${styles['note']} ${props.up ? styles['noteUp'] : ''}`}
      role={bad ? 'alert' : 'status'}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') messages.close()
      }}
    >
      <Icon
        name={bad ? 'circleX' : 'check'}
        style={{ color: bad ? 'var(--error)' : 'var(--success)' }}
      />
      <span className={styles['cut']}>{message.text}</span>
      {message.action && (
        <Button
          onClick={() => {
            const { run } = message.action!
            messages.close()
            run()
          }}
        >
          {message.action.label}
        </Button>
      )}
      <IconButton
        label={strings.message.dismiss}
        icon="x"
        iconSize={13}
        onClick={() => messages.close()}
      />
    </div>
  )
}
