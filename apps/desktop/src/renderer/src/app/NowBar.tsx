// Collecting now, along the bottom (the design's App-Now): half the bar per signed-in platform.
import type { SettingsView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { currentOf, dropMinutes, quietMessage } from './current'
import { queueOf, useOpenExternal, usePause } from './data'
import { count, hoursMinutes, progressText } from './format'
import styles from './NowBar.module.css'
import { PLATFORM_INFO, type Platform } from './platform'
import { routeHref } from './router'
import type { PlatformState } from './sources'
import { strings } from './strings'
import { Button } from './ui/Button'
import { ChannelPicker } from './ui/ChannelPicker'
import { DropPicture } from './ui/DropPicture'
import { Icon } from './ui/Icon'
import { PlatformMark } from './ui/PlatformMark'
import { ProgressBar } from './ui/ProgressBar'
import ui from './ui/ui.module.css'

const t = strings.now

function PauseButton(props: { platform: Platform; paused: boolean }): ReactNode {
  const { platform, paused } = props
  const { label, toggle, saving } = usePause(platform, paused)
  return (
    <Button
      variant={paused ? 'go' : 'plain'}
      className={styles['pause']}
      aria-label={label}
      title={label}
      disabled={saving}
      onClick={toggle}
    >
      <Icon name={paused ? 'play' : 'pause'} size={15} />
    </Button>
  )
}

function ChannelName(props: { platform: Platform; login: string; name: string }): ReactNode {
  const openExternal = useOpenExternal()
  const site = PLATFORM_INFO[props.platform]
  const url = site.channelUrl(props.login)
  return (
    <a
      className={styles['channel']}
      href={url}
      title={strings.channel.watchOn(site.name)}
      onClick={(event) => {
        // The window never navigates; main opens it in the browser.
        event.preventDefault()
        openExternal(url)
      }}
    >
      {props.name}
    </a>
  )
}

function Half(props: { state: PlatformState; settings: SettingsView }): ReactNode {
  const { platform, miner } = props.state
  const { name } = PLATFORM_INFO[platform]
  const paused = miner?.userPaused ?? queueOf(props.settings, platform).paused
  const now = miner && currentOf(miner, paused)
  const campaign = now?.campaign
  const drop = now?.drop

  if (!miner || !campaign || !drop) {
    const message = quietMessage(miner, paused, name)
    return (
      <section className={styles['half']} aria-label={name}>
        <PlatformMark platform={platform} />
        <div className={`${styles['body']} ${ui['cut']}`} role="status" title={message}>
          {message}
        </div>
        {miner && miner.status !== 'stopped' && <PauseButton platform={platform} paused={paused} />}
      </section>
    )
  }

  const channel = now.channel
  const minutes = dropMinutes(campaign, drop)
  const trouble = !paused && (miner.status === 'error' || miner.status === 'paused')
  return (
    <section className={styles['half']} aria-label={name}>
      <DropPicture
        name={drop.name}
        imageUrl={drop.imageUrl}
        state={paused ? 'waiting' : 'current'}
        size={50}
      />
      <div className={styles['body']}>
        <div className={styles['line']}>
          <PlatformMark platform={platform} />
          <a className={styles['game']} href={routeHref({ page: 'drops' })}>
            {campaign.game}
          </a>
          <span className={`${ui['cut']} ${ui['muted']}`}>{drop.name}</span>
        </div>
        <div className={styles['sub']}>
          {channel && !trouble ? (
            <span className={ui['cut']}>
              <span className={`${ui['muted']} ${styles['wide']}`}>
                {paused ? t.lastWatched : t.watching}{' '}
              </span>
              <ChannelName platform={platform} login={channel.login} name={channel.name} />
              {channel.viewers !== undefined && (
                <span className={`${ui['muted']} ${styles['wide']}`}>
                  {' · '}
                  {t.viewers(count(channel.viewers))}
                </span>
              )}
            </span>
          ) : (
            <span className={ui['cut']} role="status" title={miner.message}>
              {miner.message}
            </span>
          )}
          <ChannelPicker
            platform={platform}
            miner={miner}
            campaign={campaign}
            variant="plain"
            up
            compactIcon
          />
        </div>
      </div>
      <div className={styles['progress']}>
        <div className={styles['times']}>
          <span>{progressText(minutes.watched, minutes.needed)}</span>
          <strong>{paused ? t.paused : hoursMinutes(minutes.left)}</strong>
        </div>
        <ProgressBar
          label={drop.name}
          value={(minutes.watched / Math.max(1, minutes.needed)) * 100}
          color={paused ? 'var(--text-muted)' : undefined}
        />
      </div>
      <PauseButton platform={platform} paused={paused} />
    </section>
  )
}

export function NowBar(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
  /** Slides in (on Drops, once Current has scrolled away). */
  slide?: boolean
}): ReactNode {
  const on = props.sources.filter((s) => s.signedIn)
  if (on.length === 0) return null
  return (
    <footer
      className={`${styles['bar']} ${props.slide ? styles['slide'] : ''}`}
      aria-label={t.label}
    >
      {on.map((state) => (
        <Half key={state.platform} state={state} settings={props.settings} />
      ))}
    </footer>
  )
}
