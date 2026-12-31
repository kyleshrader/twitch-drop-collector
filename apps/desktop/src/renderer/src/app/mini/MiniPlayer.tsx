// The mini player (the design's Mini-Player): a small window of its own, 400 wide, as tall as
// what it shows.
import '@fontsource-variable/inter'
import { useMutation } from '@tanstack/react-query'
import type { MiniPlayerView, ShowInput } from '@tdc/ipc-contract'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useMiniPlayer, useSettings } from '../../live'
import { barStrings } from '../bar-strings'
import { queueOf, useNow } from '../data'
import { sidesOf } from '../drops/model'
import type { Platform } from '../platform'
import { useSources } from '../sources'
import tokens from '../tokens.module.css'
import { IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { ChannelList, Lane, Strip } from './Lanes'
import styles from './Mini.module.css'
import { halvesOf } from './model'
import { NextUp } from './NextUp'

const t = barStrings.mini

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
  const now = useNow()
  const change = useMutation({
    mutationFn: (patch: Partial<Pick<MiniPlayerView, 'compact' | 'onTop' | 'upNextOpen'>>) =>
      invoke('miniPlayer:change', patch)
  })
  const close = useMutation({ mutationFn: () => invoke('miniPlayer:close') })
  const openMain = useMutation({
    mutationFn: (show: ShowInput) => invoke('miniPlayer:openFullWindow', show)
  })
  const root = useReportHeight()
  // Shown at once; main remembers it for the next start.
  const [nextOpen, setNextOpen] = useState<boolean>()
  // The platform whose channel list is open, and the button to go back to.
  const [channelsFor, setChannelsFor] = useState<Platform>()
  const returnTo = useRef<Platform>(undefined)
  const back = useCallback(() => setChannelsFor(undefined), [])
  useEffect(() => {
    if (channelsFor || !returnTo.current) return
    document.querySelector<HTMLElement>(`[data-channel="${returnTo.current}"]`)?.focus()
    returnTo.current = undefined
  }, [channelsFor])

  // Resized by keyboard, the pressed button is gone: the focus moves to its opposite.
  const resizedByKey = useRef(false)
  const size = player?.compact
  useEffect(() => {
    if (size === undefined || !resizedByKey.current) return
    resizedByKey.current = false
    const label = size ? t.larger : t.smaller
    document.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus()
  }, [size])

  const paused = settings && {
    twitch: queueOf(settings, 'twitch').paused,
    kick: queueOf(settings, 'kick').paused
  }
  const halves = settings && paused && halvesOf(sources, paused, settings.lists, now)
  // Nothing until there is something true to show: main shows the window on the first height.
  if (!settings || !paused || !halves || !player) return null

  const signedOut = halves.length === 0
  // Signed out, the smallest size has nowhere to open the full window from.
  const compact = player.compact && !signedOut
  const choosing = halves.find((h) => h.platform === channelsFor && h.kind === 'lane')
  const open = (show: ShowInput): void => openMain.mutate(show)
  return (
    <div
      ref={root}
      className={`${tokens['root']} ${styles['mini']}`}
      data-theme={settings.general.theme}
      data-testid="mini-player"
      role="region"
      aria-label={t.label}
    >
      {compact ? (
        halves.map((half, i) => (
          <Strip
            key={half.platform}
            half={half}
            open={open}
            windowButtons={
              i === 0 && (
                <span className={styles['reveal']}>
                  <IconButton
                    label={t.larger}
                    icon="maximize"
                    iconSize={13}
                    onClick={(event) => {
                      resizedByKey.current = event.detail === 0
                      change.mutate({ compact: false })
                    }}
                  />
                  <IconButton
                    label={t.hide}
                    title={t.hideTip}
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
              onClick={(event) => {
                resizedByKey.current = event.detail === 0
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
              onClick={() => open({ page: 'drops' })}
            />
            <IconButton
              label={t.hide}
              title={t.hideTip}
              icon="x"
              iconSize={13}
              className={styles['barButton']}
              onClick={() => close.mutate()}
            />
          </div>
          {signedOut ? (
            <div className={styles['next']}>
              <span className={styles['muted']}>{t.signedOut}</span>
            </div>
          ) : (
            <>
              <div className={`${styles['lanes']} ${choosing ? styles['choosing'] : ''}`}>
                <div inert={choosing !== undefined}>
                  {halves.map((half) => (
                    <Lane
                      key={half.platform}
                      half={half}
                      open={open}
                      onChannels={() => {
                        returnTo.current = half.platform
                        setChannelsFor(half.platform)
                      }}
                    />
                  ))}
                </div>
                {choosing?.kind === 'lane' && <ChannelList half={choosing} onBack={back} />}
              </div>
              <NextUp
                settings={settings}
                // A platform still loading or with nothing has no rows.
                sides={sidesOf(sources, paused).filter((s) =>
                  halves.some(
                    (h) =>
                      h.platform === s.platform &&
                      h.kind !== 'wait' &&
                      !(h.kind === 'idle' && h.why === 'empty')
                  )
                )}
                open={nextOpen ?? player.upNextOpen ?? false}
                onOpen={(value) => {
                  setNextOpen(value)
                  change.mutate({ upNextOpen: value })
                }}
              />
            </>
          )}
        </>
      )}
    </div>
  )
}
