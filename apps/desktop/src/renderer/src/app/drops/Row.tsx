// One campaign in Up next: when it starts, on the rail, then its row; opened, its drops as cards.
import { memo, type DragEvent, type ReactNode } from 'react'
import { clockTime, duration, hoursMinutes, progressText } from '../format'
import { PLATFORM_INFO } from '../platform'
import { routeHref } from '../router'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { DropArt } from '../ui/DropArt'
import { DropPicture } from '../ui/DropPicture'
import { GroupPill } from '../ui/GroupPill'
import { Icon } from '../ui/Icon'
import { MenuItem } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import { WarningLine } from '../ui/WarningLine'
import ui from '../ui/ui.module.css'
import styles from './Drops.module.css'
import { endsIn, type LaneDrop, type Row } from './model'
import { channelRule, wontFinishText } from './text'

const t = strings.drops

export interface RowActions {
  toggle: (key: string) => void
  collect: (row: Row) => void
  /** Moves it one place among its platform's rows; undefined at that end. */
  step: (row: Row, direction: -1 | 1) => void
  moveAbove: (row: Row, above: string) => void
  drag: {
    start: (row: Row) => void
    over: (row: Row, event: DragEvent<HTMLElement>) => void
    drop: (row: Row, event: DragEvent<HTMLElement>) => void
    end: () => void
  }
}

export interface RowProps {
  row: Row
  now: number
  compact: boolean
  /** How many drop pictures fit. */
  pictures: number
  open: boolean
  /** With its day: grouped by game there are no day headings. */
  dated: boolean
  /** Where its mark sits on the rail. */
  node: number
  cover: string | undefined
  canUp: boolean
  canDown: boolean
  /** Where the dragged row would land. */
  target: 'before' | 'after' | undefined
  actions: RowActions
}

function statusOf(row: Row, d: LaneDrop, now: number): { short: string; long: string } {
  if (d.drop.claimed) return { short: t.claimed, long: t.claimed }
  if (row.paused) return { short: t.paused, long: t.paused }
  const due = clockTime(now + d.due * 60_000, now)
  return { short: due, long: t.due(due) }
}

function QueueRow(props: RowProps): ReactNode {
  const { row, now, compact, open, actions, target } = props
  const { campaign, entry, platform, paused } = row
  const name = PLATFORM_INFO[platform].name
  const late = entry.warning !== undefined
  const above = entry.warning?.moveAbove
  const claimed = row.drops.filter((d) => d.drop.claimed).length
  const unclaimed = row.drops.filter((d) => !d.drop.claimed)
  // Compact shows the next three; wider, the claimed ones give way first when they don't all fit.
  const shown =
    compact || row.drops.length > props.pictures
      ? unclaimed.slice(0, compact ? 3 : props.pictures)
      : row.drops
  const startAt = now + row.start * 60_000
  const clock = clockTime(startAt, now)
  const start = paused ? t.paused : props.dated ? clock : clock.replace(/^\D{3} /, '')
  const rule = channelRule(campaign)
  const cardId = `drops-${row.key}`
  const ends = endsIn(campaign, now)
  return (
    <div
      className={styles['item']}
      data-key-card
      data-target={campaign.id}
      data-testid="queue-row"
      data-platform={platform}
      onDragOver={(event) => actions.drag.over(row, event)}
      onDrop={(event) => actions.drag.drop(row, event)}
    >
      <span className={`${styles['num']} ${styles['start']} ${paused ? styles['muted'] : ''}`}>
        {start}
      </span>
      <span className={`${styles['node']} ${styles['onRail']}`} style={{ left: props.node }}>
        <PlatformMark platform={platform} style={{ display: 'block', width: 12, height: 12 }} />
      </span>
      <article
        className={[
          styles['card'],
          styles['queued'],
          target === 'before' ? styles['before'] : target === 'after' ? styles['after'] : ''
        ].join(' ')}
        aria-label={`${campaign.game}, ${campaign.name}, ${name}`}
      >
        <div className={styles['main']}>
          <span
            className={styles['grip']}
            title={t.drag}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('text/plain', campaign.name)
              const whole = event.currentTarget.closest('article')!
              event.dataTransfer.setDragImage(whole, 16, 26)
              actions.drag.start(row)
            }}
            onDragEnd={actions.drag.end}
          >
            <Icon name="grip" size={16} stroke={3} />
          </span>
          <Cover game={campaign.game} url={props.cover} width={33} height={44} />
          <div className={styles['name']}>
            <a
              className={styles['cut']}
              href={routeHref({ page: 'library', gameId: `name:${campaign.game}` })}
              title={campaign.game}
            >
              {campaign.game}
            </a>
            <div className={styles['under']}>
              <GroupPill game={campaign.game} height={19} maxWidth={compact ? 120 : 140} />
              {campaign.linked && !campaign.linkUnknown && (
                <span className={styles['tag']} role="img" aria-label={t.linked} title={t.linked}>
                  <Icon name="link" size={13} />
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className={styles['expand']}
            aria-expanded={open}
            aria-controls={open ? cardId : undefined}
            aria-label={t.openRow(campaign.name, rule.text)}
            onClick={() => actions.toggle(row.key)}
          >
            <Icon name="right" size={13} className={styles['chevron']} />
            <span className={styles['grow']}>
              <span className={`${styles['cut']} ${styles['campName']}`} title={campaign.name}>
                {campaign.name}
              </span>
              <span className={`${styles['tag']} ${styles['channelRule']}`}>
                <Icon name="channel" size={13} />
                <span className={styles['cut']} title={rule.all}>
                  {rule.text}
                </span>
              </span>
            </span>
          </button>
          <div className={styles['pics']}>
            {shown.map((d) => (
              <DropPicture
                key={d.drop.id}
                name={d.drop.name}
                imageUrl={d.drop.imageUrl}
                state={d.drop.claimed ? 'claimed' : 'waiting'}
                size={32}
                popover
                status={statusOf(row, d, now).long}
                minutes={progressText(d.watched, d.needed)}
              />
            ))}
            <span className={`${styles['num']} ${styles['tally']}`}>
              {t.tally(claimed, row.drops.length)}
            </span>
          </div>
          <span className={`${styles['num']} ${styles['needs']}`}>
            {t.needs(hoursMinutes(entry.needMinutes))}
            <br />
            <span style={{ color: late ? 'var(--warning-text)' : 'var(--text-muted)' }}>
              {t.endsIn(duration(ends))}
            </span>
          </span>
          <Button
            className={styles['collect']}
            aria-label={t.collectCampaign(campaign.name)}
            title={compact ? t.collect : undefined}
            onClick={() => actions.collect(row)}
          >
            <Icon name="zap" size={13} />
            <span>{t.collect}</span>
          </Button>
          <Popover
            label={t.campaignMenu(campaign.name)}
            tooltip
            align="end"
            buttonClass={`${ui['iconButton']} ${styles['menuButton']}`}
            button={<Icon name="dots" size={16} stroke={3} />}
          >
            {(close) => (
              <>
                <MenuItem
                  icon="up"
                  disabled={!props.canUp}
                  onClick={() => {
                    close()
                    actions.step(row, -1)
                  }}
                >
                  {t.moveUp}
                </MenuItem>
                <MenuItem
                  icon="down"
                  disabled={!props.canDown}
                  onClick={() => {
                    close()
                    actions.step(row, 1)
                  }}
                >
                  {t.moveDown}
                </MenuItem>
                <MenuItem
                  icon="zap"
                  onClick={() => {
                    close()
                    actions.collect(row)
                  }}
                >
                  {t.collect}
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
        {late && (
          <WarningLine
            text={wontFinishText(entry.needMinutes, ends, row.start)}
            fix={
              above && {
                label: strings.notices.moveAbove(above.game),
                onClick: () => actions.moveAbove(row, above.campaignId)
              }
            }
            style={{ margin: '0 3px 6px 26px' }}
          />
        )}
        {open && (
          <div id={cardId} className={styles['opened']}>
            {row.drops.map((d) => (
              <div key={d.drop.id} className={styles['dropCard']}>
                <span className={styles['stage']}>
                  <span>
                    <DropArt url={d.drop.imageUrl} size="card" />
                  </span>
                </span>
                <div className={`${styles['cut']} ${styles['dropCardName']}`} title={d.drop.name}>
                  {d.drop.name}
                </div>
                <div className={`${styles['num']} ${styles['dropCardMeta']}`}>
                  <span className={styles['grow']}>{progressText(d.watched, d.needed)}</span>
                  <span>{statusOf(row, d, now).short}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </article>
    </div>
  )
}

export const UpNextRow = memo(QueueRow)
