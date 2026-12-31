// The bottom line: the next campaign, and the next six when open. The same order as Drops.
import type { SettingsView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { useNow } from '../data'
import { boxArtOf } from '../drops/art'
import {
  endsIn,
  groupByGame,
  layoutOf,
  rowsOf,
  stoppedOf,
  type Row,
  type Side
} from '../drops/model'
import { wontFinishText } from '../drops/text'
import { barStrings } from '../bar-strings'
import { NONE } from '../format'
import { Cover } from '../ui/Cover'
import { DropPicture } from '../ui/DropPicture'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import styles from './Mini.module.css'
import { isFarOff, startClock } from './model'

const t = barStrings.mini
const ROWS = 6
const PICTURES = 4

function NextRow(props: { row: Row; side: Side; now: number; wide: boolean }): ReactNode {
  const { row, side, now, wide } = props
  const { campaign, entry, platform } = row
  const left = row.drops.filter((d) => !d.drop.claimed)
  // Stopped, the times are unknown: paused says so, anything else shows a dash.
  const stopped = stoppedOf(side)
  const running = stopped === undefined || stopped === 'paused'
  const warning =
    entry.warning && running
      ? wontFinishText(entry.needMinutes, endsIn(campaign, now), row.start)
      : undefined
  const claimed = row.drops.length - left.length
  return (
    <div
      className={styles['nextRow']}
      title={warning ?? `${campaign.name}, ${claimed} of ${row.drops.length}`}
    >
      <span className={`${styles['start']} ${wide ? styles['wide'] : ''}`}>
        {stopped === 'paused' ? barStrings.bar.paused : stopped ? NONE : startClock(row.start, now)}
      </span>
      <PlatformMark platform={platform} />
      <Cover
        game={campaign.game}
        url={boxArtOf(side.miner, campaign)}
        width={24}
        height={32}
        radius={2}
      />
      <span className={`${styles['nextName']} ${styles['cut']}`} title={campaign.game}>
        {campaign.game}
      </span>
      {warning && (
        <span className={styles['warn']} role="img" aria-label={warning}>
          <Icon name="warn" size={15} />
        </span>
      )}
      <span className={styles['pictures']}>
        {left.slice(0, PICTURES).map((d) => (
          <DropPicture
            key={d.drop.id}
            name={d.drop.name}
            imageUrl={d.drop.imageUrl}
            state="waiting"
            size={26}
            radius={4}
          />
        ))}
        {left.length > PICTURES && (
          <span className={styles['more']}>+{left.length - PICTURES}</span>
        )}
      </span>
    </div>
  )
}

export function NextUp(props: {
  settings: SettingsView
  sides: readonly Side[]
  open: boolean
  onOpen: (open: boolean) => void
}): ReactNode {
  const { settings, sides, open } = props
  const now = useNow()
  const inOrder = rowsOf(sides)
  const grouped =
    layoutOf(
      settings,
      sides.map((s) => s.platform)
    ) === 'games'
  const rows = grouped ? groupByGame(inOrder) : inOrder
  const first = rows[0]
  if (!first) return null
  const firstStopped = stoppedOf(sides.find((s) => s.platform === first.platform)!)
  const shown = rows.slice(0, ROWS)
  const wide = shown.some((r) => !r.paused && isFarOff(r.start))
  return (
    <>
      <button
        type="button"
        className={styles['next']}
        aria-expanded={open}
        onClick={() => props.onOpen(!open)}
      >
        {open ? (
          <span className={styles['nextTitle']}>{t.upNext}</span>
        ) : (
          <>
            <span className={styles['muted']}>{t.next}</span>
            <PlatformMark platform={first.platform} />
            <span className={`${styles['nextGame']} ${styles['cut']}`} title={first.campaign.game}>
              {first.campaign.game}
            </span>
            {/* Left out while its platform is stopped. */}
            <span className={styles['nextTime']}>
              {firstStopped ? '' : startClock(first.start, now)}
            </span>
          </>
        )}
        <Icon name="down" size={13} className={open ? styles['turned'] : undefined} />
      </button>
      {open && (
        <div className={styles['rows']}>
          {shown.map((row) => (
            <NextRow
              key={row.key}
              row={row}
              side={sides.find((s) => s.platform === row.platform)!}
              now={now}
              wide={wide}
            />
          ))}
        </div>
      )}
    </>
  )
}
