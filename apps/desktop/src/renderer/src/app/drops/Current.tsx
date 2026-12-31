// Current: one lane per platform on a shared time axis, or in cells for 24 hours and Week. The
// ranges and hours sit under the last lane that has one.
import { useMutation } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import { Fragment, useState, type ReactNode, type TransitionEvent } from 'react'
import { invoke } from '../../ipc'
import { useMiniPlayer } from '../../live'
import { clockTime, hourLabel } from '../format'
import type { Lists } from '../lists'
import type { Platform } from '../platform'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import { Icon } from '../ui/Icon'
import { laneText } from './lane-text'
import { axisHours, laneHeight, type LaneState } from './LaneModel'
import { percent, type Scale } from './LaneScale'
import styles from './Lanes.module.css'
import { CampaignLane, IdleLane, WaitLane } from './LaneView'
import { RANGES, type Range } from './model'
import { spanCells } from './span'

const t = strings.drops
/** Where the drops already claimed sit, left of the time now. */
const PAST = 78

/** Opens the mini player; pressed while it's open, when it hides it. */
function MiniPlayerButton(): ReactNode {
  const open = useMiniPlayer()?.open ?? false
  const toggle = useMutation({ mutationFn: () => invoke('miniPlayer:toggle') })
  return (
    <button
      type="button"
      className={styles['mini']}
      aria-label={t.miniPlayer}
      title={open ? laneText.hideMini : t.miniPlayer}
      aria-pressed={open}
      onClick={() => toggle.mutate()}
    >
      <Icon name="pip" size={15} />
    </button>
  )
}

/** A platform's place in Current: it keeps one, so its height can change and go. */
function Slot(props: { height: number; children: ReactNode }): ReactNode {
  const [changing, setChanging] = useState(false)
  const track =
    (on: boolean) =>
    (event: TransitionEvent): void => {
      if (event.target === event.currentTarget) setChanging(on)
    }
  return (
    <div
      className={`${styles['slot']} ${changing || props.height === 0 ? styles['changing'] : ''}`}
      style={{ height: props.height }}
      onTransitionRun={track(true)}
      onTransitionEnd={track(false)}
      onTransitionCancel={track(false)}
    >
      {props.children}
    </div>
  )
}

function Axis(props: {
  range: Range
  onRange: (range: Range) => void
  scale: Scale
  hours: number
  ticks: readonly number[]
}): ReactNode {
  const { range, scale, hours, ticks } = props
  const { now, compact, span, track } = scale
  const labels = [t.hours(hours >= 11.5 ? 12 : hours >= 8 ? 8 : Math.floor(hours)), t.day, t.week]
  const cells = range === 0 ? [] : spanCells(range === 1 ? 'day' : 'week', now)
  const left = range !== 0 && compact ? 0 : PAST
  return (
    <div className={styles['axis']}>
      <div className={styles['axisInner']}>
        <div className={styles['ranges']}>
          <div role="group" aria-label={t.range} data-keys="row" className={styles['rangeGroup']}>
            {RANGES.map((value) => (
              <button
                key={value}
                type="button"
                className={styles['range']}
                aria-pressed={range === value}
                onClick={() => props.onRange(value)}
              >
                {labels[value]}
              </button>
            ))}
          </div>
          <span className={styles['grow']} />
          <MiniPlayerButton />
        </div>
        <div className={`${styles['times']} ${styles['num']}`}>
          {(range === 0 || track >= 760) && (
            <span className={styles['timeNow']} style={{ left }}>
              {clockTime(now, now)}
            </span>
          )}
          <div className={styles['labels']} style={{ left }}>
            {cells.map((cell, k) => (
              <span
                key={cell.a}
                style={{
                  left: `calc(8px + (100% - 18px) * ${((k + 0.5) / cells.length).toFixed(4)})`
                }}
              >
                {compact ? cell.short : cell.name}
              </span>
            ))}
            {range === 0 &&
              ticks.map((tick) => {
                const minutes = (tick - now) / 60_000
                return (
                  <span key={tick} style={{ left: percent(scale, minutes) }}>
                    {/* Its line stays; the words would run into the time now. */}
                    {(minutes / span) * track >= 46 && hourLabel(tick)}
                  </span>
                )
              })}
          </div>
        </div>
      </div>
    </div>
  )
}

export function CurrentSection(props: {
  /** Twitch, then Kick; undefined where the platform has no lane. */
  states: readonly (LaneState | undefined)[]
  sources: readonly PlatformState[]
  settings: SettingsView
  lists: Lists
  /** Each platform's next upcoming campaign, as words. */
  next: Partial<Record<Platform, string>>
  range: Range
  onRange: (range: Range) => void
  now: number
  /** The page's width. */
  width: number
  compact: boolean
  ticks: readonly number[]
  span: number
  track: number
  onJump: (campaignId: string, platform: Platform) => void
}): ReactNode {
  const { states, sources, range, now, compact, track, span, ticks } = props
  const scale: Scale = { track, span, now, compact }
  const last = states.reduce((at, s, i) => (s && s.kind !== 'idle' ? i : at), -1)
  return (
    <section className={styles['current']} aria-label={t.current}>
      {sources.map((source, i) => {
        const state = states[i]
        return (
          <Fragment key={source.platform}>
            <Slot height={laneHeight(state, compact)}>
              {state?.kind === 'lane' && (
                <CampaignLane
                  state={state}
                  sources={sources}
                  settings={props.settings}
                  lists={props.lists}
                  range={range}
                  scale={scale}
                  ticks={ticks}
                  onJump={props.onJump}
                />
              )}
              {state?.kind === 'wait' && (
                <WaitLane
                  // A new step, so the five seconds start over.
                  key={String(state.loading)}
                  state={state}
                  source={source}
                  scale={scale}
                  bones={range === 0}
                />
              )}
              {state?.kind === 'idle' && (
                <IdleLane
                  state={state}
                  lists={props.lists}
                  miner={source.miner}
                  next={props.next[source.platform]}
                />
              )}
            </Slot>
            {i === last && (
              <Axis
                range={range}
                onRange={props.onRange}
                scale={scale}
                hours={axisHours(track, Math.min(props.width, 1920))}
                ticks={ticks}
              />
            )}
          </Fragment>
        )
      })}
    </section>
  )
}
