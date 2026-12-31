// The mini player's platforms: a lane each at the standard size, a row each at the smallest, and
// the channel list that opens in the lanes' place.
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { usePause } from '../data'
import { boxArtOf } from '../drops/art'
import { count, hoursMinutes, progressText } from '../format'
import { CALLS, PLATFORM_INFO } from '../platform'
import { strings } from '../strings'
import { Button, IconButton } from '../ui/Button'
import { channelOptions } from '../ui/channel-options'
import { Cover } from '../ui/Cover'
import { DropPicture } from '../ui/DropPicture'
import { Icon } from '../ui/Icon'
import { MenuItem, MenuRule } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { ProgressBar } from '../ui/ProgressBar'
import styles from './Mini.module.css'
import type { MiniLane } from './model'

const t = strings.mini
const PAUSED_BAR = '#9aa6b3'

const percentOf = (minutes: { watched: number; needed: number }): number =>
  (minutes.watched / Math.max(1, minutes.needed)) * 100

const timeLeft = (lane: MiniLane): string =>
  lane.paused ? strings.now.paused : hoursMinutes(lane.now!.minutes.left)

export function Lane(props: { lane: MiniLane; onChannels: () => void }): ReactNode {
  const { lane } = props
  const { platform, paused, now, message } = lane
  const { name } = PLATFORM_INFO[platform]
  const pause = usePause(platform, paused)
  const button = lane.canPause && (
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
  if (!now) {
    return (
      <article className={styles['lane']} aria-label={name}>
        <div className={styles['laneRow']}>
          <PlatformMark platform={platform} />
          <div className={`${styles['grow']} ${styles['cut']}`} role="status" title={message}>
            {message}
          </div>
          {button}
        </div>
      </article>
    )
  }
  const { campaign, drop, minutes, channel, trouble } = now
  const miner = lane.state.miner!
  const channelName = channel && !trouble ? channel.name : undefined
  const channelText = channelName ?? miner.message ?? ''
  return (
    <article className={styles['lane']} aria-label={name}>
      <div className={styles['art']} style={{ opacity: paused ? 0.35 : 1 }} aria-hidden="true">
        <Cover game={campaign.game} url={boxArtOf(miner, campaign)} width="112%" height="280%" />
      </div>
      <div className={styles['laneRow']}>
        <DropPicture
          name={drop.name}
          imageUrl={drop.imageUrl}
          state={paused ? 'waiting' : 'current'}
          size={66}
        />
        <div className={styles['grow']}>
          <div className={styles['title']}>
            <PlatformMark platform={platform} />
            <h1 className={`${styles['grow']} ${styles['cut']}`} title={campaign.game}>
              {campaign.game}
            </h1>
            <strong>{timeLeft(lane)}</strong>
          </div>
          <div className={styles['dropLine']}>
            <span className={`${styles['grow']} ${styles['cut']}`} title={drop.name}>
              {drop.name}
            </span>
            <span className={styles['soft']}>{progressText(minutes.watched, minutes.needed)}</span>
          </div>
          <ProgressBar
            label={drop.name}
            value={percentOf(minutes)}
            color={paused ? PAUSED_BAR : undefined}
            track="rgba(255, 255, 255, 0.2)"
            style={{ height: 5, margin: '4px 0 3px' }}
          />
          <button
            data-channel={platform}
            type="button"
            className={styles['channel']}
            aria-label={channelName ? t.changeFrom(channelName) : strings.channel.changeFor(name)}
            title={channelName ? t.changeTitle : channelText || t.changeTitle}
            onClick={props.onChannels}
          >
            <span className={styles['cut']}>{channelText}</span>
            {channelName && channel?.viewers !== undefined && (
              <span className={styles['viewers']}>
                {strings.now.viewers(count(channel.viewers))}
              </span>
            )}
            <Icon name="swap" size={12} />
          </button>
        </div>
        {button}
      </div>
    </article>
  )
}

/** The same channels and calls as the main window's "Change" (ui/ChannelPicker.tsx). */
export function ChannelList(props: { lane: MiniLane; onBack: () => void }): ReactNode {
  const { lane, onBack } = props
  const { platform } = lane
  const { campaign } = lane.now!
  const miner = lane.state.miner!
  const select = useMutation({ mutationFn: CALLS[platform].selectChannel })
  const back = useRef<HTMLSpanElement>(null)
  const pick = (id: string | undefined): void => {
    select.mutate(id)
    onBack()
  }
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
      aria-label={strings.channel.changeFor(PLATFORM_INFO[platform].name)}
    >
      <div className={styles['channelsHead']}>
        <span ref={back}>
          <IconButton label={t.back} icon="back" iconSize={13} onClick={onBack} />
        </span>
        <PlatformMark platform={platform} />
        <span className={`${styles['grow']} ${styles['cut']}`} title={campaign.game}>
          {campaign.game}
        </span>
      </div>
      <div className={styles['channelRows']}>
        {channelOptions(campaign, miner.channels, miner.watching?.id).map((c) => (
          <MenuItem
            key={c.id}
            checked={miner.watching?.id === c.id}
            disabled={!c.counts}
            onClick={() => pick(c.id)}
            end={
              <span className={styles['muted']}>
                {c.viewers === undefined ? '' : count(c.viewers)}
              </span>
            }
          >
            {c.name}
          </MenuItem>
        ))}
        {miner.selected && (
          <>
            <MenuRule />
            <MenuItem icon="swap" onClick={() => pick(undefined)}>
              {strings.channel.letAppChoose}
            </MenuItem>
          </>
        )}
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

export function Strip(props: { lane: MiniLane; windowButtons?: ReactNode }): ReactNode {
  const { lane } = props
  const { platform, paused, now, message } = lane
  const pause = usePause(platform, paused)
  const drag = useRowDrag()
  return (
    <article className={styles['strip']} aria-label={PLATFORM_INFO[platform].name} {...drag}>
      {now && (
        <DropPicture name={now.drop.name} imageUrl={now.drop.imageUrl} state="waiting" size={28} />
      )}
      <PlatformMark platform={platform} />
      {now ? (
        <>
          <span className={`${styles['stripGame']} ${styles['cut']}`} title={now.campaign.game}>
            {now.campaign.game}
          </span>
          <span className={`${styles['stripDrop']} ${styles['cut']}`} title={now.drop.name}>
            {now.drop.name}
          </span>
        </>
      ) : (
        <span className={`${styles['stripDrop']} ${styles['cut']}`} role="status" title={message}>
          {message}
        </span>
      )}
      {props.windowButtons}
      {now && <strong>{timeLeft(lane)}</strong>}
      {lane.canPause && (
        <IconButton
          label={pause.label}
          icon={paused ? 'play' : 'pause'}
          iconSize={13}
          className={styles['stripPause']}
          disabled={pause.saving}
          onClick={pause.toggle}
        />
      )}
      {now && (
        <ProgressBar
          label={now.drop.name}
          value={percentOf(now.minutes)}
          color={paused ? PAUSED_BAR : undefined}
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
