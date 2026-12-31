// One lane: what's being collected on the left, then its axis or cells. Also the placeholders while
// it loads, and the 84 high line when there is no campaign to show.
import { useMutation } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { dropMinutes } from '../current'
import { queueOf, queuePatch, useOpenExternal, useSettingsPatch } from '../data'
import { count, dropLeft, duration, hoursMinutes, progressText } from '../format'
import { linkOf } from '../linking'
import { EXCLUDED, NOT_SET, placeOf, type Lists } from '../lists'
import { CALLS, PLATFORM_INFO, type Platform } from '../platform'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { ChannelPicker } from '../ui/ChannelPicker'
import { Cover } from '../ui/Cover'
import { letterCover } from '../ui/cover-art'
import { Icon } from '../ui/Icon'
import { Placeholder } from '../ui/Placeholder'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import { ProgressBar } from '../ui/ProgressBar'
import { Spinner } from '../ui/Spinner'
import { boxArtOf } from './art'
import { laneText } from './lane-text'
import { FirstNote, LateNote, NotLinkedNote } from './LaneNotes'
import { isOwed, splitDrops, timelineOf, type LaneState } from './LaneModel'
import { percent, picOf, type Scale } from './LaneScale'
import { LaneTrack, PastDrops } from './LaneTrack'
import styles from './Lanes.module.css'
import { endsIn, type Range } from './model'
import { Span } from './LaneSpan'
import { planOf } from './span'

const t = strings.drops

/** After this long, loading counts the campaigns that are in. */
const COUNT_AFTER_MS = 5000

export function PauseButton(props: { platform: Platform; paused: boolean }): ReactNode {
  const { platform, paused } = props
  const { save, saving } = useSettingsPatch()
  const { name } = PLATFORM_INFO[platform]
  return (
    <Button
      variant={paused ? 'go' : 'onArtwork'}
      className={styles['action']}
      aria-label={paused ? strings.now.resume(name) : strings.now.pause(name)}
      disabled={saving}
      onClick={() => save(queuePatch(platform, { paused: !paused }))}
    >
      <Icon name={paused ? 'play' : 'pause'} size={13} />
      {paused ? t.resume : t.pause}
    </Button>
  )
}

/** Sign in again, or Try now: what a stopped lane has in place of Pause. */
function useFix(platform: Platform, why: 'expired' | 'problem' | 'check'): () => void {
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const reload = useMutation({
    mutationFn: () => invoke(platform === 'kick' ? 'kick:reload' : 'miner:reload')
  })
  return why === 'expired' ? () => signIn.mutate() : () => reload.mutate()
}

function Change(props: { platform: Platform; campaignId: string }): ReactNode {
  const { platform, campaignId } = props
  const label = strings.channel.changeFor(PLATFORM_INFO[platform].name)
  return (
    <Popover
      label={label}
      tooltip={strings.channel.heading}
      buttonClass={styles['changeIcon']}
      panelClass={styles['channels']}
      button={<Icon name="swap" size={13} />}
    >
      {(close) => <ChannelPicker platform={platform} campaignId={campaignId} close={close} />}
    </Popover>
  )
}

export interface CampaignLaneProps {
  state: Extract<LaneState, { kind: 'lane' }>
  sources: readonly PlatformState[]
  settings: SettingsView
  lists: Lists
  range: Range
  /** The first range's scale; the cells use only its time and width. */
  scale: Scale
  ticks: readonly number[]
  onJump: (campaignId: string, platform: Platform) => void
}

export function CampaignLane(props: CampaignLaneProps): ReactNode {
  const { state, sources, settings, lists, range, scale, onJump } = props
  const { lane, halt, platform } = state
  const { miner, channel } = lane
  const campaign = lane.campaign!
  const { compact, now } = scale
  const { name } = PLATFORM_INFO[platform]
  const openExternal = useOpenExternal()
  const { save } = useSettingsPatch()
  const fix = useFix(platform, halt === 'expired' ? 'expired' : 'problem')
  const [pointed, setPointed] = useState<string>()
  // Pictures with a popover showing: the track stops clipping so it isn't cut off.
  const [shown, setShown] = useState(0)
  const onActive = (on: boolean): void => setShown((n) => Math.max(0, n + (on ? 1 : -1)))

  const halted = halt !== undefined
  const paused = halt === 'paused'
  const message =
    halt === 'offline'
      ? laneText.offline
      : halt === 'expired'
        ? laneText.expired(name)
        : halt === 'problem'
          ? laneText.problem(name)
          : undefined
  const art = boxArtOf(miner, campaign)
  const { past, todo } = splitDrops(lane)
  const drops = [...past, ...todo]
  const timeline = useMemo(() => timelineOf(lane, now), [lane, now])
  // The other two ranges say it in their cells.
  const late = range === 0 ? timeline.late : []
  const drop =
    drops.find((d) => d.drop.id === pointed) ??
    drops.find((d) => d.drop.id === lane.current) ??
    drops.at(-1)
  const done = !!drop && (drop.drop.claimed || isOwed(drop))
  const minutes = drop && (drop.drop.claimed ? drop : dropMinutes(campaign, drop.drop))
  const value =
    drop && minutes ? Math.round((minutes.watched / Math.max(1, minutes.needed)) * 100) : 0
  const right = !drop
    ? ''
    : done
      ? picOf(scale, lane, drop, halted).status
      : halt
        ? drop.drop.id === lane.current
          ? laneText.words[halt]
          : hoursMinutes(drop.due)
        : drop.drop.id === lane.current
          ? dropLeft(drop.needed - drop.watched)
          : picOf(scale, lane, drop, false).status.replace(/^Due /, '')

  const unlinked = (game: string): boolean =>
    linkOf(sources, lists, game, platform).state === 'not-linked'
  const notLinked = !campaign.linked && unlinked(campaign.game)
  const first = queueOf(settings, platform).focus === campaign.id
  const allThree = first && late.length > 0 && notLinked
  const notes = [
    first && (
      <FirstNote
        key="first"
        small={compact}
        onUndo={() => save(queuePatch(platform, { focus: '' }))}
      />
    ),
    late.length > 0 && (
      <LateNote
        key="late"
        late={late}
        open={todo.length}
        campaign={campaign}
        now={now}
        small={compact}
      />
    ),
    notLinked && (
      <NotLinkedNote
        key="link"
        game={campaign.game}
        platform={platform}
        url={campaign.linkUrl}
        small={compact || allThree}
      />
    )
  ].filter((note) => note !== false)
  // The first note goes beside the campaign, the rest beside the channel.
  const beside = notes.slice(1).reverse()
  const url = channel && PLATFORM_INFO[platform].channelUrl(channel.login)
  const narrow = campaign.game.length > (compact ? 12 : 13)
  const size = narrow ? (compact ? 17 : 20) : compact ? 22 : 28

  const items = useMemo(
    () =>
      range === 0
        ? []
        : planOf(miner, lane, now, (id, game) => {
            const own = miner.campaigns.find((c) => c.id === id)!
            const place = placeOf(lists, game)
            return {
              imageUrl: boxArtOf(miner, own),
              priority: place !== NOT_SET && place !== EXCLUDED
            }
          }),
    [range, miner, lane, now, lists]
  )

  return (
    <article className={styles['lane']} aria-label={name} data-target={campaign.id}>
      <div
        className={`${styles['art']} ${halted ? styles['off'] : ''}`}
        style={art ? undefined : { background: letterCover(campaign.game).background }}
        aria-hidden="true"
      >
        {art && <Cover game={campaign.game} url={art} width="112%" height="280%" />}
      </div>
      <div className={styles['inner']}>
        <div className={styles['left']}>
          <Cover
            game={campaign.game}
            url={art}
            width={compact ? 69 : 87}
            height={compact ? 92 : 116}
            radius={4}
            letterSize={40}
            letterPadding="8px 10px"
            alt={campaign.game}
            className={styles['cover']}
          />
          <div className={`${styles['grow']} ${compact ? styles['small'] : ''}`}>
            <div className={styles['title']}>
              <PlatformMark platform={platform} size={12} onArt />
              <h1
                className={`${styles['cut']} ${styles['grow']}`}
                style={{ fontSize: size }}
                title={campaign.game}
              >
                {campaign.game}
              </h1>
              {halt === 'expired' || halt === 'problem' ? (
                <Button variant="fix" className={styles['action']} onClick={fix}>
                  {halt === 'expired' ? laneText.signIn : laneText.tryNow}
                </Button>
              ) : (
                <PauseButton platform={platform} paused={paused || (miner.userPaused ?? false)} />
              )}
            </div>
            {message ? (
              <div className={styles['message']} role="status">
                <Icon name={halt === 'offline' ? 'wifiOff' : 'warn'} size={15} />
                <span className={styles['grow']}>{message}</span>
              </div>
            ) : (
              <>
                <div className={styles['info']}>
                  <span className={styles['cut']} title={campaign.name}>
                    {campaign.name}
                  </span>
                  <span className={styles['ends']}>
                    {` ${t.campaignEnds(duration(endsIn(campaign, now)))}`}
                  </span>
                  {notes[0] && <span className={styles['notes']}>{notes[0]}</span>}
                </div>
                <div className={styles['info']}>
                  {channel ? (
                    <span className={styles['cut']}>
                      {paused ? strings.now.lastWatched : strings.now.watching}{' '}
                      <a
                        href={url}
                        title={strings.channel.watchOn(name)}
                        onClick={(event) => {
                          event.preventDefault()
                          openExternal(url!)
                        }}
                      >
                        {channel.name}
                      </a>
                      {!paused && !compact && !allThree && channel.viewers !== undefined
                        ? ` · ${strings.now.viewers(count(channel.viewers))}`
                        : ''}
                    </span>
                  ) : (
                    <span className={styles['cut']} role="status" title={miner.message}>
                      {miner.message}
                    </span>
                  )}
                  <Change platform={platform} campaignId={campaign.id} />
                  {beside.length > 0 && <span className={styles['notes']}>{beside}</span>}
                </div>
              </>
            )}
            {drop && minutes && (
              <>
                <div className={styles['dropLine']}>
                  <span className={`${styles['cut']} ${styles['strong']}`} title={drop.drop.name}>
                    {drop.drop.name}
                  </span>
                  <span className={`${styles['num']} ${styles['minutes']}`}>
                    {progressText(minutes.watched, minutes.needed)}
                  </span>
                  <span className={styles['grow']} />
                  <span className={`${styles['num']} ${styles['strong']}`}>{right}</span>
                </div>
                <ProgressBar
                  label={drop.drop.name}
                  value={value}
                  color={done ? 'var(--success)' : halted ? '#9aa6b3' : undefined}
                  track="rgba(255, 255, 255, 0.2)"
                  style={{ marginTop: 4 }}
                />
              </>
            )}
          </div>
        </div>
        <div className={`${styles['track']} ${shown > 0 || range !== 0 ? styles['open'] : ''}`}>
          {range === 0 ? (
            <LaneTrack
              lane={lane}
              timeline={timeline}
              platform={platform}
              scale={scale}
              ticks={props.ticks}
              halted={halted}
              dim={halted && !paused}
              lists={lists}
              unlinked={(id, game) =>
                !miner.campaigns.find((c) => c.id === id)?.linked && unlinked(game)
              }
              onPoint={setPointed}
              onActive={onActive}
            />
          ) : (
            <SpanZone
              range={range}
              items={items}
              scale={scale}
              stopped={halted}
              past={past.length > 0 && !compact}
              onJump={(id) => onJump(id, platform)}
              lane={state}
              onPoint={setPointed}
              onActive={onActive}
            />
          )}
        </div>
      </div>
    </article>
  )
}

/** The cells, right of the time now, with the claimed drops left of it when there's room. */
function SpanZone(props: {
  range: Range
  items: ReturnType<typeof planOf>
  scale: Scale
  stopped: boolean
  past: boolean
  lane: Extract<LaneState, { kind: 'lane' }>
  onJump: (campaignId: string) => void
  onPoint: (id: string | undefined) => void
  onActive: (on: boolean) => void
}): ReactNode {
  const { range, items, scale, stopped, lane, onPoint, onActive } = props
  const { compact } = scale
  return (
    <>
      {!compact && (
        <PastDrops
          lane={lane.lane}
          scale={scale}
          halted={lane.halt !== undefined}
          onPoint={(id) => {
            onPoint(id)
            onActive(id !== undefined)
          }}
        />
      )}
      <div className={`${styles['zone']} ${compact ? styles['wide'] : ''}`}>
        <Span
          mode={range === 1 ? 'day' : 'week'}
          items={items}
          now={scale.now}
          width={scale.track + 78 - (compact ? 0 : 78)}
          compact={compact}
          stopped={stopped}
          onJump={props.onJump}
        />
        <div className={styles['marks']} aria-hidden="true">
          <div className={styles['nowLine']} />
        </div>
      </div>
    </>
  )
}

export function WaitLane(props: {
  state: Extract<LaneState, { kind: 'wait' }>
  source: PlatformState
  scale: Scale
  /** The first range: placeholders where the drops will be. */
  bones: boolean
}): ReactNode {
  const { state, source, scale } = props
  const { platform, loading } = state
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => setLate(true), COUNT_AFTER_MS)
    return () => window.clearTimeout(timer)
  }, [loading])
  const progress = source.miner?.loading
  const counted = late && loading && progress
  const { compact } = scale
  return (
    <article className={styles['lane']} aria-label={PLATFORM_INFO[platform].name} aria-busy="true">
      <div className={styles['inner']}>
        <div className={styles['wait']} role="status">
          <Placeholder width={compact ? 69 : 87} height={compact ? 92 : 116} />
          <div className={styles['grow']}>
            <div className={styles['waitTitle']}>
              <PlatformMark platform={platform} size={12} decorative />
              <span className={styles['cut']}>
                {loading ? laneText.loading : laneText.checking}
              </span>
              <Spinner />
            </div>
            {counted ? (
              <div className={`${styles['count']} ${styles['cut']} ${styles['num']}`}>
                {laneText.soFar(progress.loaded, progress.total)}
              </div>
            ) : (
              <Placeholder width="62%" height={11} style={{ display: 'block', marginTop: 14 }} />
            )}
            <Placeholder width="100%" height={6} style={{ display: 'block', marginTop: 17 }} />
          </div>
        </div>
        <div className={styles['track']}>
          {props.bones && loading && (
            <div className={styles['zone']}>
              {[1, 2, 3, 4, 5, 6].map((h) => (
                <span
                  key={h}
                  className={styles['bone']}
                  style={{ left: percent(scale, (scale.span / 7) * h) }}
                >
                  <Placeholder width={44} height={44} />
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

export function IdleLane(props: {
  state: Extract<LaneState, { kind: 'idle' }>
  lists: Lists
  miner: PlatformState['miner']
  /** "AION 2, Wed 6:00 PM". */
  next: string | undefined
}): ReactNode {
  const { state, miner, next } = props
  const { platform, why, campaign } = state
  const { name } = PLATFORM_INFO[platform]
  const fix = useFix(
    platform,
    why === 'expired' ? 'expired' : why === 'problem' ? 'problem' : 'check'
  )
  const stopped = why === 'expired' || why === 'problem'
  const title =
    why === 'expired'
      ? laneText.expiredAtStart(name)
      : why === 'problem'
        ? laneText.problemAtStart(name)
        : why === 'offline'
          ? laneText.words.offline
          : why === 'empty'
            ? strings.now.nothing(name)
            : laneText.nothingToWatch(name)
  const line =
    why === 'expired'
      ? laneText.signInToStart(name)
      : why === 'problem'
        ? laneText.stillTrying
        : why === 'offline'
          ? laneText.offline
          : why === 'empty'
            ? next && t.nextIs(next)
            : why === 'nolive'
              ? laneText.goesFirst(campaign!.game, platform)
              : laneText.onlyCampaign(campaign!.game, platform)
  return (
    <article className={styles['lane']} aria-label={name}>
      <div className={styles['idle']}>
        {why === 'nolive' && campaign && miner && (
          <Cover game={campaign.game} url={boxArtOf(miner, campaign)} width={45} height={60} />
        )}
        {stopped && <Icon name="warn" size={18} className={styles['warnIcon']} />}
        <PlatformMark platform={platform} size={12} decorative />
        <div className={styles['grow']}>
          <h1 className={styles['cut']}>{title}</h1>
          {line && (
            <div className={styles['cut']} title={line}>
              {line}
            </div>
          )}
        </div>
        {stopped ? (
          <Button variant="fix" onClick={fix}>
            {why === 'expired' ? laneText.signIn : laneText.tryNow}
          </Button>
        ) : (
          (why === 'nolive' || why === 'alone') && (
            <Button className={styles['quiet']} onClick={fix}>
              <Icon name="rotateCw" size={13} />
              {laneText.checkNow}
            </Button>
          )
        )}
      </div>
    </article>
  )
}
