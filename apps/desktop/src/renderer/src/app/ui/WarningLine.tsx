// An amber line saying why, with a button that fixes it when there is one.
import type { CSSProperties, ReactNode } from 'react'
import { Button } from './Button'
import { Icon } from './Icon'
import styles from './ui.module.css'

export function WarningLine(props: {
  text: string
  fix?: { label: string; onClick: () => void; disabled?: boolean } | undefined
  style?: CSSProperties
}): ReactNode {
  const { text, fix, style } = props
  return (
    <div className={styles['warnLine']} style={style}>
      <Icon name="warn" size={15} />
      <span className={`${styles['grow']} ${styles['cut']}`} title={text}>
        {text}
      </span>
      {fix && (
        <Button variant="fix" style={{ height: 24 }} disabled={fix.disabled} onClick={fix.onClick}>
          <Icon name="up" size={13} />
          {fix.label}
        </Button>
      )}
    </div>
  )
}
