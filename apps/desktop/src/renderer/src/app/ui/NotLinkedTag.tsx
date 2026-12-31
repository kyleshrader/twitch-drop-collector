// "Not linked" beside a campaign: pressing it opens the game's website to link the account.
import type { ReactNode } from 'react'
import { useLinkAccount } from '../linking'
import type { Platform } from '../platform'
import { strings } from '../strings'
import { Icon } from './Icon'
import styles from './ui.module.css'

export function NotLinkedTag(props: {
  game: string
  platform: Platform
  url?: string | undefined
  /** The icon alone. */
  compact?: boolean
}): ReactNode {
  const { game, platform, url, compact } = props
  const link = useLinkAccount()
  return (
    <button
      type="button"
      className={[styles['tag'], styles['dashed'], compact ? styles['iconOnly'] : ''].join(' ')}
      title={strings.link.tip}
      aria-label={strings.link.tagName(game)}
      onClick={(event) => {
        event.stopPropagation()
        link(game, platform, url)
      }}
    >
      <Icon name="unlink" size={12} />
      {!compact && <span className={styles['caps']}>{strings.link.notLinked}</span>}
    </button>
  )
}
