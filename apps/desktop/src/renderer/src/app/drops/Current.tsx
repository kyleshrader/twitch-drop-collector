// Current: one lane per signed-in platform on a shared time axis. On the left what's being
// collected; then the time now, each drop where it's due, and the campaigns that follow.
import type { SettingsView } from '@tdc/ipc-contract'
import { useMutation } from '@tanstack/react-query'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useMiniPlayer } from '../../live'
import { dropMinutes } from '../current'
import { queuePatch, useOpenExternal, useSettingsPatch } from '../data'
import { clockTime, count, duration, hourLabel, hoursMinutes, progressText } from '../format'
import { PLATFORM_INFO, type Platform } from '../platform'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { ChannelPicker } from '../ui/ChannelPicker'
import { Cover } from '../ui/Cover'
import { DropPicture } from '../ui/DropPicture'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { ProgressBar } from '../ui/ProgressBar'
import { boxArtOf } from './art'
import styles from './Drops.module.css'
import {
  endsIn,
  RANGES,
  shortHours,
  type Block,
  type Lane,
  type LaneDrop,
  type Range
} from './model'

const t = strings.drops
/** Where the drops already claimed sit, left of the time now. */
const PAST = 78

interface Scale {
  range: Range
  /** Pixels from the time now to the right edge. */
  track: number
  /** Minutes they stand for. */
  span: number
  now: number
  compact: boolean
}

const at = (scale: Scale, minutes: number): number => (minutes / scale.span) * scale.track
const percent = (scale: Scale, minutes: number): string =>
  `${((minutes / scale.span) * 100).toFixed(3)}%`

const dueClock = (scale: Scale, minutes: number): string =>
  clockTime(scale.now + minutes * 60_000, scale.now)

/** A drop's status in its name and popover, and on the left of its lane. */
function statusOf(scale: Scale, lane: Lane, d: LaneDrop): { short: string; long: string } {
  if (d.drop.claimed) return { short: t.claimed, long: t.claimed }
  if (d.drop.id === lane.current) {
    const left = hoursMinutes(d.needed - d.watched)
    return lane.paused ? { short: t.paused, long: t.paused } : { short: left, long: t.left(left) }
  }
  const due = dueClock(scale, d.due)
  return lane.paused ? { short: t.paused, long: t.paused } : { short: due, long: t.due(due) }
}

export function PauseButton(props: { platform: Platform; paused: boolean }): ReactNode {
  const { platform, paused } = props
  const { save, saving } = useSettingsPatch()
  const { name } = PLATFORM_INFO[platform]
  return (
    <Button
      variant={paused ? 'go' : 'onArtwork'}
      className={paused ? styles['resume'] : styles['pause']}
      aria-label={paused ? strings.now.resume(name) : strings.now.pause(name)}
      disabled={saving}
      onClick={() => save(queuePatch(platform, { paused: !paused }))}
    >
      <Icon name={paused ? 'play' : 'pause'} size={13} />
      {paused ? t.resume : t.pause}
    </Button>
  )
}

function Channel(props: { lane: Lane; compact: boolean }): ReactNode {
  const { lane, compact } = props
  const { platform, miner, paused, channel, campaign } = lane
  const openExternal = useOpenExternal()
  const site = PLATFORM_INFO[platform]
  // The engine's own words while it can't watch.
  const trouble = !paused && (miner.status === 'error' || miner.status === 'paused')
  const message = trouble || !channel ? miner.message : undefined
  const url = channel && site.channelUrl(channel.login)
  return (
    <div className={styles['watching']}>
      {message || !channel ? (
        <span className={styles['cut']} role="status" title={message}>
          {message}
        </span>
      ) : (
        <span className={styles['cut']}>
          {paused ? strings.now.lastWatched : strings.now.watching}{' '}
          <a
            href={url}
            title={strings.channel.watchOn(site.name)}
            onClick={(event) => {
              event.preventDefault()
              openExternal(url!)
            }}
          >
            {channel.name}
          </a>
          {!paused && !compact && channel.viewers !== undefined
            ? ` · ${strings.now.viewers(count(channel.viewers))}`
            : ''}
        </span>
      )}
      <ChannelPicker
        platform={platform}
        miner={miner}
        campaign={campaign!}
        variant="onArtwork"
        height={22}
      />
    </div>
  )
}

function Segment(props: {
  lane: Lane
  block: Block
  first: boolean
  scale: Scale
  onActive: (on: boolean) => void
}): ReactNode {
  const { lane, block, first, scale, onActive } = props
  const { campaign, start } = block
  const size = [scale.compact ? 44 : 52, 28, 12][scale.range]!
  // The first block clears the current campaign's last picture.
  const offset = first ? size / 2 + 6 : 2
  const width = at(scale, block.end - start) - offset - 3
  const open = block.drops.filter((d) => !d.drop.claimed)
  // The room each picture has: the campaign's length shared between its due times.
  const times = new Set(open.map((d) => d.due)).size
  const each = at(scale, (block.end - start) / Math.max(1, times))
  const pictures = each >= 27
  const z = Math.min(scale.compact ? 34 : 38, Math.round(each - 6))
  const cover = pictures ? scale.range === 0 && each - 32 - z / 2 - offset > 40 : width >= 40
  const dated = scale.range === 0 && each > 66
  const tally = t.tally(campaign.drops.length - open.length, campaign.drops.length)
  const x = (d: LaneDrop, i: number): number => {
    if (scale.range === 0) {
      const edge = z / 2 + 5
      return Math.max(edge, at(scale, d.due - start) - offset - (each > 66 ? 32 : edge))
    }
    return open.length === 1 ? width / 2 : 5 + z / 2 + (i * (width - 10 - z)) / (open.length - 1)
  }
  return (
    <div
      className={`${styles['block']} ${block.warning ? styles['late'] : ''}`}
      style={{
        left: `calc(${percent(scale, start)} + ${offset}px)`,
        width: Math.max(width, 5)
      }}
      title={t.blockTitle(
        campaign.game,
        campaign.name,
        dueClock(scale, start),
        dueClock(scale, block.end)
      )}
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
        <span className={`${styles['muted']} ${styles['num']} ${styles['blockSub']}`}>
          {width > 190 ? (block.warning ? t.wontFinish : tally) : ''}
        </span>
      </div>
      {cover && (
        <Cover
          game={campaign.game}
          url={boxArtOf(lane.miner, campaign)}
          width={27}
          height={36}
          className={styles['blockCover']}
        />
      )}
      {pictures &&
        open.map((d, i) => (
          <div key={d.drop.id} className={styles['pin']} style={{ left: x(d, i) }}>
            <DropPicture
              name={d.drop.name}
              imageUrl={d.drop.imageUrl}
              state="waiting"
              size={z}
              popover
              status={lane.paused ? t.paused : t.due(dueClock(scale, d.due))}
              minutes={progressText(d.watched, d.needed)}
              onActive={onActive}
              style={{ marginTop: -z / 2 }}
            />
            {dated && (
              <span className={`${styles['muted']} ${styles['num']} ${styles['blockDue']}`}>
                {dueClock(scale, d.due)}
              </span>
            )}
          </div>
        ))}
    </div>
  )
}

function CurrentLane(props: { lane: Lane; scale: Scale }): ReactNode {
  const { lane, scale } = props
  const { platform, miner, paused } = lane
  const campaign = lane.campaign!
  const [pointed, setPointed] = useState<string>()
  // Pictures with a popover showing: the lane stops clipping so it isn't cut off.
  const [shown, setShown] = useState(0)
  const onActive = (on: boolean): void => setShown((n) => Math.max(0, n + (on ? 1 : -1)))
  const size = [scale.compact ? 44 : 52, 28, 12][scale.range]!
  const drops = [...lane.claimed, ...lane.ahead]
  const drop =
    drops.find((d) => d.drop.id === pointed) ??
    drops.find((d) => d.drop.id === lane.current) ??
    drops.at(-1)
  const minutes = drop && (drop.drop.claimed ? drop : dropMinutes(campaign, drop.drop))
  const value =
    drop && minutes ? Math.round((minutes.watched / Math.max(1, minutes.needed)) * 100) : 0
  const point = (id: string) => (on: boolean) => setPointed(on ? id : undefined)
  const name = PLATFORM_INFO[platform].name
  return (
    <article className={styles['lane']} aria-label={name} data-target={campaign.id}>
      <div className={styles['art']} style={{ opacity: paused ? 0.4 : 1 }} aria-hidden="true">
        <Cover game={campaign.game} url={boxArtOf(miner, campaign)} width="112%" height="280%" />
      </div>
      <div className={styles['left']}>
        <Cover
          game={campaign.game}
          url={boxArtOf(miner, campaign)}
          width={scale.compact ? 69 : 87}
          height={scale.compact ? 92 : 116}
          radius={4}
          alt={campaign.game}
          className={styles['laneCover']}
        />
        <div className={styles['grow']}>
          <div className={styles['title']}>
            <PlatformMark platform={platform} large />
            <h1 className={`${styles['cut']} ${styles['grow']}`} title={campaign.game}>
              {campaign.game}
            </h1>
            <PauseButton platform={platform} paused={paused} />
          </div>
          <div className={`${styles['cut']} ${styles['campaign']}`} title={campaign.name}>
            {t.campaignEnds(campaign.name, duration(endsIn(campaign, scale.now)))}
          </div>
          <Channel lane={lane} compact={scale.compact} />
          {drop && minutes && (
            <>
              <div className={styles['dropLine']}>
                <span className={styles['cut']} style={{ fontWeight: 600 }} title={drop.drop.name}>
                  {drop.drop.name}
                </span>
                <span className={`${styles['num']} ${styles['minutes']}`}>
                  {progressText(minutes.watched, minutes.needed)}
                </span>
                <span className={styles['grow']} />
                <span className={styles['num']} style={{ fontWeight: 600 }}>
                  {statusOf(scale, lane, drop).short}
                </span>
              </div>
              <ProgressBar
                label={drop.drop.name}
                value={value}
                color={paused ? '#9aa6b3' : drop.drop.claimed ? 'var(--success)' : undefined}
                track="rgba(255, 255, 255, 0.2)"
                style={{ marginTop: 4 }}
              />
            </>
          )}
        </div>
      </div>
      <div className={`${styles['track']} ${shown > 0 ? styles['open'] : ''}`}>
        <div className={styles['past']}>
          {/* Only two fit left of the time now. */}
          {lane.claimed.slice(-2).map((d) => (
            <DropPicture
              key={d.drop.id}
              name={d.drop.name}
              imageUrl={d.drop.imageUrl}
              state="claimed"
              size={29}
              status={t.claimed}
              tickRing="var(--section)"
              onActive={point(d.drop.id)}
            />
          ))}
        </div>
        <div className={styles['future']}>
          <div
            className={`${styles['line']} ${styles[platform]}`}
            style={{ opacity: paused ? 0.25 : 0.65 }}
            aria-hidden="true"
          />
          {lane.blocks
            .filter((b) => b.start < scale.span)
            .map((block, i) => (
              <Segment
                key={block.campaign.id}
                lane={lane}
                block={block}
                first={i === 0}
                scale={scale}
                onActive={onActive}
              />
            ))}
          {lane.ahead.map((d) => {
            const now = d.drop.id === lane.current
            return (
              <div
                key={d.drop.id}
                className={styles['pin']}
                style={{ left: percent(scale, d.due) }}
              >
                <DropPicture
                  name={d.drop.name}
                  imageUrl={d.drop.imageUrl}
                  state={now && !paused ? 'current' : 'waiting'}
                  size={size}
                  popover
                  status={statusOf(scale, lane, d).long}
                  minutes={progressText(d.watched, d.needed)}
                  onActive={(on) => {
                    onActive(on)
                    point(d.drop.id)(on)
                  }}
                  style={{ marginTop: -size / 2 }}
                />
                {scale.range === 0 && (
                  <span className={`${styles['num']} ${styles['due']} ${now ? styles['now'] : ''}`}>
                    {dueClock(scale, d.due)}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </article>
  )
}

/** Opens the mini player; pressed while it's open, when it hides it. */
function MiniPlayerButton(): ReactNode {
  const open = useMiniPlayer()?.open ?? false
  const toggle = useMutation({ mutationFn: () => invoke('miniPlayer:toggle') })
  return (
    <button
      type="button"
      className={styles['miniPlayer']}
      aria-label={t.miniPlayer}
      title={t.miniPlayer}
      aria-pressed={open}
      onClick={() => toggle.mutate()}
    >
      <Icon name="pip" size={15} />
    </button>
  )
}

/** A platform with no campaign to show: what's next, or the engine's own words. */
export function IdleLane(props: {
  platform: Platform
  /** The engine's message, in place of the heading and what's next. */
  message?: string | undefined
  next?: string | undefined
  unlinked?: number
  onLinks?: () => void
  paused?: boolean
}): ReactNode {
  const { platform, message, next, unlinked = 0, onLinks, paused } = props
  const { name } = PLATFORM_INFO[platform]
  return (
    <article className={styles['idle']} aria-label={name}>
      <PlatformMark platform={platform} large />
      <div className={styles['grow']}>
        {message === undefined ? (
          <>
            <h1 className={styles['cut']}>{strings.now.nothing(name)}</h1>
            {next && (
              <div className={styles['cut']} title={next}>
                {t.nextIs(next)}
              </div>
            )}
          </>
        ) : (
          <div className={styles['cut']} role="status" title={message}>
            {message}
          </div>
        )}
      </div>
      {paused && <PauseButton platform={platform} paused />}
      {unlinked > 0 && (
        <Button onClick={onLinks}>
          <Icon name="link" size={13} />
          {t.linkAccounts(unlinked)}
        </Button>
      )}
    </article>
  )
}

export function CurrentSection(props: {
  lanes: readonly Lane[]
  /** Platforms with no campaign, drawn under the lanes. */
  idle: ReactNode
  settings: SettingsView
  range: Range
  onRange: (range: Range) => void
  now: number
  track: number
  span: number
  ticks: readonly number[]
  compact: boolean
  style?: CSSProperties
}): ReactNode {
  const { lanes, range, now, track, span, ticks, compact } = props
  const scale: Scale = { range, track, span, now, compact }
  const hours = shortHours(track)
  const labels = [t.hours(hours >= 8 ? 8 : Math.floor(hours)), t.day, t.week]
  const place = (tick: number): string => percent(scale, (tick - now) / 60_000)
  const label = (tick: number): string => {
    if (range === 2) return clockTime(tick, now).split(' ')[0]!
    if (range === 0 || new Date(tick).toDateString() === new Date(now).toDateString()) {
      return hourLabel(tick)
    }
    return clockTime(tick, now).replace(':00', '')
  }
  return (
    <section className={styles['current']} aria-label={t.current}>
      {lanes.map((lane) => (
        <CurrentLane key={lane.platform} lane={lane} scale={scale} />
      ))}
      {props.idle}
      {lanes.length > 0 && (
        <>
          <div className={styles['marks']} aria-hidden="true">
            <div className={styles['nowLine']} />
            {ticks.map((tick) => (
              <div key={tick} className={styles['hourLine']} style={{ left: place(tick) }} />
            ))}
          </div>
          <div className={styles['axis']}>
            <div className={styles['ranges']}>
              <div
                role="group"
                aria-label={t.range}
                data-keys="row"
                className={styles['rangeGroup']}
              >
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
            <div className={`${styles['grow']} ${styles['num']} ${styles['times']}`}>
              <span className={styles['timeNow']}>{clockTime(now, now)}</span>
              <div style={{ position: 'absolute', left: PAST, right: 0, top: 0, bottom: 0 }}>
                {ticks.map((tick) => (
                  <span key={tick} className={styles['muted']} style={{ left: place(tick) }}>
                    {/* Its line stays; the words would run into the time now. */}
                    {((tick - now) / 60_000 / span) * track >= 46 && label(tick)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
