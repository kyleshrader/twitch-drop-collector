// Up next: both platforms' queues as one wall of games (shelves.ts), and beside it the selected
// game's campaigns. Main builds the queues; every change here sends a sort, an order or a focus
// through settings:update (docs/new-ui/queue-rules.md).
import type { SettingsView } from '@tdc/ipc-contract'
import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import { customOrderPatch, miningPatch, useLists, useNow, useSettingsPatch } from '../data'
import games from '../Games.module.css'
import { relativeStart } from '../format'
import { icons } from '../icons'
import { openSearch } from '../keyboard'
import { EXCLUDED, isCollectedOn, placeOf } from '../lists'
import { Cover, PlatformName, PlatformPicker } from '../parts'
import { PLATFORM_INFO, type Platform, type PlatformChoice } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import { Completed } from './Completed'
import { GamePanel } from './GamePanel'
import { dropOn, type DropTarget } from './queue-ops'
import { linesOf, shelvesOf, type LineState, type ShelfGame, type Source } from './shelves'
import { SortMenu } from './SortMenu'

const t = strings.upNext
const Icon = icons
const {
  split,
  splitMain,
  bar,
  shelf,
  wall,
  tile,
  coverButton,
  number,
  text,
  name: nameClass,
  lineRow,
  lineWarn,
  dragging: draggingClass,
  before,
  after
} = games
const { btn, btnSmall, iconButton, coverFill, empty, flash } = ui

const lineText = (state: LineState, now: number): string => {
  switch (state.kind) {
    case 'in':
      return t.lines.in(state.minutes)
    case 'drops':
      return t.lines.drops(state.count)
    case 'starts':
      return relativeStart(state.at, now)
    default:
      return t.lines[state.kind]
  }
}
const isWarning = (state: LineState): boolean =>
  state.kind === 'wontFinish' || state.kind === 'notLinked'

/** Before or after the tile under the pointer, by which half it's on. */
function targetAt(event: DragEvent, key: string): DropTarget {
  const box = event.currentTarget.getBoundingClientRect()
  return { key, where: event.clientX < box.left + box.width / 2 ? 'before' : 'after' }
}

interface Dragging {
  dragged: string | undefined
  target: DropTarget | undefined
  start(key: string): void
  over(target: DropTarget): void
  drop(target: DropTarget): void
  end(): void
}

function Wall(props: {
  label: string
  items: readonly ShelfGame[]
  numbered?: boolean
  selected: string | undefined
  onSelect: (id: string) => void
  signedIn: (platform: Platform) => boolean
  now: number
  drag?: Dragging | undefined
}): ReactNode {
  const { items, numbered = false, selected, onSelect, signedIn, now, drag } = props
  return (
    <ol className={wall} aria-label={props.label} data-keys="grid">
      {items.map((game, i) => {
        const target = drag?.target?.key === game.key ? drag.target.where : undefined
        return (
          <li
            key={game.id}
            className={[
              tile,
              drag?.dragged === game.key ? draggingClass : '',
              target === 'before' ? before : target === 'after' ? after : ''
            ].join(' ')}
            data-testid="shelf-tile"
            {...(drag && {
              draggable: true,
              onDragStart: (event) => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', game.name)
                drag.start(game.key)
              },
              onDragEnd: drag.end,
              onDragOver: (event) => {
                if (!drag.dragged) return
                event.preventDefault()
                const at = targetAt(event, game.key)
                if (target !== at.where) drag.over(at)
              },
              onDrop: (event) => {
                event.preventDefault()
                drag.drop(targetAt(event, game.key))
              }
            })}
          >
            <button
              type="button"
              className={coverButton}
              aria-label={game.name}
              aria-pressed={selected === game.id}
              onClick={() => onSelect(game.id)}
            >
              <Cover game={game.name} url={game.boxArtUrl} size={coverFill} />
              {numbered && <span className={number}>{i + 1}</span>}
            </button>
            <div className={text}>
              <span className={nameClass}>{game.name}</span>
              {linesOf(game, signedIn).map(({ platform, state }) => (
                <span key={platform} className={`${lineRow} ${isWarning(state) ? lineWarn : ''}`}>
                  <PlatformName platform={platform} />
                  {lineText(state, now)}
                </span>
              ))}
            </div>
          </li>
        )
      })}
    </ol>
  )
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
  /** A campaign or drop to show (from a notification). */
  target?: string | undefined
}): ReactNode {
  const { sources, settings, target } = props
  const now = useNow()
  const { lists } = useLists()
  const { save } = useSettingsPatch()
  const [filter, setFilter] = useState<PlatformChoice>('both')
  const [selected, setSelected] = useState<string>()
  const [handled, setHandled] = useState<string>()
  const [dragged, setDragged] = useState<string>()
  const [over, setOver] = useState<DropTarget>()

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
  const all = [
    ...shelves.next,
    ...shelves.notSet,
    ...shelves.waiting,
    ...shelves.browse.flatMap((b) => b.games)
  ]

  // A notification's campaign: select its game, so its campaigns are in the panel to scroll to.
  if (target !== handled && (target === undefined || loaded.length > 0)) {
    setHandled(target)
    const game = all.find((g) =>
      g.campaigns.some(
        (c) => c.campaign.id === target || c.campaign.drops.some((d) => d.id === target)
      )
    )
    if (game) setSelected(game.id)
  }
  useScrollToTarget(target, loaded.length > 0)

  // The order can be changed when the wall is one platform's queue.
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
  const drag: Dragging | undefined = only?.miner.queue && {
    dragged,
    target: over,
    start: setDragged,
    over: setOver,
    end: endDrag,
    drop: (at) => {
      const moving = pieces.find((p) => p.key === dragged)
      const order = only.miner.queue?.order
      if (moving && order && at.key !== dragged) {
        const next = dropOn(order, pieces, moving.ids, at)
        save(customOrderPatch(settings, only.platform, next))
      }
      endDrag()
    }
  }

  const current = all.find((g) => g.id === selected) ?? all[0]
  const wallProps = { selected: current?.id, onSelect: setSelected, signedIn, now }
  const notMining = queues.filter(
    (s) =>
      shelves.notSet.some((g) => g.campaigns.some((c) => c.platform === s.platform)) &&
      settings[s.platform === 'kick' ? 'kickMining' : 'mining'].priorityMode === 'priorityOnly'
  )

  return (
    <div className={split} style={current ? undefined : { gridTemplateColumns: '1fr' }}>
      <div className={splitMain}>
        <section className={shelf} aria-label={t.label}>
          <div className={bar}>
            <h1>{t.label}</h1>
            {queues.length > 0 && (
              <SortMenu settings={settings} platforms={queues.map((s) => s.platform)} />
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
          {shelves.next.length === 0 ? (
            <p className={empty}>{t.empty}</p>
          ) : (
            <Wall {...wallProps} label={t.label} items={shelves.next} numbered drag={drag} />
          )}
        </section>
        {shelves.waiting.length > 0 && (
          <section className={shelf} aria-label={t.waiting}>
            <h2>{t.waiting}</h2>
            <Wall {...wallProps} label={t.waiting} items={shelves.waiting} />
          </section>
        )}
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
            <Wall {...wallProps} label={strings.list.notSet} items={shelves.notSet} />
          </section>
        )}
        {shelves.browse.map(({ platform, games: items }) => {
          const label = t.onPlatform(PLATFORM_INFO[platform].name)
          return (
            <section key={platform} className={shelf} aria-label={label}>
              <h2>{label}</h2>
              <Wall {...wallProps} label={label} items={items} />
            </section>
          )
        })}
        <Completed sources={queues} now={now} />
      </div>
      {current && (
        <GamePanel
          key={current.id}
          game={current}
          sources={loaded}
          settings={settings}
          signedIn={signedIn}
          now={now}
        />
      )}
    </div>
  )
}
