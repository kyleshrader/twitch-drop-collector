// Up next: what's being collected, then both platforms' queues as one list of games (shelves.ts),
// each with its items; the timeline (Timeline.tsx) can go on top. Main builds the queues; every
// change here sends a sort, an order or a focus through settings:update
// (docs/new-ui/queue-rules.md).
import type { SettingsView } from '@tdc/ipc-contract'
import { useEffect, useId, useState, type DragEvent, type ReactNode } from 'react'
import {
  customOrderPatch,
  miningPatch,
  useLists,
  useNow,
  useSettingsPatch,
  useStoredFlag
} from '../data'
import games from '../Games.module.css'
import { icons } from '../icons'
import { openSearch } from '../keyboard'
import { EXCLUDED, isCollectedOn, placeOf } from '../lists'
import { PlatformPicker, SectionTitle, Segmented } from '../parts'
import { PLATFORM_INFO, type Platform, type PlatformChoice } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import { CollectingNow } from './CollectingNow'
import { Completed } from './Completed'
import styles from './Drops.module.css'
import { GameRow } from './GameRow'
import { dropOn, type DropTarget } from '../../app/drops/queue-ops'
import { dropsWithin, lanesOf, RANGE_MINUTES, RANGES, type Range } from './schedule'
import { shelvesOf, type ShelfGame, type Source } from './shelves'
import { SortMenu } from './SortMenu'
import { Timeline } from './Timeline'

const t = strings.upNext
const Icon = icons
const { bar } = games
const { page, shelf, note, rows, dragging: draggingClass, before, after } = styles
const { btn, btnSmall, iconButton, empty, flash, muted } = ui

/** Before or after the row under the pointer, by which half it's on. */
function targetAt(event: DragEvent, key: string): DropTarget {
  const box = event.currentTarget.getBoundingClientRect()
  return { key, where: event.clientY < box.top + box.height / 2 ? 'before' : 'after' }
}

/** How long the item a notification opened stays highlighted. */
const FLASH_MS = 1600

/** Back to plain #/drops without a history entry, telling the router (replaceState doesn't). */
function clearTarget(): void {
  window.history.replaceState(null, '', routeHref({ page: 'drops' }))
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

/**
 * Scrolls to the campaign or drop a notification named (a [data-target] element), focuses it and
 * highlights it briefly; then the address goes back to plain #/drops, so the same notification
 * works again.
 */
function useScrollToTarget(target: string | undefined, ready: boolean): void {
  useEffect(() => {
    if (!target || !ready) return
    let tries = 0
    let frame = 0
    let timer = 0
    const find = (): void => {
      const el = document.querySelector<HTMLElement>(`[data-target="${CSS.escape(target)}"]`)
      if (!el) {
        if (++tries < 30) frame = requestAnimationFrame(find)
        else clearTarget()
        return
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      if (!el.hasAttribute('tabindex')) el.tabIndex = -1
      el.focus({ preventScroll: true })
      el.classList.add(flash ?? '')
      timer = window.setTimeout(() => el.classList.remove(flash ?? ''), FLASH_MS)
      clearTarget()
    }
    frame = requestAnimationFrame(find)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [target, ready])
}

export function UpNextPage(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
  /** A campaign or drop to show (from a notification or the timeline). */
  target?: string | undefined
}): ReactNode {
  const { sources, settings, target } = props
  const now = useNow()
  const { lists } = useLists()
  const { save } = useSettingsPatch()
  const [filter, setFilter] = useState<PlatformChoice>('both')
  const [dragged, setDragged] = useState<string>()
  const [over, setOver] = useState<DropTarget>()
  const [timelineOn, setTimelineOn] = useStoredFlag('tdc.next.upNext.timeline')
  const [range, setRange] = useState<Range>('8h')
  const [linkFolded, setLinkFolded] = useStoredFlag('tdc.next.collapsed.notLinked')
  const linkId = useId()

  const loaded = sources.flatMap((s): Source[] =>
    s.miner ? [{ platform: s.platform, miner: s.miner, signedIn: s.signedIn }] : []
  )
  const shown = loaded.filter((s) => filter === 'both' || s.platform === filter)
  const signedIn = (platform: Platform): boolean =>
    sources.some((s) => s.platform === platform && s.signedIn)
  const shelves = shelvesOf(
    shown,
    (game, platform) => placeOf(lists, game) === EXCLUDED || !isCollectedOn(lists, game, platform)
  )
  const lanes = lanesOf(shown, now)
  useScrollToTarget(target, loaded.length > 0)

  // The order can be changed when the list is one platform's queue.
  const queues = shown.filter((s) => s.signedIn)
  const only = queues.length === 1 ? queues[0] : undefined
  const pieces = shelves.next.map((g) => ({
    key: g.key,
    ids: g.campaigns.filter((c) => c.entry).map((c) => c.campaign.id)
  }))
  const endDrag = (): void => {
    setDragged(undefined)
    setOver(undefined)
  }
  const drop = (at: DropTarget): void => {
    const moving = pieces.find((p) => p.key === dragged)
    const order = only?.miner.queue?.order
    if (only && moving && order && at.key !== dragged) {
      save(customOrderPatch(settings, only.platform, dropOn(order, pieces, moving.ids, at)))
    }
    endDrag()
  }
  const dragFor = ({ key, name }: ShelfGame) => {
    if (!only?.miner.queue) return undefined
    const where = over?.key === key ? over.where : undefined
    return {
      draggable: true,
      className: [
        dragged === key ? draggingClass : '',
        where === 'before' ? before : where === 'after' ? after : ''
      ].join(' '),
      onDragStart: (event: DragEvent) => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', name)
        setDragged(key)
      },
      onDragEnd: endDrag,
      onDragOver: (event: DragEvent) => {
        if (!dragged) return
        event.preventDefault()
        const at = targetAt(event, key)
        if (where !== at.where) setOver(at)
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault()
        drop(targetAt(event, key))
      }
    }
  }

  const list = (label: string, items: readonly ShelfGame[], queue = false): ReactNode => (
    <ol className={rows} aria-label={label} data-keys="cards">
      {items.map((game, i) => (
        <GameRow
          key={game.id}
          game={game}
          number={queue ? i + 1 : undefined}
          drag={queue ? dragFor(game) : undefined}
          sources={loaded}
          settings={settings}
          signedIn={signedIn}
          now={now}
        />
      ))}
    </ol>
  )
  const notMining = queues.filter(
    (s) =>
      shelves.notSet.some((g) => g.campaigns.some((c) => c.platform === s.platform)) &&
      settings[s.platform === 'kick' ? 'kickMining' : 'mining'].priorityMode === 'priorityOnly'
  )

  const header = (
    <div className={bar}>
      <h1>{t.label}</h1>
      {queues.length > 0 && (
        <SortMenu settings={settings} platforms={queues.map((s) => s.platform)} />
      )}
      {lanes.length > 0 && (
        <Segmented
          label={t.view}
          options={(['list', 'timeline'] as const).map((value) => ({
            value,
            label: t.views[value]
          }))}
          value={timelineOn ? 'timeline' : 'list'}
          onChange={(value) => setTimelineOn(value === 'timeline')}
        />
      )}
      <PlatformPicker value={filter} onChange={setFilter} />
      <button
        type="button"
        className={iconButton}
        aria-label={strings.library.search}
        data-tip={`${strings.library.search} (Ctrl+F)`}
        onClick={openSearch}
      >
        <Icon.search />
      </button>
    </div>
  )

  return (
    <div className={page}>
      <section className={shelf} aria-label={t.label}>
        {header}
        <CollectingNow sources={shown} now={now} />
        {timelineOn && lanes.length > 0 && (
          <>
            <div className={bar}>
              <span className={muted}>
                {t.timeline.summary(dropsWithin(lanes, RANGE_MINUTES[range]), range)}
              </span>
              <Segmented
                label={t.timeline.range}
                options={RANGES.map((value) => ({ value, label: t.timeline.ranges[value] }))}
                value={range}
                onChange={setRange}
              />
            </div>
            <Timeline lanes={lanes} range={range} now={now} />
          </>
        )}
        {shelves.next.length === 0 ? (
          <p className={empty}>{t.empty}</p>
        ) : (
          list(t.label, shelves.next, true)
        )}
      </section>
      {shelves.notSet.length > 0 && (
        <section className={shelf} aria-label={strings.list.notSet}>
          <div className={bar}>
            <h2>{strings.list.notSet}</h2>
            <button
              type="button"
              className={`${btn} ${btnSmall}`}
              onClick={() =>
                save(
                  Object.assign(
                    {},
                    ...notMining.map((s) =>
                      miningPatch(s.platform, { priorityMode: 'endingSoonest' })
                    )
                  )
                )
              }
            >
              {t.mineNotSet}
            </button>
          </div>
          {list(strings.list.notSet, shelves.notSet)}
        </section>
      )}
      {shelves.notLinked.length > 0 && (
        <section className={shelf} aria-label={t.notLinked}>
          <div>
            <SectionTitle
              label={t.notLinked}
              collapsed={linkFolded}
              controls={linkId}
              onToggle={() => setLinkFolded(!linkFolded)}
            />
            <p className={note}>{t.notLinkedNote}</p>
          </div>
          <div id={linkId} hidden={linkFolded}>
            {list(t.notLinked, shelves.notLinked)}
          </div>
        </section>
      )}
      {shelves.waiting.length > 0 && (
        <section className={shelf} aria-label={t.waiting}>
          <h2>{t.waiting}</h2>
          {list(t.waiting, shelves.waiting)}
        </section>
      )}
      {shelves.browse.map(({ platform, games: items }) => {
        const label = t.onPlatform(PLATFORM_INFO[platform].name)
        return (
          <section key={platform} className={shelf} aria-label={label}>
            <h2>{label}</h2>
            {list(label, items)}
          </section>
        )
      })}
      <Completed sources={queues} now={now} />
    </div>
  )
}
