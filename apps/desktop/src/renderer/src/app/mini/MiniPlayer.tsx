// The mini player (the design's Mini-Player): a small window of its own, 400 wide, as tall as
// what it shows.
import '@fontsource-variable/inter'
import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useMiniPlayer, useSettings } from '../../live'
import { queueOf } from '../data'
import { sidesOf } from '../drops/model'
import type { Platform } from '../platform'
import { useSources } from '../sources'
import { strings } from '../strings'
import tokens from '../tokens.module.css'
import { IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { ChannelList, Lane, Strip } from './Lanes'
import styles from './Mini.module.css'
import { miniLanes } from './model'
import { NextUp } from './NextUp'

const t = strings.mini

/** Tells main how tall the content is, whenever that changes. */
function useReportHeight(): (el: HTMLElement | null) => (() => void) | undefined {
  return useCallback((el) => {
    if (!el) return undefined
    let sent = 0
    const report = (): void => {
      const height = Math.ceil(el.getBoundingClientRect().height)
      if (height === 0 || height === sent) return
      sent = height
      void invoke('miniPlayer:resize', { height })
    }
    const observer = new ResizeObserver(report)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
}

export function MiniPlayer(): ReactNode {
  const sources = useSources()
  const settings = useSettings()
  const player = useMiniPlayer()
  const change = useMutation({
    mutationFn: (patch: { compact?: boolean; onTop?: boolean }) =>
      invoke('miniPlayer:change', patch)
  })
  const close = useMutation({ mutationFn: () => invoke('miniPlayer:close') })
  const openFull = useMutation({ mutationFn: () => invoke('miniPlayer:openFullWindow') })
  const root = useReportHeight()
  const [nextOpen, setNextOpen] = useState(false)
  // The platform whose channel list is open, and the button to go back to.
  const [channelsFor, setChannelsFor] = useState<Platform>()
  const returnTo = useRef<Platform>(undefined)
  const back = useCallback(() => setChannelsFor(undefined), [])
  useEffect(() => {
    if (channelsFor || !returnTo.current) return
    document.querySelector<HTMLElement>(`[data-channel="${returnTo.current}"]`)?.focus()
    returnTo.current = undefined
  }, [channelsFor])

  const paused = settings && {
    twitch: queueOf(settings, 'twitch').paused,
    kick: queueOf(settings, 'kick').paused
  }
  const lanes = paused && miniLanes(sources, paused)
  // Nothing until there is something true to show: main shows the window on the first height.
  if (!settings || !paused || !lanes || !player) return null

  const signedOut = lanes.length === 0
  // Signed out, the smallest size has nowhere to open the full window from.
  const compact = player.compact && !signedOut
  const choosing = lanes.find((l) => l.platform === channelsFor && l.now)
  const closeButton = (
    <IconButton
      label={t.close}
      icon="x"
      iconSize={13}
      className={styles['barButton']}
      onClick={() => close.mutate()}
    />
  )
  return (
    <div
      ref={root}
      className={`${tokens['root']} ${styles['mini']}`}
      data-theme={settings.general.theme}
      data-testid="mini-player"
      role="region"
      aria-label={strings.drops.miniPlayer}
    >
      {compact ? (
        lanes.map((lane, i) => (
          <Strip
            key={lane.platform}
            lane={lane}
            windowButtons={
              i === 0 && (
                <span className={styles['reveal']}>
                  <IconButton
                    label={t.larger}
                    icon="maximize"
                    iconSize={13}
                    onClick={() => change.mutate({ compact: false })}
                  />
                  <IconButton
                    label={t.close}
                    icon="x"
                    iconSize={13}
                    onClick={() => close.mutate()}
                  />
                </span>
              )
            }
          />
        ))
      ) : (
        <>
          <div className={styles['bar']} title={t.drag}>
            <span className={styles['appMark']} aria-hidden="true">
              <Icon name="brand" size={10} stroke={3} />
            </span>
            <span className={styles['grow']} />
            <IconButton
              label={t.keepOnTop}
              icon="pin"
              iconSize={13}
              className={styles['barButton']}
              aria-pressed={player.onTop}
              onClick={() => change.mutate({ onTop: !player.onTop })}
            />
            <IconButton
              label={t.smaller}
              icon="minimize"
              iconSize={13}
              className={styles['barButton']}
              disabled={signedOut}
              onClick={() => {
                // The smallest size has no channel list to come back to.
                returnTo.current = undefined
                back()
                change.mutate({ compact: true })
              }}
            />
            <IconButton
              label={t.openFull}
              icon="maximize"
              iconSize={13}
              className={`${styles['barButton']} ${styles['openFull']}`}
              onClick={() => openFull.mutate()}
            />
            {closeButton}
          </div>
          {signedOut ? (
            <div className={styles['next']}>
              <span className={styles['muted']}>{t.signedOut}</span>
            </div>
          ) : (
            <>
              <div className={`${styles['lanes']} ${choosing ? styles['choosing'] : ''}`}>
                <div inert={choosing !== undefined}>
                  {lanes.map((lane) => (
                    <Lane
                      key={lane.platform}
                      lane={lane}
                      onChannels={() => {
                        returnTo.current = lane.platform
                        setChannelsFor(lane.platform)
                      }}
                    />
                  ))}
                </div>
                {choosing && <ChannelList lane={choosing} onBack={back} />}
              </div>
              <NextUp
                settings={settings}
                sides={sidesOf(sources, paused)}
                open={nextOpen}
                onOpen={setNextOpen}
              />
            </>
          )}
        </>
      )}
    </div>
  )
}
