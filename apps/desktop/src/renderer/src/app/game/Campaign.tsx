// A running campaign's row (the design's App-Campaign): what it's doing or why it isn't
// collected, and the button that acts on it.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { dateRange } from '../format'
import { PLATFORM_INFO, type PlatformCampaign } from '../platform'
import { buttonClass } from '../ui/button-class'
import { ChannelPicker } from '../ui/ChannelPicker'
import { DropPicture } from '../ui/DropPicture'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { useFitHeight } from '../ui/popover-hooks'
import ui from '../ui/ui.module.css'
import styles from './GamePage.module.css'
import { claimedCount, type DropLine, type Row, type RowFix } from './model'
import { strings } from './strings'

const t = strings

/** The channel list under its button, above it when there's more room. */
function Channels(props: {
  label: string
  button: ReactNode
  buttonClassName: string
  platform: PlatformCampaign['platform']
  campaignId: string
}): ReactNode {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const close = (): void => {
    setOpen(false)
    trigger.current?.focus()
  }
  useFitHeight(panel, open)
  useEffect(() => {
    if (!open) return
    const out = (event: PointerEvent): void => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', out, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', out, true)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <span className={styles['channels']} ref={box}>
      <button
        ref={trigger}
        type="button"
        className={props.buttonClassName}
        aria-label={props.label}
        title={props.label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {props.button}
      </button>
      {open && (
        <div ref={panel} className={`${ui['pop']} ${styles['channelPop']}`}>
          <ChannelPicker
            platform={props.platform}
            campaignId={props.campaignId}
            title={props.label}
            close={close}
          />
        </div>
      )}
    </span>
  )
}

export function CampaignHead(props: {
  campaign: PlatformCampaign
  /** Absent until the settings have loaded. */
  row: Row | undefined
  game: string
  lines: readonly DropLine[]
  open: boolean
  onToggle: () => void
  onFix: (fix: RowFix) => void
  onCollect: () => void
}): ReactNode {
  const { campaign: c, row, lines, open } = props
  const platform = PLATFORM_INFO[c.platform].name
  const fix = row?.fix
  const amber = fix === 'linkOwed'
  const linking = fix === 'link' || amber
  return (
    <div className={styles['campaignRow']}>
      <button
        type="button"
        className={styles['head']}
        aria-expanded={open}
        onClick={props.onToggle}
      >
        <Icon name="right" size={13} className={styles['chevron']} />
        <PlatformMark platform={c.platform} />
        <span className={`${ui['cut']} ${styles['campaignName']}`} title={c.name}>
          {c.name}
        </span>
        {row && (
          <span className={`${styles['chip']} ${styles[`chip-${row.chip.tone}`] ?? ''}`}>
            {row.chip.text}
          </span>
        )}
        {row?.why && (
          <span
            className={`${ui['cut']} ${styles['why']} ${row.state === 'owed' ? styles['warn'] : ''}`}
            title={row.why}
          >
            {row.why}
          </span>
        )}
        {row?.unlinked && (
          <span className={styles['unlinked']} title={t.unlinkedTip}>
            <Icon name="unlink" size={12} />
            <span className={ui['caps']}>{t.unlinked}</span>
          </span>
        )}
        <span className={ui['grow']} />
        {!open && (
          <span className={styles['pictures']}>
            {lines.slice(0, 6).map((line) => (
              <DropPicture
                key={line.drop.id}
                name={line.drop.name}
                imageUrl={line.drop.imageUrl}
                state={line.state}
                size={28}
                tick={false}
              />
            ))}
          </span>
        )}
        <span className={styles['dates']}>{dateRange(c.startsAt, c.endsAt)}</span>
        <span className={styles['got']}>{t.dropCount(claimedCount(c), c.drops.length)}</span>
      </button>
      <span className={styles['gap']} />
      {fix && (
        <button
          type="button"
          className={buttonClass(amber ? 'fix' : 'plain')}
          onClick={() => props.onFix(fix)}
        >
          {fix === 'turnOn' ? t.fix.turnOn(platform) : t.fix[fix]}
          {linking && <Icon name="external" size={13} />}
        </button>
      )}
      {row?.collectNow && (
        <button
          type="button"
          className={buttonClass()}
          title={t.collectNowTip(platform)}
          onClick={props.onCollect}
        >
          <Icon name="zap" size={13} />
          {t.collectNow}
        </button>
      )}
      {row?.channels && (
        <Channels
          label={row.channels === 'change' ? t.changeChannel : t.watchChannel}
          buttonClassName={buttonClass(
            'plain',
            row.channels === 'change' ? styles['changeButton'] : styles['watchButton']
          )}
          platform={c.platform}
          campaignId={c.id}
          button={
            <>
              <Icon name={row.channels === 'change' ? 'swap' : 'channel'} size={13} />
              {row.channels === 'change' && t.change}
            </>
          }
        />
      )}
    </div>
  )
}
