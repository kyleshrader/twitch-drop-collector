// Priority groups (the design's App-Groups): the user's groups in the order they're collected,
// Not set and Excluded last, and the panel that adds games. Games and groups are dragged; with
// the keyboard, Ctrl+arrows on a game or a group's heading move it.
import { gameKey } from '@tdc/ipc-contract'
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode
} from 'react'
import { useSteam } from '../../live'
import { searchedGames, useLists, useNow, usePastCampaigns, useStoredFlag } from '../data'
import {
  addGroup,
  EXCLUDED,
  isCollectedOn,
  NOT_SET,
  removeGroup,
  renameGroup,
  setCollectedOn,
  stepGroup,
  type Direction,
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
import { PlatformMark } from '../ui/PlatformMark'
import { AddPanel } from './AddPanel'
import { startDrag, useFollow, type Drag, type Point } from './drag'
import { Line, Tile } from './Games'
import ui from '../ui/ui.module.css'
import styles from './Groups.module.css'
import {
  dropGame,
  dropGroup,
  FIXED_SHOWN,
  gamesOf,
  nudge,
  sectionsOf,
  type Game,
  type Known,
  type Section
} from './model'
import { offStyle } from './off-style'
import { strings } from './strings'

const t = strings

/** Where a drag would land: a place in a section, or (for a group) on a group. */
interface Over {
  place: Place
  index: number
}

const ARROWS: Readonly<Record<string, Direction>> = {
  ArrowUp: -1,
  ArrowLeft: -1,
  ArrowDown: 1,
  ArrowRight: 1
}
const CONTROLS = 'a[href], button, input'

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
  const sections = useMemo(() => sectionsOf(lists, games), [lists, games])

  // What the callbacks below read, so tiles aren't drawn again for every drag step.
  const latest = useRef({ lists, sections, drag, over, setLists })
  useLayoutEffect(() => {
    latest.current = { lists, sections, drag, over, setLists }
  })

  const save = useCallback(
    (next: Lists | undefined) => {
      if (!next || next === latest.current.lists) return
      dismiss()
      latest.current.setLists(next)
    },
    [dismiss]
  )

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
        setDrag({ game: game.name })
        setOver(undefined)
      }, 0)
    },
    [dismiss]
  )

  const moveOver = useCallback((place: Place, index: number) => {
    setOver((was) => (was?.place === place && was.index === index ? was : { place, index }))
  }, [])

  const drop = (): void => {
    const { drag, over, lists, sections } = latest.current
    const section = sections.find((s) => s.id === over?.place)
    if (drag && over && section) {
      if ('game' in drag) save(dropGame(lists, drag.game, section, over.index))
      else save(dropGroup(lists, drag.group, section.id))
    }
    end()
  }

  // A move by keyboard keeps the focus on what moved.
  const refocus = useRef<{ selector: string; control: number }>(undefined)
  useLayoutEffect(() => {
    const wanted = refocus.current
    if (!wanted) return
    const el = document.querySelector(wanted.selector)
    if (!el) return
    refocus.current = undefined
    el.querySelectorAll<HTMLElement>(CONTROLS)[wanted.control]?.focus()
    // Only once the lists have changed: focusing before the move would lose it again.
  }, [lists])
  const moveKey = useCallback(
    (
      event: KeyboardEvent<HTMLElement>,
      selector: string,
      next: (direction: Direction) => Lists | undefined
    ): void => {
      const direction = ARROWS[event.key]
      if (!direction || !event.ctrlKey || event.altKey || event.metaKey) return
      event.preventDefault()
      event.stopPropagation()
      const moved = next(direction)
      if (!moved) return
      const controls = [...event.currentTarget.querySelectorAll(CONTROLS)]
      refocus.current = {
        selector,
        control: Math.max(0, controls.indexOf(event.target as Element))
      }
      save(moved)
    },
    [save]
  )
  const onKey = useCallback(
    (event: KeyboardEvent<HTMLElement>, name: string) =>
      moveKey(event, `[data-game="${CSS.escape(gameKey(name))}"]`, (direction) =>
        nudge(latest.current.lists, name, direction)
      ),
    [moveKey]
  )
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

  const liftedName = drag && 'game' in drag ? drag.game : undefined
  const lifted = liftedName === undefined ? undefined : gameKey(liftedName)
  const ghost = useFollow(lifted !== undefined, point)

  const newGroup = (): void => {
    const id = crypto.randomUUID()
    save(addGroup(lists, id, t.newGroup))
    setEditing(id)
  }

  const Game = list ? Line : Tile
  const sectionName = (s: Section): string =>
    s.id === NOT_SET ? shared.groups.notSet : s.id === EXCLUDED ? shared.groups.excluded : s.name

  const items = (section: Section): ReactNode => {
    const shown = showsAll(section) ? section.games : section.games.slice(0, FIXED_SHOWN)
    const hidden = section.games.length - shown.length
    const children: ReactNode[] = shown.map((game, i) => {
      const element = (
        <Game
          game={game}
          position={section.fixed ? undefined : i + 1}
          lists={lists}
          now={now}
          excluded={section.id === EXCLUDED}
          focused={focus === game.key}
          faded={lifted === game.key}
          onDragStart={lift}
          onDragEnd={end}
          place={section.id}
          index={i}
          onOver={onOver}
          onKey={onKey}
          onSwitch={onSwitch}
        />
      )
      return (
        <div key={game.key} className={list ? undefined : styles['cell']}>
          {element}
        </div>
      )
    })
    if (lifted !== undefined && over?.place === section.id) {
      children.splice(
        Math.min(over.index, children.length),
        0,
        <div key="slot" className={list ? undefined : styles['cell']}>
          <div className={`${styles['slot']} ${styles[list ? 'lineSlot' : 'tileSlot']}`} />
        </div>
      )
    }
    if (hidden > 0) {
      children.push(
        <div key="more" className={list ? undefined : styles['cell']}>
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
    return children
  }

  const liftedGame = liftedName === undefined ? undefined : games.get(lifted!)
  const landing = sections.find((s) => s.id === over?.place)
  const current = sections.find((s) => s.games.some((g) => g.key === lifted))
  const ghostPosition =
    landing && !landing.fixed
      ? over!.index + 1
      : current && !current.fixed
        ? current.games.findIndex((g) => g.key === lifted) + 1
        : undefined

  return (
    <div className={styles['page']} data-testid="priority-page">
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
        <div className={`${styles['scroll']} ${styles['groups']}`}>
          {lists.groups.length === 0 && <div className={styles['plain']}>{t.noGroups}</div>}
          {sections.map((section, at) => {
            const name = sectionName(section)
            const groupTarget =
              drag && 'group' in drag && over?.place === section.id && drag.group !== section.id
            return (
              <section
                key={section.id}
                aria-label={name}
                data-testid="priority-group"
                className={`${styles['section']} ${
                  drag && 'group' in drag && drag.group === section.id ? styles['lifted'] : ''
                }`}
                onDragOver={(event) => {
                  if (!drag || ('group' in drag && section.fixed)) return
                  event.preventDefault()
                  if ('group' in drag) moveOver(section.id, 0)
                  else if (over?.place !== section.id) {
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
                  className={`${styles['row']} ${styles['head']} ${groupTarget ? styles['target'] : ''}`}
                  data-head={section.id}
                  draggable={!section.fixed && editing !== section.id}
                  onDragStart={(event) => {
                    if (section.fixed) return
                    startDrag(event, section.name, false)
                    window.setTimeout(() => {
                      dismiss()
                      setDrag({ group: section.id })
                      setOver(undefined)
                    }, 0)
                  }}
                  onDragEnd={end}
                  onKeyDown={(event) => {
                    if (section.fixed || editing === section.id) return
                    moveKey(event, `[data-head="${CSS.escape(section.id)}"]`, (direction) =>
                      stepGroup(lists, section.id, direction)
                    )
                  }}
                >
                  {!section.fixed && (
                    <span className={styles['grip']} title={t.drag}>
                      <Icon name="grip" stroke={3} />
                    </span>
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
                        onClick={() => save(removeGroup(lists, section.id))}
                      />
                    </>
                  )}
                </div>
                {list ? (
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
                  <div className={styles['tiles']}>{items(section)}</div>
                )}
              </section>
            )
          })}
        </div>
      </div>
      <AddPanel
        lists={lists}
        games={games}
        now={now}
        onAdd={(name, group) => {
          const section = latest.current.sections.find((s) => s.id === group)
          if (section) save(dropGame(latest.current.lists, name, section, section.games.length))
        }}
        onDragStart={lift}
        onDragEnd={end}
        onImport={() => (steam?.account ? setImporting(true) : steamActions.connectToImport())}
      />
      {importing && <SteamImport sources={sources} onClose={() => setImporting(false)} />}
      {liftedGame && !list && (
        <div ref={ghost} className={`${styles['ghost']} ${styles['ghostTile']}`} aria-hidden="true">
          <Cover
            game={liftedGame.name}
            url={liftedGame.cover}
            width="100%"
            letterSize={42}
            style={{ borderRadius: '4px 4px 0 0' }}
          />
          <div className={styles['platforms']}>
            {ghostPosition !== undefined && (
              <span className={`${styles['num']} ${styles['place']}`}>
                <span className={ui['caps']}>{ghostPosition}</span>
              </span>
            )}
            {PLATFORMS.map((p) => (
              <span key={p} className={styles['place']}>
                <PlatformMark
                  platform={p}
                  decorative
                  {...offStyle(isCollectedOn(lists, liftedGame.name, p))}
                />
              </span>
            ))}
          </div>
        </div>
      )}
      {liftedGame && list && (
        <div
          ref={ghost}
          className={`${styles['row']} ${styles['ghost']} ${styles['ghostLine']}`}
          aria-hidden="true"
        >
          <span className={styles['grip']}>
            <Icon name="grip" stroke={3} />
          </span>
          <Cover
            game={liftedGame.name}
            url={liftedGame.cover}
            width={23}
            height={31}
            radius={2}
            letterSize={13}
          />
          <span
            className={`${styles['cut']} ${styles['grow']} ${styles['strong']} ${styles['gameName']}`}
          >
            {liftedGame.name}
          </span>
          {PLATFORMS.map(
            (p) =>
              liftedGame.seen[p] > 0 && (
                <CountBadge
                  key={p}
                  platform={p}
                  count={liftedGame.seen[p]}
                  running={liftedGame.running[p]}
                />
              )
          )}
        </div>
      )}
    </div>
  )
}
