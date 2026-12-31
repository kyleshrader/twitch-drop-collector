// The mini player's platforms: a lane each at the standard size, a row each at the smallest, and
// the channel list that opens in the lanes' place.
import { useMutation } from '@tanstack/react-query'
import type { ShowInput } from '@tdc/ipc-contract'
import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { barStrings } from '../bar-strings'
import { usePause } from '../data'
import { boxArtOf } from '../drops/art'
import { count, hoursMinutes, progressText } from '../format'
import { CALLS, type Platform } from '../platform'
import { Button, IconButton } from '../ui/Button'
import { ChannelPicker } from '../ui/ChannelPicker'
import { Cover } from '../ui/Cover'
import { DropPicture } from '../ui/DropPicture'
import { Icon, type IconName } from '../ui/Icon'
import { Placeholder } from '../ui/Placeholder'
import { PlatformMark } from '../ui/PlatformMark'
import { ProgressBar } from '../ui/ProgressBar'
import { Spinner } from '../ui/Spinner'
import styles from './Mini.module.css'
import { haltWord, nameOf, type Half } from './model'

const t = barStrings.mini
const b = barStrings.bar
const PAUSED_BAR = '#9aa6b3'

type LaneHalf = Extract<Half, { kind: 'lane' }>
type Open = (show: ShowInput) => void

const percentOf = (minutes: { watched: number; needed: number }): number =>
  (minutes.watched / Math.max(1, minutes.needed)) * 100

const timeLeft = (half: LaneHalf): string =>
  half.halt ? haltWord(half.halt) : hoursMinutes(half.minutes.left)

function useFixes(platform: Platform): { signIn: () => void; reload: () => void } {
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const reload = useMutation({
    mutationFn: () => invoke(platform === 'kick' ? 'kick:reload' : 'miner:reload')
  })
  return { signIn: () => signIn.mutate(), reload: () => reload.mutate() }
}

/** The cover and the item, each opening its page in the main window. */
function Pair(props: {
  half: LaneHalf
  small?: boolean
  open: Open
  children?: ReactNode
}): ReactNode {
  const { half, small = false, open } = props
  const { campaign, drop, halt } = half
  const art = boxArtOf(half.state.miner!, campaign)
  return (
    <div
      className={small ? styles['pairSmall'] : styles['pair']}
      style={halt ? { opacity: 0.6 } : undefined}
    >
      <button
        type="button"
        className={styles['coverButton']}
        title={campaign.game}
        aria-label={b.gamePage(campaign.game)}
        onClick={() => open({ page: 'game', game: campaign.game })}
      >
        <Cover
          game={campaign.game}
          url={art}
          width={small ? 21 : 50}
          height={small ? 28 : 66}
          radius={small ? 2 : 4}
          letterSize={small ? 12 : 20}
          letterPadding={small ? '3px 4px' : '5px 6px'}
        />
      </button>
      <button
        type="button"
        className={styles['itemButton']}
        title={drop.name}
        aria-label={b.showOnDrops(drop.name)}
        onClick={() => open({ page: 'drops', campaignId: campaign.id })}
      >
        <DropPicture
          name={drop.name}
          imageUrl={drop.imageUrl}
          state={halt ? 'waiting' : 'current'}
          size={small ? 28 : 42}
        />
      </button>
    </div>
  )
}

function Name(props: { half: LaneHalf; className: string; open: Open }): ReactNode {
  const { game } = props.half.campaign
  return (
    <button
      type="button"
      className={`${styles['name']} ${styles['cut']} ${props.className}`}
      title={game}
      onClick={() => props.open({ page: 'game', game })}
    >
      {game}
    </button>
  )
}

function Unlinked(): ReactNode {
  return (
    <span className={styles['unlinked']} role="img" aria-label={b.notLinked} title={b.notLinkedTip}>
      <Icon name="unlink" size={13} />
    </span>
  )
}

function OwedButton(props: {
  owed: NonNullable<Half['owed']>
  short?: boolean
  open: Open
}): ReactNode {
  const { owed, short, open } = props
  return (
    <button
      type="button"
      className={`${styles['owed']} ${short ? styles['owedShort'] : ''}`}
      title={owed.tip}
      aria-label={b.owedLabel(owed.count)}
      onClick={() => open({ page: 'linkToClaim' })}
    >
      <Icon name="link" size={11} />
      <span className={styles['caps']}>{short ? owed.count : b.owedLabel(owed.count)}</span>
    </button>
  )
}

function Status(props: {
  icon?: IconName | undefined
  muted?: boolean
  children: ReactNode
}): ReactNode {
  return (
    <div
      className={`${styles['status']} ${props.muted ? styles['statusMuted'] : ''}`}
      role="status"
    >
      {props.icon && <Icon name={props.icon} size={13} />}
      <span className={styles['cut']}>{props.children}</span>
    </div>
  )
}

export function Lane(props: { half: Half; onChannels: () => void; open: Open }): ReactNode {
  const { half, open } = props
  const { platform } = half
  const name = nameOf(platform)
  const pause = usePause(platform, half.kind === 'lane' ? half.halt === 'paused' : true)
  const fixes = useFixes(platform)
  const pauseButton = (paused: boolean): ReactNode => (
    <Button
      variant={paused ? 'go' : 'onArtwork'}
      className={styles['pause']}
      aria-label={pause.label}
      title={pause.label}
      disabled={pause.saving}
      onClick={pause.toggle}
    >
      <Icon name={paused ? 'play' : 'pause'} size={14} />
    </Button>
  )

  if (half.kind !== 'lane') {
    const wait = half.kind === 'wait'
    const title = wait
      ? half.loading
        ? b.loading
        : b.checkingSession
      : {
          nolive: t.nothingToWatch,
          empty: t.nothingToCollect,
          expired: b.expiredTitle(name),
          problem: b.notAnswering(name),
          offline: b.offline
        }[half.why]
    const why = wait ? undefined : half.why
    const second =
      why === 'nolive'
        ? b.checkEvery(platform)
        : why === 'empty'
          ? half.kind === 'idle' && half.next && b.next(half.next)
          : why === 'offline'
            ? t.noConnection
            : undefined
    return (
      <article className={`${styles['lane']} ${styles['quiet']}`} aria-label={name}>
        <div className={styles['laneRow']}>
          {wait ? (
            <Placeholder width={66} height={66} />
          ) : (
            <span className={styles['gift']} aria-hidden="true">
              <Icon name="gift" size={30} />
            </span>
          )}
          <div className={styles['grow']}>
            <div className={styles['title']}>
              <PlatformMark platform={platform} />
              <h1 className={styles['cut']} title={title}>
                {title}
              </h1>
              {wait && (
                <span className={styles['spinner']}>
                  <Spinner />
                </span>
              )}
            </div>
            {second && <Status muted>{second}</Status>}
          </div>
          {why === 'nolive' && (
            <Button className={styles['fix']} onClick={fixes.reload}>
              {b.checkNow}
            </Button>
          )}
          {why === 'expired' && (
            <Button variant="fix" className={styles['fix']} onClick={fixes.signIn}>
              {b.signIn}
            </Button>
          )}
          {why === 'problem' && (
            <Button variant="fix" className={styles['fix']} onClick={fixes.reload}>
              {b.tryNow}
            </Button>
          )}
        </div>
      </article>
    )
  }

  const { campaign, drop, minutes, channel, halt, unlinked, owed } = half
  const miner = half.state.miner!
  const paused = halt === 'paused'
  const watching = (halt === undefined || paused) && channel
  return (
    <article className={styles['lane']} aria-label={name}>
      <div className={styles['art']} style={{ opacity: halt ? 0.35 : 1 }} aria-hidden="true">
        <Cover game={campaign.game} url={boxArtOf(miner, campaign)} width="112%" height="280%" />
      </div>
      <div className={styles['laneRow']}>
        <Pair half={half} open={open} />
        <div className={styles['grow']}>
          <div className={styles['title']}>
            <PlatformMark platform={platform} onArt />
            <h1 className={styles['grow']}>
              <Name half={half} className={styles['laneName']!} open={open} />
            </h1>
            {unlinked && <Unlinked />}
            <strong>{timeLeft(half)}</strong>
          </div>
          <div className={styles['dropLine']}>
            <button
              type="button"
              className={`${styles['name']} ${styles['grow']} ${styles['cut']}`}
              title={drop.name}
              onClick={() => open({ page: 'drops', campaignId: campaign.id })}
            >
              {drop.name}
            </button>
            <span className={styles['soft']}>{progressText(minutes.watched, minutes.needed)}</span>
          </div>
          <ProgressBar
            label={drop.name}
            value={percentOf(minutes)}
            color={halt ? PAUSED_BAR : undefined}
            track="rgba(255, 255, 255, 0.2)"
            style={{ height: 5, margin: '4px 0 3px' }}
          />
          {(watching || owed) && (
            <div className={styles['channelLine']}>
              {watching && (
                <button
                  data-channel={platform}
                  type="button"
                  className={styles['channel']}
                  aria-label={t.changeFrom(channel.name)}
                  title={barStrings.bar.changeChannel}
                  onClick={props.onChannels}
                >
                  <span className={styles['cut']}>{channel.name}</span>
                  {!paused && channel.viewers !== undefined && (
                    <span className={styles['viewers']}>{b.viewers(count(channel.viewers))}</span>
                  )}
                  <Icon name="swap" size={12} />
                </button>
              )}
              {owed && (
                <>
                  <span className={styles['grow']} />
                  <OwedButton owed={owed} open={open} />
                </>
              )}
            </div>
          )}
          {halt === 'offline' && <Status icon="wifiOff">{t.noConnection}</Status>}
          {halt === 'expired' && <Status icon="warn">{b.expired}</Status>}
          {halt === 'problem' && <Status icon="warn">{b.notAnswering(name)}</Status>}
          {!watching && !halt && !owed && miner.message && <Status>{miner.message}</Status>}
        </div>
        {halt === 'expired' && (
          <Button variant="fix" className={styles['fix']} onClick={fixes.signIn}>
            {b.signIn}
          </Button>
        )}
        {halt === 'problem' && (
          <Button variant="fix" className={styles['fix']} onClick={fixes.reload}>
            {b.tryNow}
          </Button>
        )}
        {halt !== 'expired' && halt !== 'problem' && pauseButton(paused)}
      </div>
    </article>
  )
}

/** The same channel list as the main window's "Change", over the lanes. */
export function ChannelList(props: { half: LaneHalf; onBack: () => void }): ReactNode {
  const { half, onBack } = props
  const { platform } = half
  const back = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    back.current?.querySelector('button')?.focus()
  }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onBack])
  return (
    <div
      className={styles['channels']}
      role="dialog"
      aria-label={barStrings.bar.changeChannel}
      data-keys="menu"
    >
      <div className={styles['channelsHead']}>
        <span ref={back}>
          <IconButton label={t.back} icon="back" iconSize={13} onClick={onBack} />
        </span>
        <PlatformMark platform={platform} />
        <span className={`${styles['grow']} ${styles['cut']}`} title={half.campaign.game}>
          {half.campaign.game}
        </span>
      </div>
      <div className={styles['channelList']}>
        <ChannelPicker platform={platform} close={onBack} />
      </div>
    </div>
  )
}

/**
 * Dragging a row moves the window. Main follows the pointer: an app-region drag would swallow
 * the hover that shows Larger and Close.
 */
function useRowDrag(): {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerUp: () => void
  onLostPointerCapture: () => void
} {
  const dragging = useRef(false)
  const stop = (): void => {
    if (!dragging.current) return
    dragging.current = false
    void invoke('miniPlayer:drag', { dragging: false })
  }
  useEffect(() => {
    window.addEventListener('blur', stop)
    return () => window.removeEventListener('blur', stop)
  })
  return {
    onPointerDown(event) {
      if (event.button !== 0 || (event.target as Element).closest('button')) return
      event.currentTarget.setPointerCapture(event.pointerId)
      dragging.current = true
      void invoke('miniPlayer:drag', { dragging: true })
    },
    onPointerUp: stop,
    onLostPointerCapture: stop
  }
}

export function Strip(props: { half: Half; windowButtons?: ReactNode; open: Open }): ReactNode {
  const { half, open } = props
  const { platform, owed } = half
  const lane = half.kind === 'lane' ? half : undefined
  const halt = lane?.halt
  const paused = halt === 'paused'
  const pause = usePause(platform, paused)
  const fixes = useFixes(platform)
  const drag = useRowDrag()
  const name = nameOf(platform)
  const quiet =
    half.kind === 'wait'
      ? half.loading
        ? t.loading
        : t.checking
      : half.kind === 'idle'
        ? {
            nolive: t.nothingToWatch,
            empty: t.nothingToCollect,
            expired: b.expired,
            problem: b.retrying,
            offline: b.offline
          }[half.why]
        : undefined
  const expired = halt === 'expired' || (half.kind === 'idle' && half.why === 'expired')
  const trouble = halt === 'offline' || halt === 'problem'
  const canPause = lane !== undefined && !expired
  return (
    <article className={styles['strip']} aria-label={name} {...drag}>
      {lane ? (
        <Pair half={lane} small open={open} />
      ) : half.kind === 'wait' ? (
        <Placeholder width={28} height={28} />
      ) : (
        <span className={styles['giftSmall']} aria-hidden="true">
          <Icon name="gift" size={13} />
        </span>
      )}
      <PlatformMark platform={platform} />
      {lane ? (
        <>
          <Name half={lane} className={styles['stripGame']!} open={open} />
          {lane.unlinked && <Unlinked />}
          <button
            type="button"
            className={`${styles['name']} ${styles['stripDrop']} ${styles['cut']}`}
            title={lane.drop.name}
            onClick={() => open({ page: 'drops', campaignId: lane.campaign.id })}
          >
            {lane.drop.name}
          </button>
        </>
      ) : (
        <>
          <span className={`${styles['stripQuiet']} ${styles['cut']}`} role="status" title={quiet}>
            {quiet}
          </span>
          {half.kind === 'wait' && (
            <span className={styles['spinner']}>
              <Spinner />
            </span>
          )}
          <span className={styles['grow']} />
        </>
      )}
      {owed && <OwedButton owed={owed} short open={open} />}
      {props.windowButtons}
      {lane && !expired && (
        <strong className={trouble ? styles['trouble'] : undefined}>
          {trouble && <Icon name={halt === 'offline' ? 'wifiOff' : 'warn'} size={13} />}
          {timeLeft(lane)}
        </strong>
      )}
      {expired && (
        <Button variant="fix" className={styles['stripSignIn']} onClick={fixes.signIn}>
          {b.signIn}
        </Button>
      )}
      {canPause && (
        <IconButton
          label={pause.label}
          icon={paused ? 'play' : 'pause'}
          iconSize={13}
          className={styles['stripPause']}
          disabled={pause.saving}
          onClick={pause.toggle}
        />
      )}
      {lane && (
        <ProgressBar
          label={lane.drop.name}
          value={percentOf(lane.minutes)}
          color={halt ? PAUSED_BAR : undefined}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            borderRadius: 0
          }}
        />
      )}
    </article>
  )
}
