// Up next as a timeline: a lane per platform, a block per game, a mark per drop (schedule.ts). A block
// scrolls to its game in the list below.
import type { CSSProperties, ReactNode } from 'react'
import { clockTime, dayLabel, duration, hourLabel } from '../format'
import { Cover, PlatformName } from '../parts'
import { navigate } from '../router'
import { strings } from '../strings'
import { marksOf, RANGE_MINUTES, ticksOf, type Block, type Lane, type Range } from './schedule'
import css from './Timeline.module.css'

const t = strings.upNext.timeline
const MINUTE = 60_000

function BlockView(props: { block: Block; minutes: number; now: number }): ReactNode {
  const { block, minutes, now } = props
  const { name, campaigns, start, end, current, late, drops } = block
  const at = (m: number): string => clockTime(now + m * MINUTE, now)
  const length = `${duration(end - start)}, ${strings.upNext.lines.drops(drops.length)}`
  const when = late
    ? t.tooSoon(at(late.at), duration(late.by))
    : current
      ? t.until(at(end))
      : length
  const span = t.span(name, current ? undefined : at(start), at(end))
  const right = Math.min(end, minutes)
  return (
    <li
      className={`${css['block']} ${right > minutes * 0.7 ? css['nearEnd'] : ''}`}
      style={{
        left: `${(start / minutes) * 100}%`,
        width: `calc(${((right - start) / minutes) * 100}% - 3px)`
      }}
    >
      <button
        type="button"
        className={`${current ? css['current'] : ''} ${late ? css['late'] : ''}`}
        aria-label={`${span}, ${late ? when : strings.upNext.lines.drops(drops.length)}`}
        data-tip={span}
        onClick={() => navigate({ page: 'drops', target: campaigns[0]!.id })}
      >
        <Cover game={name} url={block.boxArtUrl} size={css['cover']} />
        <span className={css['words']}>
          <b>{name}</b>
          <span>{campaigns.length > 1 ? t.campaigns(campaigns.length) : campaigns[0]!.name}</span>
          <span className={css['when']}>{when}</span>
        </span>
      </button>
    </li>
  )
}

export function Timeline(props: { lanes: readonly Lane[]; range: Range; now: number }): ReactNode {
  const { lanes, range, now } = props
  const minutes = RANGE_MINUTES[range]
  const left = (m: number): CSSProperties => ({ left: `${(m / minutes) * 100}%` })
  return (
    <div className={css['timeline']}>
      <div className={css['axis']} aria-hidden="true">
        <b>{t.now}</b>
        {ticksOf(range, now).map((time) => (
          <span key={time} style={left((time - now) / MINUTE)}>
            {range === 'week' ? dayLabel(time) : hourLabel(time)}
          </span>
        ))}
      </div>
      {lanes.map((lane) => {
        const shown = lane.blocks.filter((b) => b.start < minutes)
        const later = new Set(lane.blocks.slice(shown.length).map((b) => b.key)).size
        return (
          <div
            key={lane.platform}
            className={`${css['lane']} ${lane.platform === 'kick' ? css['kick'] : css['twitch']}`}
            data-testid="timeline-lane"
          >
            <div className={css['laneHead']}>
              <PlatformName platform={lane.platform} />
              {lane.paused && <span>{t.paused}</span>}
              {later > 0 && <span className={css['later']}>{t.later(later)}</span>}
            </div>
            {shown.length === 0 ? (
              <p className={css['none']}>{strings.upNext.empty}</p>
            ) : (
              <>
                <ol className={css['blocks']} data-keys="row">
                  {shown.map((block) => (
                    <BlockView
                      key={`${block.key}:${block.start}`}
                      block={block}
                      minutes={minutes}
                      now={now}
                    />
                  ))}
                </ol>
                <div className={css['marks']} aria-hidden="true">
                  {marksOf(lane, minutes).map(({ at, names }) => (
                    <span
                      key={at}
                      className={at > minutes * 0.7 ? css['nearEnd'] : ''}
                      style={left(at)}
                    >
                      <i data-tip={t.drop(names, clockTime(now + at * MINUTE, now))} />
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
