// The design's App-Update: the app update at the top of What's new.
import type { UpdateView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { useNow } from '../data'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Spinner } from '../ui/Spinner'
import styles from './Notes.module.css'
import { text } from './text'
import { useUpdateAction } from './update-action'
import { updateButtons, updateCard, updateState } from './update-state'

export function UpdateCard(props: { updates: UpdateView }): ReactNode {
  const { updates } = props
  const act = useUpdateAction()
  const state = updateState(updates)
  const { title, detail, icon, tone } = updateCard(updates, useNow())
  const percent = Math.round(updates.percent ?? 0)
  return (
    <div className={styles['update']} data-testid="update-card">
      {state === 'checking' && <Spinner size={18} style={{ color: 'var(--text-muted)' }} />}
      {icon && <Icon name={icon} size={20} className={tone && styles[tone]} />}
      <div className={styles['grow']}>
        <div className={styles['updateTitle']} role="status">
          {title}
        </div>
        {detail && <div className={styles['updateDetail']}>{detail}</div>}
        {state === 'downloading' && (
          <div className={styles['load']}>
            <span
              className={styles['bar']}
              role="progressbar"
              aria-label={text.update.bar}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <b style={{ width: `${percent}%` }} />
            </span>
            <span>{percent}%</span>
          </div>
        )}
      </div>
      <div className={styles['updateButtons']}>
        {updateButtons(state).map((b) => (
          <Button key={b.label} variant={b.variant} onClick={() => act(b.channel)}>
            {b.label}
          </Button>
        ))}
      </div>
    </div>
  )
}
