// What to know about the campaign being collected, as quiet text at the right of its lane: First
// until done, "2 won't finish" and Not linked. Small, they are only icons.
import type { CampaignView } from '@tdc/ipc-contract'
import { useId, useRef, useState, type ReactNode } from 'react'
import { clockTime, hoursMinutes } from '../format'
import { useLinkAccount } from '../linking'
import type { Platform } from '../platform'
import { strings } from '../strings'
import { DropArt } from '../ui/DropArt'
import { Icon } from '../ui/Icon'
import { useFit, useFitHeight } from '../ui/popover-hooks'
import ui from '../ui/ui.module.css'
import { laneText } from './lane-text'
import styles from './Lanes.module.css'
import { endsIn, type LaneDrop } from './model'

/** Goes before the rest until it's done; the x takes that back. */
export function FirstNote(props: { small: boolean; onUndo: () => void }): ReactNode {
  return (
    <span
      className={styles['note']}
      role="group"
      aria-label={laneText.first}
      title={props.small ? laneText.first : undefined}
    >
      <Icon name="zap" size={13} />
      {!props.small && laneText.first}
      <button
        type="button"
        className={styles['undoFirst']}
        aria-label={laneText.usualOrder}
        title={laneText.usualOrder}
        onClick={props.onUndo}
      >
        <Icon name="x" size={11} />
      </button>
    </span>
  )
}

/** Opens the game's website to link the account. */
export function NotLinkedNote(props: {
  game: string
  platform: Platform
  url: string | undefined
  small: boolean
}): ReactNode {
  const { game, platform, url } = props
  const link = useLinkAccount()
  return (
    <button
      type="button"
      className={`${styles['note']} ${styles['linkNote']}`}
      title={strings.link.tip}
      aria-label={strings.link.tagName(game)}
      onClick={() => link(game, platform, url)}
    >
      <Icon name="unlink" size={13} />
      {!props.small && <u>{strings.link.notLinked}</u>}
    </button>
  )
}

/** Pointing at it lists the drops that would finish too late, and how late each is. */
export function LateNote(props: {
  late: readonly LaneDrop[]
  /** All the drops still to get, the late ones too. */
  open: number
  campaign: CampaignView
  now: number
  small: boolean
}): ReactNode {
  const { late, open, campaign, now, small } = props
  const [active, setActive] = useState(false)
  const panel = useRef<HTMLSpanElement>(null)
  const id = useId()
  useFitHeight(panel, active)
  useFit(panel, active)
  const ends = endsIn(campaign, now)
  const none = late.length === open
  const words = none ? laneText.noneFinish : laneText.wontFinish(late.length)
  return (
    <button
      type="button"
      className={`${styles['note']} ${styles['lateNote']}`}
      aria-label={words}
      aria-describedby={active ? id : undefined}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
    >
      <Icon name="warn" size={13} />
      {small ? (none ? '' : late.length) : words}
      {active && (
        <span
          ref={panel}
          id={id}
          role="tooltip"
          className={[ui['pop'], styles['latePop'], small ? styles['endsHere'] : ''].join(' ')}
        >
          <span className={styles['lateTitle']}>
            {laneText.campaignEndsAt(clockTime(Date.parse(campaign.endsAt), now))}
          </span>
          <span className={styles['lateSub']}>{laneText.canFinish(open - late.length, open)}</span>
          {late.map((d) => (
            <span key={d.drop.id} className={styles['lateRow']}>
              <span className={`${ui['drop']} ${styles['lateArt']}`}>
                <DropArt url={d.drop.imageUrl} size="tile" />
              </span>
              <span className={`${styles['cut']} ${styles['grow']}`}>{d.drop.name}</span>
              <span className={`${styles['num']} ${styles['lateBy']}`}>
                {laneText.tooLate(hoursMinutes(Math.max(1, Math.round(d.due - ends))))}
              </span>
            </span>
          ))}
        </span>
      )}
    </button>
  )
}
