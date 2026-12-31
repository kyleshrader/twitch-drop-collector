// Priority groups (the design's App-Groups): the user's groups in the order they're collected,
// Not set and Excluded last, and the panel that adds games. Games and groups are dragged; with
// the keyboard, Space picks one up, the arrows move it, Space drops it and Esc puts it back.
import { gameKey } from '@tdc/ipc-contract'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode
} from 'react'
import { useSteam } from '../../live'
import { searchedGames, useLists, useNow, usePastCampaigns, useStoredFlag } from '../data'
import {
  addGroup,
  EXCLUDED,
  NOT_SET,
  placeOf,
  removeGroup,
  renameGroup,
  restoreGames,
  restoreGroup,
  setCollectedOn,
  stepGroup,
  type Lists,
  type Place
} from '../lists'
import { onPlatform, PLATFORM_INFO, PLATFORMS, type Platform } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { steamArt } from '../steam/art'
import { useSteamActions } from '../steam/connect'
import { SteamImport } from '../steam/SteamImport'
import { strings as shared } from '../strings'
import { Button, IconButton } from '../ui/Button'
import { CountBadge } from '../ui/CountBadge'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { useMessage } from '../ui/message-store'
import { PlatformMark } from '../ui/PlatformMark'
import { AddPanel } from './AddPanel'
import { startDrag, useFollow, type Drag, type Point } from './drag'
import { Line, Tile } from './Games'
import ui from '../ui/ui.module.css'
import styles from './Groups.module.css'
import { Rows } from './Rows'
import {
  dropGame,
  dropGroup,
  FIXED_SHOWN,
  gamesOf,
  keyMove,
  sectionsOf,
  type Game,
  type Known,
  type Section
} from './model'
import { strings } from './strings'

const t = strings

/** Where a drag would land: a place in a section, or (for a group) on a group. */
interface Over {
  place: Place
  index: number
}

const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

/** What the keyboard has picked up: the lists as they'd be if dropped now. */
interface Lifted {
  key?: string
  group?: string
  name: string
  lists: Lists
}

/** The group's name being typed: kept on Enter, the tick or leaving it; Escape drops it. */
function NameField(props: { name: string; onDone: (name: string | undefined) => void }): ReactNode {
  const [name, setName] = useState(props.name)
  const done = useRef(false)
  const finish = (value: string | undefined): void => {
    if (done.current) return
    done.current = true
    const next = value?.trim()
    props.onDone(next && next !== props.name ? next : undefined)
  }
  return (
    <span className={styles['name']}>
      <input
        aria-label={t.groupName}
        maxLength={60}
        autoFocus
        onFocus={(event) => {
          if (props.name === t.newGroup) event.currentTarget.select()
        }}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => finish(name)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') finish(name)
          if (event.key === 'Escape') finish(undefined)
        }}
      />
    </span>
  )
}

export function GroupsPage(props: {
  sources: readonly PlatformState[]
  /** The game to highlight and scroll to. */
  game?: string | undefined
}): ReactNode {
  const { sources, game: asked } = props
  const { lists, setLists } = useLists()
  const messages = useMessage()
  const [lifted, setLifted] = useState<Lifted>()
  // Games of a group just deleted, shown first in Not set.
  const [front, setFront] = useState<readonly string[]>([])
  const shownLists = lifted?.lists ?? lists
  const past = usePastCampaigns()
  const now = useNow()
  const steam = useSteam()
  const steamActions = useSteamActions()
  const art = useMemo(() => steamArt(steam?.account?.games ?? []), [steam])
  const [importing, setImporting] = useState(false)
  const [storedList, setStoredList] = useStoredFlag('tdc.next.priority.list')
  const [editing, setEditing] = useState<string>()
  const [drag, setDrag] = useState<Drag>()
  const [over, setOver] = useState<Over>()
  const [expanded, setExpanded] = useState<ReadonlySet<Place>>(new Set())
  const point = useRef<Point>({ x: 0, y: 0, dx: 0, dy: 0 })
  // The game asked for stays highlighted until something is done; it's shown in the list.
  const [dismissed, setDismissed] = useState<string>()
  const [picked, setPicked] = useState<{ for: string | undefined; list: boolean }>()
  const list = picked && picked.for === asked ? picked.list : asked ? true : storedList
  const focus = asked && asked !== dismissed ? gameKey(asked) : undefined
  const dismiss = useCallback(() => setDismissed(asked), [asked])

  const [twitch, kick] = [sources[0]?.miner, sources[1]?.miner]
  const games = useMemo(() => {
    const campaigns = [
      ...sources.flatMap((s) => onPlatform(s.miner?.campaigns ?? [], s.platform)),
      ...past
    ].sort((a, b) => PLATFORMS.indexOf(a.platform) - PLATFORMS.indexOf(b.platform))
    const known: Known = { games: {}, seen: {} }
    for (const { platform, miner } of sources) {
      known.games[platform] = {
        ...Object.fromEntries(searchedGames[platform]),
        ...miner?.games
      }
      if (miner?.seenByGame) known.seen[platform] = miner.seenByGame
    }
    const listed = [...lists.groups.flatMap((g) => g.games), ...lists.exclude, ...lists.added]
    const all = gamesOf(campaigns, listed, known, now)
    // Steam's cover where there's no other.
    for (const game of all.values()) {
      const cover = art.get(game.key)
      if (cover) game.cover ??= cover
    }
    return all
    // `sources` is a new list on every render; its miner views say when it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [twitch, kick, past, lists, now, art])
  const sections = useMemo(() => {
    const all = sectionsOf(shownLists, games)
    if (front.length === 0) return all
    const first = new Map(front.map((name, i) => [gameKey(name), i]))
    return all.map((s) =>
      s.id === NOT_SET
        ? {
            ...s,
            games: [...s.games].sort(
              (a, b) => (first.get(a.key) ?? front.length) - (first.get(b.key) ?? front.length)
            )
          }
        : s
    )
  }, [shownLists, games, front])

  // What the callbacks below read, so tiles aren't drawn again for every drag step.
  const latest = useRef({ lists, sections, drag, over, lifted, setLists, list })
  useLayoutEffect(() => {
    latest.current = { lists, sections, drag, over, lifted, setLists, list }
  })

  const save = useCallback(
    (next: Lists | undefined) => {
      if (!next || next === latest.current.lists) return
      dismiss()
      latest.current.setLists(next)
    },
    [dismiss]
  )

  /** Saves a move of one game; one into Excluded is said, with Undo. */
  const saveMove = useCallback(
    (next: Lists, game: string) => {
      const before = latest.current.lists
      if (next === before) return
      save(next)
      if (placeOf(before, game) !== EXCLUDED && placeOf(next, game) === EXCLUDED) {
        messages.undo(shared.groups.wontBeCollected(game), () =>
          latest.current.setLists((now) => restoreGames(now, before, [game]))
        )
      }
    },
    [messages, save]
  )

  const moveTo = useCallback(
    (name: string, place: Place) => {
      const section = latest.current.sections.find((s) => s.id === place)
      if (!section) return
      saveMove(dropGame(latest.current.lists, name, section, section.games.length), name)
    },
    [saveMove]
  )

  const remove = (id: string): void => {
    const before = lists
    const group = before.groups.find((g) => g.id === id)
    if (!group) return
    save(removeGroup(before, id))
    setFront(group.games)
    messages.undo(t.deleted(group.name, group.games.length), () => {
      setFront([])
      latest.current.setLists((now) => restoreGroup(now, before, id))
    })
  }

  const end = useCallback(() => {
    setDrag(undefined)
    setOver(undefined)
  }, [])

  const lift = useCallback(
    (event: DragEvent<HTMLElement>, game: Game) => {
      startDrag(event, game.name, true)
      const box = event.currentTarget.getBoundingClientRect()
      point.current = {
        x: event.clientX,
        y: event.clientY,
        dx: event.clientX - box.left,
        dy: event.clientY - box.top
      }
      // The drag is cancelled if the page changes while it starts.
      window.setTimeout(() => {
        dismiss()
        setLifted(undefined)
        setDrag({ game: game.name })
        setOver(undefined)
      }, 0)
    },
    [dismiss]
  )

  const moveOver = useCallback((place: Place, index: number) => {
    // Excluded takes a game at its start.
    const at = place === EXCLUDED ? 0 : index
    setOver((was) => (was?.place === place && was.index === at ? was : { place, index: at }))
  }, [])

  const drop = (): void => {
    const { drag, over, lists, sections } = latest.current
    if (drag && over) {
      if ('game' in drag) {
        const section = sections.find((s) => s.id === over.place)
        if (section) saveMove(dropGame(lists, drag.game, section, over.index), drag.game)
      } else {
        save(dropGroup(lists, drag.group, landingBefore(over)))
      }
    }
    end()
  }

  /** The group a dragged one would go before; none: after the last. */
  const landingBefore = (at: Over): string | undefined => {
    const ids = lists.groups.map((g) => g.id)
    const i = ids.indexOf(at.place)
    return i < 0 ? undefined : ids[i + at.index]
  }

  const putDown = useCallback(
    (keep: boolean) => {
      const { lifted } = latest.current
      if (!lifted) return
      setLifted(undefined)
      if (!keep) return
      if (lifted.key !== undefined) saveMove(lifted.lists, lifted.name)
      else save(lifted.lists)
    },
    [save, saveMove]
  )

  /** Space, arrows and Esc on a game or a group's handle. */
  const liftKey = useCallback(
    (
      event: KeyboardEvent<HTMLElement>,
      what: { key?: string; group?: string; name: string }
    ): void => {
      const { lifted, lists, list } = latest.current
      const held = lifted && lifted.key === what.key && lifted.group === what.group
      if (event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        if (held) putDown(true)
        else {
          dismiss()
          setLifted({ ...what, lists })
        }
        return
      }
      if (!held) return
      if (event.key === 'Tab') return putDown(false)
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        putDown(false)
        return
      }
      if (!ARROWS.has(event.key)) {
        // Enter would open the game and leave it picked up.
        if (event.key === 'Enter') event.preventDefault()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      let next: Lists | undefined
      if (what.group !== undefined) {
        const way = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
        if (way) next = stepGroup(lifted.lists, what.group, way)
      } else {
        const sections = sectionsOf(lifted.lists, games)
        next = keyMove(lifted.lists, sections, what.key!, event.key, list)
      }
      if (next) setLifted({ ...lifted, lists: next })
    },
    [dismiss, games, putDown]
  )
  const onKey = useCallback(
    (event: KeyboardEvent<HTMLElement>, game: Game) =>
      liftKey(event, { key: game.key, name: game.name }),
    [liftKey]
  )
  // A click elsewhere puts it back.
  useEffect(() => {
    if (!lifted) return
    const cancel = (): void => putDown(false)
    window.addEventListener('pointerdown', cancel, true)
    return () => window.removeEventListener('pointerdown', cancel, true)
  }, [lifted, putDown])
  // What's picked up keeps the focus wherever it goes.
  const heldSelector = lifted
    ? lifted.key !== undefined
      ? `[data-game="${CSS.escape(lifted.key)}"] a`
      : `[data-handle="${CSS.escape(lifted.group!)}"]`
    : undefined
  const lastHeld = useRef<string>(undefined)
  useLayoutEffect(() => {
    const selector = heldSelector ?? lastHeld.current
    if (!selector) return
    const el = document.querySelector<HTMLElement>(selector)
    if (!el) return
    lastHeld.current = heldSelector
    if (el !== document.activeElement) {
      el.focus({ preventScroll: true })
      el.scrollIntoView({ block: 'nearest' })
    }
  })

  const onSwitch = useCallback(
    (name: string, platform: Platform, on: boolean) =>
      save(setCollectedOn(latest.current.lists, name, platform, on)),
    [save]
  )
  const onOver = useCallback(
    (event: DragEvent, place: Place, index: number) => {
      const { drag } = latest.current
      if (!drag || !('game' in drag)) return
      event.preventDefault()
      event.stopPropagation()
      moveOver(place, index)
    },
    [moveOver]
  )

  // Not set and Excluded show their first games, unless opened or holding the game asked for.
  const showsAll = (s: Section): boolean =>
    !s.fixed ||
    expanded.has(s.id) ||
    (!!asked && s.games.findIndex((g) => g.key === gameKey(asked)) >= FIXED_SHOWN)

  const draggedName = drag && 'game' in drag ? drag.game : undefined
  const dragged = draggedName === undefined ? undefined : gameKey(draggedName)
  const draggedGroup =
    drag && 'group' in drag ? lists.groups.find((g) => g.id === drag.group) : undefined
  const ghost = useFollow(drag !== undefined, point)

  const newGroup = (): void => {
    const id = crypto.randomUUID()
    save(addGroup(lists, id, t.newGroup))
    setEditing(id)
  }

  const Game = list ? Line : Tile
  const sectionName = (s: Section): string =>
    s.id === NOT_SET ? shared.groups.notSet : s.id === EXCLUDED ? shared.groups.excluded : s.name

  const items = (section: Section): ReactNode => {
    const shown = showsAll(section) ? section.games.length : FIXED_SHOWN
    const count = Math.min(shown, section.games.length)
    const hidden = section.games.length - count
    const slot =
      dragged !== undefined && over?.place === section.id ? Math.min(over.index, count) : -1
    const total = count + (slot < 0 ? 0 : 1) + (hidden > 0 ? 1 : 0)
    // The one picked up with the keyboard, or asked for, is scrolled to.
    const wanted = lifted?.key ?? focus
    const at = wanted === undefined ? -1 : section.games.findIndex((g) => g.key === wanted)
    const cell = list ? undefined : styles['cell']
    const render = (position: number): ReactNode => {
      if (position === slot) {
        return (
          <div key="slot" className={cell}>
            <div className={`${styles['slot']} ${styles[list ? 'lineSlot' : 'tileSlot']}`} />
          </div>
        )
      }
      const i = slot >= 0 && position > slot ? position - 1 : position
      if (i >= count) {
        return (
          <div key="more" className={cell}>
            {list ? (
              <button
                type="button"
                className={styles['moreLine']}
                onClick={() => setExpanded(new Set([...expanded, section.id]))}
              >
                {t.showMore(hidden)}
              </button>
            ) : (
              <Button
                className={styles['more']}
                aria-label={t.showMore(hidden)}
                onClick={() => setExpanded(new Set([...expanded, section.id]))}
              >
                {t.more(hidden)}
              </Button>
            )}
          </div>
        )
      }
      const game = section.games[i]!
      return (
        <div key={game.key} className={cell}>
          <Game
            game={game}
            position={section.fixed ? undefined : i + 1}
            lists={shownLists}
            now={now}
            place={section.id}
            placeName={sectionName(section)}
            excluded={section.id === EXCLUDED}
            focused={focus === game.key || lifted?.key === game.key}
            faded={dragged === game.key}
            onDragStart={lift}
            onDragEnd={end}
            index={i}
            onOver={onOver}
            onKey={onKey}
            onSwitch={onSwitch}
            onMove={moveTo}
          />
        </div>
      )
    }
    return (
      <Rows
        count={total}
        list={list}
        render={render}
        keep={drag !== undefined}
        reveal={at < 0 || at >= count ? undefined : at}
      />
    )
  }

  const draggedGame = dragged === undefined ? undefined : games.get(dragged)
  const landing = sections.find((s) => s.id === over?.place)
  const current = sections.find((s) => s.games.some((g) => g.key === dragged))
  // The number it would get; Not set and Excluded give none.
  const target = landing ?? current
  const ghostPosition =
    !target || target.fixed
      ? undefined
      : landing
        ? over!.index + 1
        : target.games.findIndex((g) => g.key === dragged) + 1
  // One width for every position, by the largest, so the names stay in line.
  const largest = Math.max(0, ...sections.filter((s) => !s.fixed).map((s) => s.games.length))
  const rankWidth = Math.max(20, String(largest).length * 9)
  // The heading a dragged group's line shows on.
  const lineAt = drag && 'group' in drag && over ? (landingBefore(over) ?? NOT_SET) : undefined

  return (
    <div
      className={styles['page']}
      data-testid="priority-page"
      style={{ '--rank': `${rankWidth}px` } as CSSProperties}
    >
      <div className={styles['main']}>
        <div className={`${styles['row']} ${styles['bar']}`}>
          <a
            className={styles['back']}
            href={routeHref({ page: 'library' })}
            aria-label={t.back}
            title={t.library}
          >
            <Icon name="back" />
          </a>
          <h1>{t.title}</h1>
          <span className={styles['grow']} />
          <div className={styles['views']} role="group" aria-label={t.view} data-keys="row">
            {([false, true] as const).map((value) => {
              const label = value ? t.list : t.tiles
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={list === value}
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    setStoredList(value)
                    setPicked({ for: asked, list: value })
                  }}
                >
                  <Icon name={value ? 'menu' : 'layout'} size={14} />
                </button>
              )
            })}
          </div>
          <Button onClick={newGroup}>
            <Icon name="plus" size={13} />
            {t.newGroup}
          </Button>
        </div>
        <div
          className={`${styles['scroll']} ${styles['groups']} ${drag ? styles['dragging'] : ''}`}
          data-scroll
          onDragEnd={end}
        >
          <div>
            {lists.groups.length === 0 && <div className={styles['plain']}>{t.noGroups}</div>}
            {sections.map((section, at) => {
              const name = sectionName(section)
              return (
                <section
                  key={section.id}
                  aria-label={name}
                  data-testid="priority-group"
                  className={`${styles['section']} ${
                    draggedGroup?.id === section.id ? styles['lifted'] : ''
                  }`}
                  onDragOver={(event) => {
                    if (!drag || ('group' in drag && section.id === EXCLUDED)) return
                    event.preventDefault()
                    if ('group' in drag) {
                      const box = event.currentTarget.getBoundingClientRect()
                      const after = event.clientY > box.top + box.height / 2
                      moveOver(section.id, after && !section.fixed ? 1 : 0)
                    } else if (over?.place !== section.id) {
                      moveOver(
                        section.id,
                        showsAll(section)
                          ? section.games.length
                          : Math.min(section.games.length, FIXED_SHOWN)
                      )
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    drop()
                  }}
                >
                  <div
                    className={`${styles['row']} ${styles['head']} ${lineAt === section.id ? styles['target'] : ''}`}
                    draggable={!section.fixed && editing !== section.id}
                    onDragStart={(event) => {
                      if (section.fixed) return
                      startDrag(event, section.name, true)
                      point.current = { x: event.clientX, y: event.clientY, dx: 20, dy: 20 }
                      window.setTimeout(() => {
                        dismiss()
                        setLifted(undefined)
                        setDrag({ group: section.id })
                        setOver(undefined)
                      }, 0)
                    }}
                    onDragEnd={end}
                  >
                    {!section.fixed && (
                      <button
                        type="button"
                        className={styles['grip']}
                        data-handle={section.id}
                        aria-label={t.moveGroup(section.name)}
                        title={t.drag}
                        onKeyDown={(event) =>
                          liftKey(event, { group: section.id, name: section.name })
                        }
                      >
                        <Icon name="grip" stroke={3} />
                      </button>
                    )}
                    {editing === section.id ? (
                      <NameField
                        name={section.name}
                        onDone={(next) => {
                          setEditing(undefined)
                          if (next) save(renameGroup(latest.current.lists, section.id, next))
                        }}
                      />
                    ) : (
                      <h2 className={styles['cut']} title={name}>
                        {name}
                      </h2>
                    )}
                    <span className={`${styles['muted']} ${styles['count']}`}>
                      {t.games(section.games.length)}
                    </span>
                    {!section.fixed && (
                      <>
                        <IconButton
                          label={t.rename(section.name)}
                          title={t.renameTip}
                          icon={editing === section.id ? 'check' : 'pencil'}
                          iconSize={13}
                          // The tick keeps the field focused until the click, which closes it.
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            if (editing !== section.id) setEditing(section.id)
                            else (document.activeElement as HTMLElement | null)?.blur()
                          }}
                        />
                        <IconButton
                          label={t.remove(section.name)}
                          title={t.removeTip}
                          icon="trash"
                          iconSize={13}
                          className={styles['remove']}
                          onClick={() => remove(section.id)}
                        />
                      </>
                    )}
                  </div>
                  {section.games.length === 0 && !section.fixed && over?.place !== section.id ? (
                    <div className={styles['empty']}>{t.emptyGroup}</div>
                  ) : list ? (
                    <div className={styles['table']}>
                      {at === 0 && (
                        <div className={`${styles['row']} ${styles['muted']} ${styles['columns']}`}>
                          <span className={styles['grow']}>{t.columns.game}</span>
                          <span className={styles['campaigns']}>{t.columns.campaigns}</span>
                          <span className={styles['ends']}>{t.columns.ends}</span>
                          <span className={styles['switchColumn']}>
                            <PlatformMark platform="twitch" decorative />
                            {PLATFORM_INFO.twitch.name}
                          </span>
                          <span className={styles['switchColumn']}>
                            <PlatformMark platform="kick" decorative />
                            {PLATFORM_INFO.kick.name}
                          </span>
                          <span className={styles['groupColumn']}>{t.columns.group}</span>
                        </div>
                      )}
                      {items(section)}
                    </div>
                  ) : (
                    items(section)
                  )}
                </section>
              )
            })}
          </div>
        </div>
      </div>
      <AddPanel
        lists={lists}
        games={games}
        now={now}
        onAdd={(name, group) => {
          moveTo(name, group)
        }}
        onDragStart={lift}
        onDragEnd={end}
        onImport={() => (steam?.account ? setImporting(true) : steamActions.connectToImport())}
      />
      {importing && <SteamImport sources={sources} onClose={() => setImporting(false)} />}
      {draggedGame && !list && (
        <div ref={ghost} className={`${styles['ghost']} ${styles['ghostTile']}`} aria-hidden="true">
          <span className={styles['picture']}>
            <Cover
              game={draggedGame.name}
              url={draggedGame.cover}
              width="100%"
              radius={0}
              letterSize={42}
            />
          </span>
          {ghostPosition !== undefined && (
            <span className={styles['place']}>
              <span className={ui['caps']}>{ghostPosition}</span>
            </span>
          )}
          <span className={styles['chip']}>
            {PLATFORMS.filter((p) => draggedGame.seen[p] > 0).map((p) => (
              <PlatformMark key={p} platform={p} size={11} decorative onArt />
            ))}
          </span>
        </div>
      )}
      {draggedGame && list && (
        <div
          ref={ghost}
          className={`${styles['row']} ${styles['ghost']} ${styles['ghostLine']}`}
          aria-hidden="true"
        >
          <span className={styles['grip']}>
            <Icon name="grip" stroke={3} />
          </span>
          <Cover
            game={draggedGame.name}
            url={draggedGame.cover}
            width={23}
            height={31}
            radius={2}
            letterSize={13}
          />
          <span
            className={`${styles['cut']} ${styles['grow']} ${styles['strong']} ${styles['gameName']}`}
          >
            {draggedGame.name}
          </span>
          {PLATFORMS.map(
            (p) =>
              draggedGame.seen[p] > 0 && (
                <CountBadge
                  key={p}
                  platform={p}
                  count={draggedGame.seen[p]}
                  running={draggedGame.running[p]}
                />
              )
          )}
        </div>
      )}
      {draggedGroup && (
        <div
          ref={ghost}
          className={`${styles['row']} ${styles['ghost']} ${styles['ghostGroup']}`}
          aria-hidden="true"
        >
          <span className={styles['grip']}>
            <Icon name="grip" stroke={3} />
          </span>
          <span className={styles['ghostName']}>{draggedGroup.name}</span>
          <span className={`${styles['muted']} ${styles['count']}`}>
            {t.games(draggedGroup.games.length)}
          </span>
        </div>
      )}
      {lifted && (
        <div className={ui['note']} role="status">
          <Icon name="grip" stroke={3} className={styles['noteIcon']} />
          <span className={styles['noteText']}>{t.moving(lifted.name)}</span>
        </div>
      )}
    </div>
  )
}
