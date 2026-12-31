// Up next: both platforms' queues as one list in the order campaigns start, with the rail, the day
// headings, the filters, the sort, dragging, and what's left out.
import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { queueOf, queuePatch, useLists, useSettingsPatch, useStoredFlag } from '../data'
import { clockTime } from '../format'
import { useNeverLink } from '../linking'
import { EXCLUDED, NOT_SET, placeOf, setCollectedOn } from '../lists'
import { PLATFORMS, PLATFORM_INFO, type Platform, type PlatformChoice } from '../platform'
import { navigate } from '../router'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { DropPicture } from '../ui/DropPicture'
import { GroupPill } from '../ui/GroupPill'
import { Icon } from '../ui/Icon'
import { Placeholder } from '../ui/Placeholder'
import { PlatformMark } from '../ui/PlatformMark'
import { SectionHeading } from '../ui/SectionHeading'
import { Segmented } from '../ui/Segmented'
import { Spinner } from '../ui/Spinner'
import { boxArtOf } from './art'
import { pointOut, SHOW_ROW, showLinkAccounts } from './jumps'
import styles from './Lists.module.css'
import { listStrings as t } from './lists-strings'
import {
  groupByGame,
  layoutOf,
  leftOutOf,
  linkGroupsOf,
  slotStart,
  stoppedOf,
  toLinkCount,
  type Left,
  type Row,
  type Side
} from './model'
import { includePatch, useQueueActions } from './queue-actions'
import { UpNextRow, type RowActions } from './Row'
import { SortMenu } from './SortMenu'

const words = strings.drops

/** How many rows show before "Show more". */
const MAX_ROWS = 40
/** How long "Moved above …" stays. */
const JUST_MS = 10_000
/** How far the pointer goes before a press becomes a drag. */
const DRAG_FROM = 4
/** Where the rail's marks sit: one platform in the middle, two side by side. */
const nodeAt = (platform: Platform, count: number): number =>
  count === 1 ? 94 : platform === 'twitch' ? 85 : 103

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

/** How many drop pictures fit in a row this wide, of `n`. */
function fitting(width: number, n: number, moved: boolean, unlinked: boolean): number {
  const wrap = Math.min(width, 1920)
  const space = wrap - (wrap >= 1700 ? 1147 : 923) - 58 - (moved ? 104 : 0) - (unlinked ? 96 : 0)
  const all = Math.floor((space + 4) / 36)
  return all >= n ? n : Math.max(1, Math.floor((space - 34) / 36))
}

interface Drag {
  row: Row
  /** The pointer, and where on the card it took hold. */
  x: number
  y: number
  dx: number
  dy: number
  /** Among its platform's other rows. */
  at: number
  from: number
}

export function UpNext(props: {
  settings: SettingsView
  /** The platforms the filter shows. */
  sides: readonly Side[]
  /** Platforms whose saved session is still being checked: not sides yet, but loading. */
  checking: readonly Platform[]
  rows: readonly Row[]
  now: number
  width: number
  compact: boolean
  /** Both platforms are signed in, so there's something to filter. */
  two: boolean
  filter: PlatformChoice
  onFilter: (filter: PlatformChoice) => void
}): ReactNode {
  const { settings, sides, now, compact, width } = props
  const { save } = useSettingsPatch()
  const { lists, setLists } = useLists()
  const { askAgain } = useNeverLink()
  const [folded, setFolded] = useStoredFlag('tdc.next.collapsed.upNext')
  const [openRow, setOpenRow] = useState<string>()
  const [showExcluded, setShowExcluded] = useState(false)
  const [all, setAll] = useState(false)
  const [drag, setDrag] = useState<Drag>()
  const [just, setJust] = useState<{ key: string; game: string }>()

  const platforms = sides.map((s) => s.platform)
  const layout = layoutOf(settings, platforms)
  const rows = layout === 'games' ? groupByGame(props.rows) : props.rows
  const miners = useMemo(() => new Map(sides.map((s) => [s.platform, s.miner])), [sides])
  const queue = useQueueActions(settings, miners, props.rows)
  const stops = new Map(sides.map((s) => [s.platform, stoppedOf(s)]))
  const loading = [...props.checking, ...platforms.filter((p) => stops.get(p) === 'loading')]
  const waiting = sides.length + props.checking.length
  const allLoading = waiting > 0 && loading.length === waiting
  const ready = platforms.filter((p) => !loading.includes(p))
  const toLink = toLinkCount(linkGroupsOf(sides, lists, now))
  const excluded = leftOutOf(sides, lists)
  const games = new Set(rows.map((r) => gameKey(r.campaign.game))).size
  const visible = all ? rows : rows.slice(0, MAX_ROWS)

  useEffect(() => {
    if (!just) return
    const timer = window.setTimeout(() => setJust(undefined), JUST_MS)
    return () => window.clearTimeout(timer)
  }, [just])

  // The row that moved by Alt+arrow keeps the focus where it was.
  const refocus = useRef<{ key: string; index: number }>(undefined)
  useLayoutEffect(() => {
    const at = refocus.current
    if (!at) return
    // Moving its element in the page can drop the focus.
    if (!document.activeElement || document.activeElement === document.body) {
      const card = document.querySelector(`[data-key="${CSS.escape(at.key)}"]`)
      card?.querySelectorAll('button')[at.index]?.focus()
    }
  }, [props.rows])

  useEffect(() => {
    let frame = 0
    const show = (event: Event): void => {
      const id = (event as CustomEvent<string>).detail
      setAll(true)
      setFolded(false)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)
        el?.scrollIntoView({ block: 'center' })
        el?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
        if (el) pointOut(el)
      })
    }
    window.addEventListener(SHOW_ROW, show)
    return () => {
      window.removeEventListener(SHOW_ROW, show)
      cancelAnimationFrame(frame)
    }
  }, [setFolded])

  // The rows are memoized, so they get one object of actions that reads the latest of everything.
  const latest = useRef({ queue, rows: props.rows })
  useLayoutEffect(() => {
    latest.current = { queue, rows: props.rows }
  })
  const stopDrag = useRef<() => void>(undefined)
  useEffect(() => () => stopDrag.current?.(), [])

  const actions = useMemo((): RowActions => {
    const grab = (row: Row, event: ReactPointerEvent<HTMLElement>): void => {
      const target = event.target as HTMLElement
      if (event.button !== 0 || target.closest('button, a, [role="dialog"]')) return
      const box = event.currentTarget.getBoundingClientRect()
      const from = { x: event.clientX, y: event.clientY }
      const others = latest.current.rows.filter(
        (r) => r.platform === row.platform && r.key !== row.key
      )
      const home = latest.current.rows
        .filter((r) => r.platform === row.platform)
        .findIndex((r) => r.key === row.key)
      let current: Drag | undefined
      const scroller = event.currentTarget.closest('main')
      const move = (e: globalThis.PointerEvent): void => {
        if (!current && Math.hypot(e.clientX - from.x, e.clientY - from.y) < DRAG_FROM) return
        e.preventDefault()
        if (scroller) {
          const view = scroller.getBoundingClientRect()
          if (e.clientY < view.top + 48) scroller.scrollBy(0, -14)
          else if (e.clientY > view.bottom - 48) scroller.scrollBy(0, 14)
        }
        // It lands before the first of its platform's rows whose middle is below the pointer.
        let at = 0
        for (const other of others) {
          const el = document.querySelector(`[data-key="${CSS.escape(other.key)}"]`)
          const rect = el?.getBoundingClientRect()
          if (rect && e.clientY > rect.top + rect.height / 2) at += 1
        }
        current = {
          row,
          x: e.clientX,
          y: e.clientY,
          dx: from.x - box.left,
          dy: from.y - box.top,
          at,
          from: home
        }
        setDrag(current)
      }
      const end = (): void => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', drop)
        window.removeEventListener('pointercancel', end)
        window.removeEventListener('keydown', key, true)
        document.body.style.removeProperty('user-select')
        document.body.style.removeProperty('cursor')
        current = undefined
        setDrag(undefined)
      }
      const drop = (): void => {
        const done = current
        end()
        if (done && done.at !== done.from) latest.current.queue.place(done.row, done.at)
      }
      const key = (e: KeyboardEvent): void => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        end()
      }
      stopDrag.current?.()
      stopDrag.current = end
      document.body.style.userSelect = 'none'
      document.body.style.cursor = 'grabbing'
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', drop)
      window.addEventListener('pointercancel', end)
      window.addEventListener('keydown', key, true)
    }
    const changed = (): void => setJust(undefined)
    return {
      grab,
      toggle: (key) => setOpenRow((was) => (was === key ? undefined : key)),
      collect: (row) => {
        changed()
        latest.current.queue.collect(row)
      },
      step: (row, direction) => {
        changed()
        const card = document.querySelector(`[data-key="${CSS.escape(row.key)}"]`)
        const index = [...(card?.querySelectorAll('button') ?? [])].indexOf(
          document.activeElement as HTMLButtonElement
        )
        refocus.current = index < 0 ? undefined : { key: row.key, index }
        latest.current.queue.step(row, direction)
      },
      moveAbove: (row, above) => {
        latest.current.queue.moveAbove(row, above.campaignId)
        setJust({ key: row.key, game: above.game })
      },
      putBack: (row) => {
        changed()
        latest.current.queue.putBack(row)
      },
      skip: (row) => {
        changed()
        latest.current.queue.skip(row)
      }
    }
  }, [])

  const covers = (platform: Platform, campaign: Row['campaign']): string | undefined =>
    boxArtOf(miners.get(platform)!, campaign)

  const draggedRows = drag ? rows.filter((r) => r.key !== drag.row.key) : undefined
  const slot = drag && (
    <Slot
      key="slot"
      row={drag.row}
      at={
        now +
        slotStart(
          props.rows.filter((r) => r.platform === drag.row.platform && r.key !== drag.row.key),
          Math.min(
            ...props.rows.filter((r) => r.platform === drag.row.platform).map((r) => r.start)
          ),
          drag.at
        ) *
          60_000
      }
      now={now}
      node={nodeAt(drag.row.platform, platforms.length)}
    />
  )
  // The slot goes before the row it would land above, or at the end.
  const slotBefore =
    drag &&
    props.rows.filter((r) => r.platform === drag.row.platform && r.key !== drag.row.key)[drag.at]
      ?.key

  const today = DAY.format(now)
  let lastDay = today
  const items: ReactNode[] = []
  for (const row of draggedRows ?? visible) {
    if (slotBefore === row.key) items.push(slot)
    const stopped = stops.get(row.platform)
    const miner = miners.get(row.platform)!
    const { campaign, entry, platform } = row
    const q = queueOf(settings, platform)
    const move = q.sort === 'custom' ? undefined : q.moves.find((m) => m.id === campaign.id)
    const blind = !!stopped && stopped !== 'paused'
    // Grouped by game, days go back and forth: each row says its own.
    if (layout !== 'games' && !blind) {
      const day = DAY.format(now + row.start * 60_000)
      if (day !== lastDay) {
        items.push(
          <div key={`day:${row.key}`} className={styles['day']}>
            {day}
          </div>
        )
        lastDay = day
      }
    }
    const place = placeOf(lists, campaign.game)
    const allowed = campaign.allowedLogins ?? []
    const known = miner.channels.filter((c) => allowed.includes(c.login))
    items.push(
      <UpNextRow
        key={row.key}
        row={row}
        now={now}
        compact={compact}
        // The design measures the window, scrollbar and all; `width` says when it changed.
        pictures={fitting(
          Math.max(width, window.innerWidth),
          row.drops.length,
          !!move,
          !campaign.linked && !campaign.badgesEmotes
        )}
        open={openRow === row.key}
        dated={layout === 'games'}
        node={nodeAt(platform, platforms.length)}
        cover={covers(platform, campaign)}
        stopped={stopped}
        ranked={place !== NOT_SET && place !== EXCLUDED}
        moved={move ? (move.after ? 'down' : 'up') : undefined}
        justAbove={just?.key === row.key && move ? just.game : undefined}
        along={miner.campaigns.find((c) => c.id === entry.progressesWith[0])?.name}
        dead={
          allowed.length > 0 && known.length === allowed.length && known.every((c) => !c.online)
        }
        canUp={queue.canStep(row, -1)}
        canDown={queue.canStep(row, 1)}
        faded={!!drag && drag.row.platform !== platform}
        actions={actions}
      />
    )
  }
  if (drag && slotBefore === undefined) items.push(slot)

  const empty = !allLoading && rows.length === 0 && loading.length === 0

  return (
    <section aria-labelledby="d-next">
      <SectionHeading
        title={words.upNext}
        id="d-next"
        {...(allLoading || games === 0 ? {} : { count: games })}
        open={!folded}
        onToggle={() => setFolded(!folded)}
      >
        {toLink > 0 && (
          <Button variant="ghost" onClick={showLinkAccounts}>
            <Icon name="link" size={13} />
            {t.toLink(toLink)}
          </Button>
        )}
        <span className={styles['grow']} />
        {!allLoading && (
          <>
            {props.two && (
              <Segmented
                label={words.platform}
                options={[
                  { value: 'both', label: words.both },
                  ...PLATFORMS.map((value) => ({
                    value,
                    label: PLATFORM_INFO[value].name,
                    mark: value
                  }))
                ]}
                value={props.filter}
                onChange={props.onFilter}
              />
            )}
            {!compact && (
              <Segmented
                label={words.groupBy}
                options={[
                  { value: 'games', label: words.game },
                  { value: 'campaigns', label: words.campaign }
                ]}
                value={layout ?? ('' as 'games' | 'campaigns')}
                onChange={(value) =>
                  save(
                    platforms.reduce(
                      (patch, p) => ({
                        ...patch,
                        ...queuePatch(p, { layout: value === 'games' ? 'games' : 'campaigns' })
                      }),
                      {}
                    )
                  )
                }
              />
            )}
            <SortMenu
              settings={settings}
              platforms={props.two ? PLATFORMS : platforms}
              miners={miners}
              compact={compact}
            />
            {excluded.length > 0 && (
              <Button
                variant="ghost"
                aria-expanded={showExcluded}
                onClick={() => setShowExcluded(!showExcluded)}
              >
                {compact
                  ? words.excludedShort(showExcluded, excluded.length)
                  : words.excludedToggle(showExcluded, excluded.length)}
              </Button>
            )}
          </>
        )}
      </SectionHeading>
      {loading.length > 0 && !allLoading && (
        <div className={styles['loading']} role="status">
          <Spinner />
          <PlatformMark platform={loading[0]!} decorative />
          {t.loading(PLATFORM_INFO[loading[0]!].name)}
        </div>
      )}
      {allLoading && (
        <div aria-busy="true" style={{ paddingLeft: 126 }}>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className={styles['bone']}>
              <Placeholder width={33} height={44} />
              <Placeholder width={120} height={11} />
              <Placeholder width={150} height={11} style={{ marginLeft: 48 }} />
              <Placeholder width={32} height={32} style={{ marginLeft: 24 }} />
              <Placeholder width={32} height={32} />
            </div>
          ))}
        </div>
      )}
      {empty && (
        <div className={styles['none']}>
          <span className={styles['grow']}>
            {props.filter === 'both'
              ? t.nothingElse
              : t.nothingFrom(PLATFORM_INFO[props.filter].name)}
          </span>
          {props.filter !== 'both' && (
            <Button onClick={() => props.onFilter('both')}>{t.showBoth}</Button>
          )}
        </div>
      )}
      {!folded && !allLoading && rows.length > 0 && (
        <div className={styles['rows']} data-keys="cards">
          {ready.map((p) => (
            <div
              key={p}
              className={`${styles['rail']} ${styles[p]}`}
              style={{
                left: nodeAt(p, platforms.length) + 5,
                ...(drag ? { opacity: drag.row.platform === p ? 1 : 0.25 } : {})
              }}
              aria-hidden="true"
            />
          ))}
          {items}
          {!drag && visible.length < rows.length && (
            <div style={{ padding: '6px 0 0 126px' }}>
              <Button onClick={() => setAll(true)}>{t.showMore(rows.length - MAX_ROWS)}</Button>
            </div>
          )}
        </div>
      )}
      {showExcluded && !allLoading && excluded.length > 0 && (
        <div className={styles['excluded']}>
          {excluded.map((item) => (
            <ExcludedRow
              key={`${item.platform}:${item.campaign.id}`}
              item={item}
              cover={covers(item.platform, item.campaign)}
              onAct={() => {
                const { platform, campaign, reason } = item
                if (reason === 'skipped') save(includePatch(settings, platform, campaign.id))
                else if (reason === 'never-link') askAgain(campaign.game, platform)
                else if (reason === 'platform-off') {
                  setLists(setCollectedOn(lists, campaign.game, platform, true))
                } else navigate({ page: 'settings' })
              }}
            />
          ))}
        </div>
      )}
      {drag && <Ghost drag={drag} cover={covers(drag.row.platform, drag.row.campaign)} />}
    </section>
  )
}

/** Where the dragged row's place shows, with the time the campaign would start there. */
function Slot(props: { row: Row; at: number; now: number; node: number }): ReactNode {
  const { row, at, now, node } = props
  return (
    <div className={styles['item']} data-testid="drag-slot">
      <span className={`${styles['start']} ${styles['landing']}`}>
        {clockTime(at, now).replace(/^\D{3} /, '')}
      </span>
      <span className={styles['node']} style={{ left: node }}>
        <PlatformMark platform={row.platform} size={12} />
      </span>
      <div className={styles['slot']} />
    </div>
  )
}

/** The row that follows the pointer. */
function Ghost({ drag, cover }: { drag: Drag; cover: string | undefined }): ReactNode {
  const { campaign, drops } = drag.row
  return (
    <div
      className={styles['ghost']}
      style={{ left: drag.x - drag.dx, top: drag.y - drag.dy }}
      aria-hidden="true"
    >
      <span className={styles['grip']}>
        <Icon name="grip" size={16} stroke={3} />
      </span>
      <Cover game={campaign.game} url={cover} width={33} height={44} />
      <span className={`${styles['cut']} ${styles['ghostName']}`}>{campaign.game}</span>
      <span className={`${styles['cut']} ${styles['ghostCampaign']}`}>{campaign.name}</span>
      {drops.slice(0, 4).map((d) => (
        <span key={d.drop.id} style={{ marginLeft: -5 }}>
          <DropPicture name={d.drop.name} imageUrl={d.drop.imageUrl} state="waiting" size={32} />
        </span>
      ))}
    </div>
  )
}

function ExcludedRow(props: {
  item: Left
  cover: string | undefined
  onAct: () => void
}): ReactNode {
  const { platform, campaign, reason } = props.item
  const why =
    reason === 'platform-off'
      ? t.reasons['platform-off'](PLATFORM_INFO[platform].name)
      : t.reasons[reason]
  const action =
    reason === 'skipped'
      ? t.includeAgain
      : reason === 'never-link'
        ? t.askAgain
        : reason === 'platform-off'
          ? t.turnOn
          : t.settings
  return (
    <div className={styles['excludedRow']}>
      <Cover
        game={campaign.game}
        url={props.cover}
        width={30}
        height={40}
        style={{ opacity: 0.6 }}
      />
      <PlatformMark platform={platform} />
      <span className={styles['cut']} style={{ fontWeight: 600 }}>
        {campaign.game}
      </span>
      <span
        className={`${styles['muted']} ${styles['grow']} ${styles['cut']}`}
        title={campaign.name}
      >
        {campaign.name}
      </span>
      {reason === 'excluded' ? (
        <GroupPill game={campaign.game} align="end" />
      ) : (
        <>
          <span className={styles['muted']} style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
            {why}
          </span>
          <Button style={{ height: 26 }} onClick={props.onAct}>
            {action}
          </Button>
        </>
      )}
    </div>
  )
}
