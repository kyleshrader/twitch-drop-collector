// A section's heading: the arrow folds it, then its name and count; the rest of the row after.
import type { ReactNode } from 'react'
import { strings } from '../strings'
import { Icon } from './Icon'
import styles from './ui.module.css'

export function SectionHeading(props: {
  title: string
  /** For the section's aria-labelledby. */
  id?: string
  count?: number
  open: boolean
  onToggle: () => void
  /** The id of what folds. */
  controls?: string
  marginBottom?: number
  children?: ReactNode
}): ReactNode {
  const { title, id, count, open, onToggle, controls, marginBottom = 6 } = props
  const label = open ? strings.section.collapse(title) : strings.section.expand(title)
  return (
    <div className={styles['heading']} style={{ marginBottom, flexWrap: 'wrap', rowGap: 6 }}>
      <h2>
        <button
          type="button"
          className={`${styles['fold']} ${open ? '' : styles['shut']}`}
          aria-label={label}
          title={label}
          aria-expanded={open}
          aria-controls={controls}
          onClick={onToggle}
        >
          <Icon name="down" size={13} />
        </button>
        <span id={id}>{title}</span>
        {count !== undefined && <span className={styles['count']}>{count}</span>}
      </h2>
      {props.children}
    </div>
  )
}
