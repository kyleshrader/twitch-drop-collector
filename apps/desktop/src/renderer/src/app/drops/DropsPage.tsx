// The Drops page (the design's App-Drops): Current, Up next, Upcoming, Not linked and Completed.
import type { SettingsView } from '@tdc/ipc-contract'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useReportCurrentAway } from '../current-away'
import { queueOf, useLists, useNow, useStoredFlag } from '../data'
import type { PlatformChoice } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import { CurrentSection, IdleLane } from './Current'
import styles from './Drops.module.css'
import {
  completedOf,
  excludedOf,
  laneOf,
  notLinkedOf,
  rowsOf,
  sidesOf,
  spanOf,
  ticksOf,
  upcomingOf,
  type Range
} from './model'
import { Completed, NotLinked, Upcoming } from './Sections'
import { whenShort } from './text'
import { UpNext } from './UpNext'

const COMPACT = '(max-width: 1099.98px)'

/** The page's width (without the scrollbar), and whether the window is under 1100. */
function useSize(): [(el: HTMLElement | null) => void, number, boolean] {
  const [width, setWidth] = useState(1430)
  const [compact, setCompact] = useState(() => window.matchMedia(COMPACT).matches)
  const [el, setEl] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    if (!el) return
    const read = (): void => {
      setWidth(el.clientWidth)
      setCompact(window.matchMedia(COMPACT).matches)
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])
  return [setEl, width, compact]
}

/** How long the item a notification opened stays highlighted. */
const FLASH_MS = 1600

/** Scrolls to the campaign or drop a notification named, focuses it, then forgets it. */
function useScrollToTarget(target: string | undefined, ready: boolean): void {
  useEffect(() => {
    if (!target || !ready) return
    let tries = 0
    let frame = 0
    const clear = (): void => {
      window.history.replaceState(null, '', routeHref({ page: 'drops' }))
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    const find = (): void => {
      const el = document.querySelector<HTMLElement>(`[data-target="${CSS.escape(target)}"]`)
      if (!el) {
        if (++tries < 30) frame = requestAnimationFrame(find)
        else clear()
        return
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.tabIndex = -1
      el.focus({ preventScroll: true })
      window.setTimeout(() => el.removeAttribute('tabindex'), FLASH_MS)
      clear()
    }
    frame = requestAnimationFrame(find)
    return () => cancelAnimationFrame(frame)
  }, [target, ready])
}

export function DropsPage(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
  target?: string | undefined
}): ReactNode {
  const { sources, settings, target } = props
  const now = useNow()
  const { lists } = useLists()
  const [ref, width, compact] = useSize()
  const [range, setRange] = useState<Range>(0)
  const [filter, setFilter] = useState<PlatformChoice>('both')
  const [linksFolded, setLinksFolded] = useStoredFlag('tdc.next.collapsed.notLinked')
  const links = useRef<HTMLElement | null>(null)
  const linksAnchor = useCallback((el: HTMLElement | null) => {
    links.current = el
  }, [])

  const [twitch, kick] = sources
  const twitchQueue = queueOf(settings, 'twitch').paused
  const kickQueue = queueOf(settings, 'kick').paused
  const sides = useMemo(
    () => sidesOf([twitch, kick], { twitch: twitchQueue, kick: kickQueue }),
    [twitch, kick, twitchQueue, kickQueue]
  )
  const shown = useMemo(
    () => sides.filter((s) => filter === 'both' || sides.length < 2 || s.platform === filter),
    [sides, filter]
  )
  const lanes = useMemo(() => sides.map(laneOf), [sides])
  const rows = useMemo(() => rowsOf(shown), [shown])
  const excluded = useMemo(() => excludedOf(shown), [shown])
  const upcoming = useMemo(() => upcomingOf(shown, lists), [shown, lists])
  const unlinked = useMemo(() => notLinkedOf(shown, lists), [shown, lists])
  const completed = useMemo(() => completedOf(shown), [shown])
  useScrollToTarget(target, sides.length > 0)

  const busy = lanes.filter((l) => l.campaign)
  const track = Math.max(1, width - (compact ? 372 : 478) - 78)
  const span = spanOf(range, track)
  const ticks = ticksOf(range, now, span, track)

  // Current has scrolled away: the shell slides the bottom bar in.
  const [away, setAway] = useState(false)
  const root = useRef<HTMLElement | null>(null)
  const lanesShown = busy.length
  useEffect(() => {
    const scroller = root.current?.closest('main')
    if (!scroller) return
    const read = (): void =>
      setAway(lanesShown > 0 && scroller.scrollTop > lanesShown * (compact ? 112 : 134) - 40)
    read()
    scroller.addEventListener('scroll', read, { passive: true })
    return () => scroller.removeEventListener('scroll', read)
  }, [lanesShown, compact, sides.length])
  useReportCurrentAway(away)
  const setRoot = useCallback(
    (el: HTMLDivElement | null) => {
      root.current = el
      ref(el)
    },
    [ref]
  )

  const toLinks = useCallback(() => {
    setLinksFolded(false)
    requestAnimationFrame(() => links.current?.scrollIntoView({ block: 'start' }))
  }, [setLinksFolded])

  const idle = sources.map((s): ReactNode => {
    const { platform } = s
    // Signed out with something to say: the session ran out.
    if (s.auth?.status === 'signedOut' && s.auth.message) {
      return <IdleLane key={platform} platform={platform} message={s.auth.message} />
    }
    const lane = lanes.find((l) => l.platform === platform)
    if (!lane || lane.campaign) return null
    const { status, message } = lane.miner
    const next = upcoming.find((u) => u.platform === platform)
    const quiet = status === 'idle' || status === 'watching'
    return (
      <IdleLane
        key={platform}
        platform={platform}
        message={quiet ? undefined : message || (status === 'loading' ? strings.now.loading : '')}
        next={next && `${next.campaign.game}, ${whenShort(next.campaign.startsAt, now)}`}
        unlinked={quiet ? unlinked.filter((u) => u.platform === platform).length : 0}
        onLinks={toLinks}
        paused={lane.paused}
      />
    )
  })

  // With nothing to collect anywhere there is no queue to show.
  const queued = busy.length > 0 || rows.length > 0 || rowsOf(sides).length > 0

  return (
    <div ref={setRoot} className={styles['page']} data-testid="drops-page">
      <CurrentSection
        lanes={busy}
        idle={idle}
        settings={settings}
        range={range}
        onRange={setRange}
        now={now}
        track={track}
        span={span}
        ticks={ticks}
        compact={compact}
      />
      <div className={styles['sections']}>
        {queued && (
          <UpNext
            settings={settings}
            sides={shown}
            rows={rows}
            excluded={excluded}
            now={now}
            width={width}
            compact={compact}
            two={sides.length > 1}
            filter={filter}
            onFilter={setFilter}
            unlinked={unlinked.length}
            onLinks={toLinks}
          />
        )}
        {upcoming.length > 0 && <Upcoming items={upcoming} sides={shown} now={now} />}
        {unlinked.length > 0 && (
          <NotLinked
            items={unlinked}
            sides={shown}
            now={now}
            folded={linksFolded}
            onFold={setLinksFolded}
            anchor={linksAnchor}
          />
        )}
        <Completed items={completed} now={now} />
      </div>
    </div>
  )
}
