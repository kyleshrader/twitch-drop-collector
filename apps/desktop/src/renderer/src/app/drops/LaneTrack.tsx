// The first range's track: claimed drops left of the time now, then each drop where it's due and
// the campaigns that follow as blocks.
import type { ReactNode } from 'react'
import { hoursMinutes } from '../format'
import { placeOf, EXCLUDED, NOT_SET, type Lists } from '../lists'
import type { Platform } from '../platform'
import { strings } from '../strings'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { boxArtOf } from './art'
import {
  isOwed,
  labelsShown,
  pack,
  pastPlaces,
  pictureSize,
  splitDrops,
  type Timeline
} from './LaneModel'
import { LanePic } from './LanePic'
import { at, axisClock, clock, percent, picOf, type Scale } from './LaneScale'
import styles from './Lanes.module.css'
import type { Block, Lane, LaneDrop } from './model'

const t = strings.drops

function Segment(props: {
  lane: Lane
  block: Block
  /** Clear of the current campaign's last picture. */
  offset: number
  scale: Scale
  halted: boolean
  dim: boolean
  priority: boolean
  linked: boolean
  onActive: (on: boolean) => void
}): ReactNode {
  const { lane, block, offset, scale, halted, priority, onActive } = props
  const { campaign, start } = block
  const width = at(scale, block.end - start) - offset - 3
  const open = block.drops.filter((d) => !d.drop.claimed)
  // The room each picture has: the campaign's length shared between its drops.
  const each = at(scale, (block.end - start) / Math.max(1, open.length))
  const pictures = each >= 27
  const size = Math.min(scale.compact ? 34 : 38, Math.round(each - 6))
  const cover = pictures ? each - 32 - size / 2 - offset > 40 : width >= 40
  const dated = each > 66 && !halted
  const late = block.warning && priority && !halted
  const xOf = (d: LaneDrop): number => {
    const edge = size / 2 + 5
    return Math.max(edge, at(scale, d.due - start) - offset - (each > 66 ? 32 : edge))
  }
  const tally = t.tally(campaign.drops.filter((d) => d.claimed).length, campaign.drops.length)
  return (
    <div
      className={`${styles['block']} ${late ? styles['late'] : ''}`}
      style={{
        left: `calc(${percent(scale, start)} + ${offset}px)`,
        width: Math.max(width, 5),
        opacity: props.dim ? 0.6 : 1
      }}
      title={
        halted
          ? `${campaign.game}, ${campaign.name}`
          : t.blockTitle(campaign.game, campaign.name, clock(scale, start), clock(scale, block.end))
      }
    >
      <div
        className={`${styles['line']} ${styles[lane.platform]}`}
        style={{ opacity: 0.35 }}
        aria-hidden="true"
      />
      <div className={styles['blockHead']}>
        <span className={`${styles['cut']} ${styles['blockName']}`}>
          {width > 44 ? campaign.game : ''}
        </span>
        {!props.linked && width > 90 && <Icon name="unlink" size={12} />}
        <span className={`${styles['cut']} ${styles['num']} ${styles['blockSub']}`}>
          {width > 190 ? (late ? t.wontFinish : tally) : ''}
        </span>
      </div>
      {cover && (
        <Cover
          game={campaign.game}
          url={boxArtOf(lane.miner, campaign)}
          width={27}
          height={36}
          letterSize={16}
          className={styles['blockCover']}
        />
      )}
      {pictures &&
        pack(open, xOf, size).map((place) => (
          <div key={place.items[0]!.drop.id} className={styles['pin']} style={{ left: place.x }}>
            <LanePic
              drops={place.items.map((d) => picOf(scale, lane, d, halted))}
              size={size}
              state="waiting"
              onActive={(id) => onActive(id !== undefined)}
              style={{ marginTop: -size / 2 }}
            />
            {dated && (
              <span className={`${styles['num']} ${styles['blockDue']}`}>
                {axisClock(scale, place.items[0]!.due)}
              </span>
            )}
          </div>
        ))}
    </div>
  )
}

/** What's claimed, left of the time now. */
export function PastDrops(props: {
  lane: Lane
  scale: Scale
  halted: boolean
  onPoint: (id: string | undefined) => void
}): ReactNode {
  const { lane, scale, halted, onPoint } = props
  return (
    <div className={styles['past']}>
      {pastPlaces(splitDrops(lane).past).map((place) => (
        <LanePic
          key={place.items[0]!.drop.id}
          drops={place.items.map((d) => picOf(scale, lane, d, halted))}
          size={29}
          state={place.items.some(isOwed) ? 'owed' : 'claimed'}
          onActive={onPoint}
        />
      ))}
    </div>
  )
}

export function LaneTrack(props: {
  lane: Lane
  timeline: Timeline
  platform: Platform
  scale: Scale
  ticks: readonly number[]
  /** Not collecting; `dim` also fades what follows (not while paused). */
  halted: boolean
  dim: boolean
  lists: Lists
  unlinked: (campaignId: string, game: string) => boolean
  onPoint: (id: string | undefined) => void
  onActive: (on: boolean) => void
}): ReactNode {
  const { lane, scale, ticks, halted, lists, onPoint, onActive } = props
  const { todo, blocks } = props.timeline
  const size = pictureSize(
    todo.map((d) => d.due),
    scale.track / scale.span,
    scale.compact
  )
  const places = pack(todo, (d) => at(scale, d.due), size)
  const labelled = labelsShown(
    places.map((p) => p.x),
    halted ? 40 : 54
  )
  const point = (id: string | undefined): void => {
    onPoint(id)
    onActive(id !== undefined)
  }
  return (
    <>
      <div className={styles['zone']}>
        <div
          className={`${styles['line']} ${styles[props.platform]}`}
          style={{ opacity: halted ? 0.25 : 0.65 }}
          aria-hidden="true"
        />
        {blocks
          .filter((b) => b.start < scale.span)
          .map((block, i) => {
            const place = placeOf(lists, block.campaign.game)
            return (
              <Segment
                key={block.campaign.id}
                lane={lane}
                block={block}
                offset={i === 0 ? size / 2 + 6 : 2}
                scale={scale}
                halted={halted}
                dim={props.dim}
                priority={place !== NOT_SET && place !== EXCLUDED}
                linked={!props.unlinked(block.campaign.id, block.campaign.game)}
                onActive={onActive}
              />
            )
          })}
        {places.map((place, i) => {
          const first = place.items[0]!
          const now = first.drop.id === lane.current
          return (
            <div
              key={first.drop.id}
              className={styles['pin']}
              style={{ left: percent(scale, first.due) }}
            >
              <LanePic
                drops={place.items.map((d) => picOf(scale, lane, d, halted))}
                size={size}
                state={now && !halted ? 'current' : 'waiting'}
                onActive={point}
                style={{ marginTop: -size / 2 }}
              />
              <span
                className={[
                  styles['num'],
                  styles['due'],
                  now ? styles['now'] : '',
                  labelled[i] ? '' : styles['hidden']
                ].join(' ')}
              >
                {halted ? hoursMinutes(first.due) : axisClock(scale, first.due)}
              </span>
            </div>
          )
        })}
        <div className={styles['marks']} aria-hidden="true">
          <div className={styles['nowLine']} />
          {ticks.map((tick) => (
            <div
              key={tick}
              className={styles['hourLine']}
              style={{ left: percent(scale, (tick - scale.now) / 60_000) }}
            />
          ))}
        </div>
      </div>
      {/* After the zone, so its popovers cover the axis. */}
      <PastDrops lane={lane} scale={scale} halted={halted} onPoint={point} />
    </>
  )
}
