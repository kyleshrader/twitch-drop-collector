// "24 hours" and "Week" in place of a lane's axis: a cell for each part of the day, or each day.
// A cell opens the list of what gets done in it.
import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { clockTime } from '../format'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { useDismiss, useFit } from '../ui/popover-hooks'
import { laneText } from './lane-text'
import styles from './Lanes.module.css'
import {
  buckets,
  cellInner,
  cellLook,
  coverSize,
  shownCells,
  spanCells,
  spanClock,
  type Bucket,
  type CellDrops,
  type CellLate,
  type PlanCampaign,
  type PlanItem,
  type SpanMode
} from './span'

const t = laneText.span

/** A campaign and its cover; the letter cover when there is no picture. */
function Art(props: { of: PlanCampaign; width: number; height: number }): ReactNode {
  const { of, width, height } = props
  return (
    <Cover
      game={of.game}
      url={of.imageUrl}
      width={width}
      height={height}
      letterSize={width >= 28 ? 14 : 13}
      letterPadding={width > 24 ? '3px 5px' : '2px 4px'}
    />
  )
}

function Line(props: {
  of: CellDrops | CellLate
  sub: string
  atLabel: string
  late?: boolean
  hot?: boolean
  onClick: () => void
}): ReactNode {
  const { of, sub, late = false } = props
  return (
    <button type="button" onClick={props.onClick}>
      <Art of={of} width={24} height={32} />
      <span className={styles['grow']}>
        <span className={styles['gameName']}>
          <span className={styles['cut']}>{of.game}</span>
          {props.hot && <Icon name="warn" size={12} style={{ color: 'var(--warning)' }} />}
        </span>
        <span className={`${styles['cut']} ${styles['num']} ${styles['gameSub']}`}>{sub}</span>
      </span>
      <span className={`${styles['num']} ${styles['at']} ${late ? styles['lateAt'] : ''}`}>
        {props.atLabel}
      </span>
    </button>
  )
}

/** The open cell's list: what gets done in order, then what ends before it's done. */
function List(props: {
  cell: Bucket
  mode: SpanMode
  now: number
  last: boolean
  side: 'left' | 'right'
  onClose: () => void
  onJump: (campaignId: string) => void
  /** Back to the cell. */
  onBack: () => void
}): ReactNode {
  const { cell, mode, now, side } = props
  const panel = useRef<HTMLDivElement>(null)
  useFit(panel, true)
  const games = [...cell.games].sort((a, b) => a.at - b.at)
  // Priority groups first, then by when they end.
  const late = [...cell.late].sort(
    (a, b) => Number(b.priority) - Number(a.priority) || a.end - b.end
  )
  const when = (minutes: number): string =>
    mode === 'week'
      ? clockTime(now + minutes * 60_000, now + minutes * 60_000)
      : spanClock(now, minutes)
  const ends = (minutes: number): string =>
    // In a part of the day the weekday says nothing new.
    when(minutes).replace(/^\D{3} (?=\d)/, '')
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      props.onClose()
      props.onBack()
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const lines = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-lines] button')]
    const i = lines.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown') lines[Math.min(lines.length - 1, i + 1)]?.focus()
    else if (i > 0) lines[i - 1]!.focus()
    else props.onBack()
  }
  const none = cell.games.length === 0 && !cell.run && cell.late.length === 0
  const nothing = none
    ? props.last
      ? t.allDoneByThen
      : t.nothingHere
    : games.length === 0 && cell.run
      ? t.stillGoing(cell.run.game)
      : undefined
  return (
    <div
      ref={panel}
      className={styles['list']}
      style={{ [side]: 0 }}
      role="dialog"
      aria-label={cell.long}
      onKeyDown={onKeyDown}
    >
      <div className={styles['listHead']}>
        <span className={`${styles['cut']} ${styles['grow']}`}>{cell.long}</span>
        <button type="button" aria-label={t.close} title={t.close} onClick={props.onClose}>
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className={styles['listBody']} data-lines="">
        {nothing && <div className={styles['none']}>{nothing}</div>}
        {games.map((g) => (
          <Line
            key={g.id}
            of={g}
            sub={t.line(g.campaign, g.got, g.total, g.whole)}
            atLabel={when(g.at)}
            onClick={() => props.onJump(g.id)}
          />
        ))}
        {late.length > 0 && (
          <>
            <div className={styles['listLabel']}>{t.endsBefore(late.length)}</div>
            {late.map((g) => (
              <Line
                key={g.id}
                of={g}
                sub={t.misses(g.campaign, g.miss, g.of)}
                atLabel={t.ends(ends(g.end))}
                late
                hot={g.priority}
                onClick={() => props.onJump(g.id)}
              />
            ))}
          </>
        )}
      </div>
    </div>
  )
}

export function Span(props: {
  mode: SpanMode
  items: readonly PlanItem[]
  now: number
  /** The row's width in pixels. */
  width: number
  compact: boolean
  /** Times aren't known. */
  stopped: boolean
  onJump: (campaignId: string) => void
}): ReactNode {
  const { mode, items, now, width, compact, stopped } = props
  const result = useMemo(() => buckets(items, spanCells(mode, now)), [items, mode, now])
  const [open, setOpen] = useState<number>()
  const [current, setCurrent] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  useDismiss(wrap, open !== undefined, () => setOpen(undefined))
  const label = mode === 'week' ? t.week : t.day

  if (stopped) {
    return (
      <div
        className={styles['span']}
        style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}
        role="group"
        aria-label={label}
      >
        <div className={`${styles['cell']} ${styles['stopped']}`}>{t.stopped}</div>
      </div>
    )
  }

  const total = result.cells.length
  const { count, ended } = shownCells(result.cells)
  const inner = cellInner(width, total, mode, compact)
  const cover = coverSize(mode, compact)
  const button = (k: number): HTMLElement | null | undefined =>
    root.current?.querySelector<HTMLElement>(`[data-cell="${k}"]`)
  const stop = Math.min(open ?? current, count - 1)

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, k: number): void => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const next = k + (event.key === 'ArrowRight' ? 1 : -1)
      if (next < 0 || next >= count) return
      button(next)?.focus()
      // An open list moves along. After the focus, which closes it as it leaves the old cell.
      if (open !== undefined) setOpen(next)
    } else if (event.key === 'ArrowDown' && open === k) {
      event.preventDefault()
      root.current?.querySelector<HTMLElement>('[data-lines] button')?.focus()
    } else if (event.key === 'Escape' && open !== undefined) {
      event.preventDefault()
      setOpen(undefined)
    }
  }

  return (
    <div
      ref={root}
      className={`${styles['span']} ${mode === 'week' ? styles['week'] : ''}`}
      style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }}
      role="group"
      aria-label={label}
    >
      {result.cells.slice(0, count).map((cell, k) => {
        const look = cellLook(cell, mode, inner, compact)
        const free = cell.games.length === 0 && !cell.run
        const rest = ended && k === count - 1
        const late = cell.late.length
        const hot = cell.late.some((l) => l.priority)
        const done = new Set(cell.games.filter((g) => g.whole).map((g) => g.game)).size
        const head = free
          ? rest
            ? total - count >= 1 || inner > 130
              ? t.nothingLeftAfter(spanClock(now, result.end))
              : t.nothingLeft
            : t.nothingDone
          : mode === 'week' && done
            ? compact && inner < 56
              ? String(done)
              : t.gamesDone(done, inner > 96)
            : cell.drops
              ? t.drops(cell.drops)
              : t.inProgress
        const one = look.one
        const w = look.solo ? (compact ? 28 : 36) : cover.w
        const h = look.solo ? (compact ? 37 : 48) : cover.h
        return (
          <div
            key={cell.a}
            ref={open === k ? wrap : undefined}
            className={styles['cellPlace']}
            style={rest ? { gridColumn: `span ${total - k}` } : undefined}
          >
            <button
              type="button"
              data-cell={k}
              className={`${styles['cell']} ${free ? styles['free'] : ''}`}
              tabIndex={k === stop ? 0 : -1}
              aria-label={
                free
                  ? t.emptyCell(cell.long, late)
                  : t.cell(cell.long, cell.drops, look.games.length || 1, late)
              }
              aria-expanded={open === k}
              onClick={() => setOpen(open === k ? undefined : k)}
              onFocus={() => setCurrent(k)}
              onKeyDown={(event) => onKeyDown(event, k)}
            >
              <span className={styles['head']}>
                <span className={`${styles['cut']} ${styles['num']}`}>{head}</span>
              </span>
              {one && (
                <span className={styles['one']}>
                  <Art of={one} width={w} height={h} />
                  <span className={styles['grow']}>
                    <span className={`${styles['cut']} ${styles['oneName']}`}>{one.game}</span>
                    <span className={`${styles['cut']} ${styles['num']} ${styles['oneSub']}`}>
                      {'got' in one
                        ? one.whole
                          ? one.got === one.total
                            ? t.all(one.total)
                            : t.done(one.got)
                          : t.some(one.got, one.total)
                        : t.noDrop}
                    </span>
                  </span>
                </span>
              )}
              {!one && (look.shown.length > 0 || cell.run) && (
                <span
                  className={styles['covers']}
                  style={mode === 'day' ? { maxHeight: cover.h + 10 } : undefined}
                >
                  {look.shown.map((g) => (
                    <span key={g.id} className={styles['coverPlace']} title={t.tip(g.game, g.got)}>
                      <Art of={g} width={w} height={h} />
                      {mode === 'day' && (
                        <span className={`${styles['more']} ${styles['coverCount']}`}>{g.got}</span>
                      )}
                    </span>
                  ))}
                  {look.shown.length === 0 && cell.run && (
                    <span className={styles['coverPlace']} title={t.noDropTip(cell.run.game)}>
                      <Art of={cell.run} width={w} height={h} />
                    </span>
                  )}
                  {look.more > 0 && (
                    <span
                      className={`${styles['rest']} ${styles['num']}`}
                      style={{ width: cover.w, height: cover.h }}
                    >
                      {t.more(look.more)}
                    </span>
                  )}
                </span>
              )}
              {late > 0 && (
                <span className={`${styles['wont']} ${styles['num']}`}>
                  {hot && <Icon name="warn" size={12} />}
                  <span className={styles['cut']}>
                    {inner < 96 ? t.late(late) : t.wontFinish(late)}
                  </span>
                </span>
              )}
            </button>
            {open === k && (
              <List
                cell={cell}
                mode={mode}
                now={now}
                last={rest}
                side={k > total / 2 ? 'right' : 'left'}
                onClose={() => setOpen(undefined)}
                onBack={() => button(k)?.focus()}
                onJump={(id) => {
                  setOpen(undefined)
                  props.onJump(id)
                }}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
