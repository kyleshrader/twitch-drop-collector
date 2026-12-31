// The Drops page (the design's App-Drops): Current, Link to claim, Up next, Link accounts, Upcoming
// and Completed.
import type { SettingsView } from '@tdc/ipc-contract'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useReportCurrentAway } from '../current-away'
import { queueOf, useLists, useNow } from '../data'
import type { Platform, PlatformChoice } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { CurrentSection } from './Current'
import styles from './Drops.module.css'
import { completedOf, rowsOf, sidesOf, ticksOf, upcomingOf, type Range } from './model'
import { axisHours, laneHeight, laneState } from './LaneModel'
import { LinkAccounts, LinkToClaim } from './Links'
import { Completed, Upcoming } from './Sections'
import { whenShort } from './text'
import { revealRow } from './jumps'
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
/** How long it's waited for: what it names may still be loading. */
const WAIT_MS = 10_000

/** Scrolls to the campaign or drop a notification named, focuses it, then forgets it. */
function useScrollToTarget(target: string | undefined, ready: boolean): void {
  useEffect(() => {
    if (!target || !ready) return
    let tries = 0
    let frame = 0
    const until = performance.now() + WAIT_MS
    const clear = (): void => {
      window.history.replaceState(null, '', routeHref({ page: 'drops' }))
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
    const find = (): void => {
      const el = document.querySelector<HTMLElement>(`[data-target="${CSS.escape(target)}"]`)
      if (!el) {
        // It may be a row Up next isn't showing: folded away, or past the first 40.
        if (++tries === 3) revealRow(target)
        if (performance.now() < until) frame = requestAnimationFrame(find)
        else clear()
        return
      }
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      el.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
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
  const states = useMemo(
    () => [twitch && laneState(twitch, twitchQueue), kick && laneState(kick, kickQueue)],
    [twitch, kick, twitchQueue, kickQueue]
  )
  const checking = states.flatMap((s) =>
    s?.kind === 'wait' && !sides.some((side) => side.platform === s.platform) ? [s.platform] : []
  )
  const rows = useMemo(() => rowsOf(shown), [shown])
  const upcoming = useMemo(() => upcomingOf(shown, lists), [shown, lists])
  const completed = useMemo(() => completedOf(shown), [shown])
  const next = useMemo(() => {
    const words: Partial<Record<Platform, string>> = {}
    for (const u of upcomingOf(sides, lists)) {
      words[u.platform] ??= `${u.campaign.game}, ${whenShort(u.campaign.startsAt, now)}`
    }
    return words
  }, [sides, lists, now])
  useScrollToTarget(target, sides.length > 0)

  const track = Math.max(1, Math.min(width, 1920) - (compact ? 372 : 478) - 78)
  const span = axisHours(track, Math.min(width, 1920)) * 60
  const ticks = useMemo(
    () => (range === 0 ? ticksOf(0, now, span, track) : []),
    [range, now, span, track]
  )

  // Current has scrolled away: the shell slides the bottom bar in.
  const [away, setAway] = useState(false)
  const root = useRef<HTMLElement | null>(null)
  const lanes = states.some((s) => s?.kind === 'lane')
  const height = states.reduce((sum, s) => sum + laneHeight(s, compact), 0)
  useEffect(() => {
    const scroller = root.current?.closest('main')
    if (!scroller) return
    const read = (): void => setAway(lanes && scroller.scrollTop > height - 40)
    read()
    scroller.addEventListener('scroll', read, { passive: true })
    return () => scroller.removeEventListener('scroll', read)
  }, [lanes, height])
  useReportCurrentAway(away)
  const setRoot = useCallback(
    (el: HTMLDivElement | null) => {
      root.current = el
      ref(el)
    },
    [ref]
  )

  const jump = useCallback(
    (campaignId: string, platform: Platform) => {
      setFilter((was) => (was === 'both' || was === platform ? was : 'both'))
      // After the filter is applied, so the row is there to be found.
      requestAnimationFrame(() => revealRow(campaignId))
    },
    [setFilter]
  )

  // With nothing to collect anywhere there is no queue to show.
  const queued =
    states.some((s) => s && s.kind !== 'idle') || rows.length > 0 || rowsOf(sides).length > 0
  const links = { sources, settings, now, filter }

  return (
    <div ref={setRoot} className={styles['page']} data-testid="drops-page">
      <CurrentSection
        states={states}
        sources={sources}
        settings={settings}
        lists={lists}
        next={next}
        range={range}
        onRange={setRange}
        now={now}
        width={width}
        compact={compact}
        track={track}
        span={span}
        ticks={ticks}
        onJump={jump}
      />
      <div className={styles['sections']}>
        <LinkToClaim {...links} />
        {queued && (
          <UpNext
            settings={settings}
            sides={shown}
            checking={checking}
            rows={rows}
            now={now}
            width={width}
            compact={compact}
            two={sides.length > 1}
            filter={filter}
            onFilter={setFilter}
          />
        )}
        <LinkAccounts {...links} />
        {upcoming.length > 0 && <Upcoming items={upcoming} sides={shown} now={now} />}
        <Completed items={completed} now={now} />
      </div>
    </div>
  )
}
