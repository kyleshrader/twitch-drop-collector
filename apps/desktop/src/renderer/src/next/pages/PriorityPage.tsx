// Priority: the user's own groups of games in order, and the games in each in order; then the
// games in no group, and the excluded ones. As tiles or a list. Drag games and groups, or use
// their menus. Opened from the Library and Settings.
import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import { useState, type DragEvent, type ReactNode } from 'react'
import { miningOf, useGameSearch, useLists, useNow, useStoredFlag } from '../data'
import games from '../Games.module.css'
import { PlaceMenu } from '../GamePlace'
import { icons } from '../icons'
import {
  addGroup,
  EXCLUDED,
  isCollectedOn,
  NOT_SET,
  placeOf,
  putGame,
  putGroup,
  ranksOf,
  removeGroup,
  renameGroup,
  stepGroup,
  type Group,
  type Lists,
  type Place
} from '../lists'
import { Cover, PlatformName, Popover, Segmented } from '../parts'
import { PLATFORM_INFO, PLATFORMS } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import { byActivity, gameFromName, platformsOf, tileState, type LibraryGame } from './library'
import styles from './Priority.module.css'
import { stateText } from './state-text'
import { useLibrary } from './use-library'

const t = strings.priority
const Icon = icons
const { page, bar, tile, coverButton, number, text, platforms, dim, dragging, before, after } =
  games
const {
  groups: groupsClass,
  group: groupClass,
  over: overClass,
  groupBefore,
  groupHead,
  grip,
  nameField,
  tiles,
  tileName,
  addTile,
  addList,
  addItem,
  addCover,
  back,
  rows,
  row: rowClass,
  rowRank,
  rowName,
  rowState,
  rowDim,
  rowBefore,
  rowAfter,
  addRow
} = styles
const { btn, btnSmall, primary, iconButton, menuItem, note, search, coverFill, muted, grow } = ui

/** Not set games shown before "Show all". */
const NOT_SET_SHOWN = 24
const ADD_SHOWN = 50

type Drag = { game: string } | { group: string }
/** Where a dragged game would land, and the side of which game to mark. */
interface Over {
  place: Place
  before?: string
  mark?: { game: string; side: 'before' | 'after' }
}

/** Everything a tile or group needs to take part in dragging. */
interface DragState {
  drag: Drag | undefined
  over: Over | undefined
  start(event: DragEvent, drag: Drag): void
  move(over: Over): void
  drop(over: Over): void
  end(): void
}

interface GameProps {
  game: LibraryGame
  place: Place
  rank: number | undefined
  /** The next game in the group: a drop on this one's far half goes before it. */
  next: string | undefined
  /** The game's campaigns in a few words, for the list. */
  status: string
  list: boolean
  state: DragState
}

/** A game as a tile, or as a row of the list. */
function Game(props: GameProps): ReactNode {
  const { game, place, rank, next, status, list, state } = props
  const { drag, over } = state
  const ordered = place !== NOT_SET && place !== EXCLUDED
  const overAt = (event: DragEvent): Over => {
    const box = event.currentTarget.getBoundingClientRect()
    const first = list
      ? event.clientY < box.top + box.height / 2
      : event.clientX < box.left + box.width / 2
    const target = first ? game.name : next
    return {
      place,
      ...(target ? { before: target } : {}),
      // On the game under the pointer: the next one may be on the row below.
      mark: { game: game.name, side: first ? 'before' : 'after' }
    }
  }
  const mark = over?.mark?.game === game.name ? over.mark.side : undefined
  const markClass = list ? { before: rowBefore, after: rowAfter } : { before, after }
  const names = platformsOf(game).map((p) => <PlatformName key={p} platform={p} />)
  return (
    <li
      className={[
        list ? rowClass : tile,
        place === EXCLUDED ? (list ? rowDim : dim) : '',
        drag && 'game' in drag && drag.game === game.name ? dragging : '',
        mark ? markClass[mark] : ''
      ].join(' ')}
      data-testid="priority-game"
      draggable
      onDragStart={(event) => state.start(event, { game: game.name })}
      onDragEnd={state.end}
      onDragOver={(event) => {
        if (!ordered || !drag || !('game' in drag)) return
        event.preventDefault()
        event.stopPropagation()
        state.move(overAt(event))
      }}
      onDrop={(event) => {
        if (!ordered || !drag || !('game' in drag)) return
        event.preventDefault()
        event.stopPropagation()
        state.drop(overAt(event))
      }}
    >
      {list ? (
        <>
          {ordered && (
            <>
              <span className={grip}>
                <Icon.grip />
              </span>
              <span className={rowRank}>{rank}</span>
            </>
          )}
          <Cover game={game.name} url={game.boxArtUrl} size={addCover} />
          <span className={rowName}>{game.name}</span>
          <span className={platforms}>{names}</span>
          <span className={rowState}>{status}</span>
          <Popover
            label={t.gameOptions(game.name)}
            buttonClass={iconButton}
            button={<Icon.more />}
            align="end"
            width={220}
          >
            {(close) => <PlaceMenu game={game.name} close={close} />}
          </Popover>
        </>
      ) : (
        <>
          <Popover
            label={t.gameOptions(game.name)}
            buttonClass={coverButton}
            button={
              <>
                <Cover game={game.name} url={game.boxArtUrl} size={coverFill} />
                {rank !== undefined && <span className={number}>{rank}</span>}
              </>
            }
            side
            width={220}
          >
            {(close) => <PlaceMenu game={game.name} close={close} />}
          </Popover>
          <div className={text}>
            <span className={tileName} title={game.name}>
              {game.name}
            </span>
            <span className={platforms}>{names}</span>
          </div>
        </>
      )}
    </li>
  )
}

/** Picks games for a group: the ones in no group, and with a search, any game on Twitch. */
function AddGames(props: {
  group: Group
  lists: Lists
  library: readonly LibraryGame[]
  onAdd: (game: string) => void
}): ReactNode {
  const { group, lists, library, onAdd } = props
  const [query, setQuery] = useState('')
  const twitch = useGameSearch(query)
  const q = query.trim().toLowerCase()
  const have = new Set(library.map((g) => g.key))
  const found = twitch.results
    .filter((r) => !have.has(gameKey(r.name)))
    .map(({ name, ...info }) => gameFromName(name, { twitch: new Map([[gameKey(name), info]]) }))
  const choices = library
    .filter((g) => (q ? g.name.toLowerCase().includes(q) : placeOf(lists, g.name) === NOT_SET))
    .filter((g) => placeOf(lists, g.name) !== group.id)
    .sort(byActivity)
    .concat(found)
  return (
    <>
      <label className={search}>
        <Icon.search />
        <input
          type="search"
          placeholder={strings.library.search}
          aria-label={strings.library.search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className={addList}>
        {choices.slice(0, ADD_SHOWN).map((g) => (
          <button
            key={g.id}
            type="button"
            className={`${menuItem} ${addItem}`}
            onClick={() => onAdd(g.name)}
          >
            <Cover game={g.name} url={g.boxArtUrl} size={addCover} />
            <span className={grow}>{g.name}</span>
            {platformsOf(g).map((p) => (
              <PlatformName key={p} platform={p} />
            ))}
          </button>
        ))}
        {choices.length === 0 && (
          <div className={note}>
            {twitch.searching ? strings.library.searching : strings.library.noMatch}
          </div>
        )}
      </div>
    </>
  )
}

/** The group's name being typed: saved on Enter or leaving the field, Escape keeps the old one. */
function NameField(props: { name: string; onDone: (name: string | undefined) => void }): ReactNode {
  const [name, setName] = useState(props.name)
  const valid = name.trim() !== '' && name.trim() !== props.name
  return (
    <input
      className={nameField}
      aria-label={t.nameLabel}
      maxLength={60}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={() => props.onDone(valid ? name.trim() : undefined)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') props.onDone(undefined)
      }}
    />
  )
}

function GroupOptions(props: {
  group: Group
  onRename: () => void
  onRemove: () => void
}): ReactNode {
  const { group, onRename, onRemove } = props
  return (
    <Popover
      label={t.options(group.name)}
      buttonClass={iconButton}
      button={<Icon.more />}
      align="end"
    >
      {(close) => (
        <>
          <button
            type="button"
            className={menuItem}
            onClick={() => {
              close()
              onRename()
            }}
          >
            <Icon.rename />
            {t.rename}
          </button>
          <button
            type="button"
            className={menuItem}
            onClick={() => {
              close()
              onRemove()
            }}
          >
            <Icon.remove />
            {t.remove}
          </button>
          {group.games.length > 0 && <div className={note}>{t.removeNote}</div>}
        </>
      )}
    </Popover>
  )
}

export function PriorityPage(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
}): ReactNode {
  const { sources, settings } = props
  const { lists, setLists } = useLists()
  const library = useLibrary(sources)
  const [renaming, setRenaming] = useState<string>()
  const [drag, setDrag] = useState<Drag>()
  const [over, setOver] = useState<Over>()
  const [overGroup, setOverGroup] = useState<string>()
  const [showAll, setShowAll] = useState(false)
  const [list, setList] = useStoredFlag('tdc.next.priority.list')
  const now = useNow()

  const ranks = ranksOf(lists)
  const byKey = new Map(library.games.map((g) => [g.key, g]))
  const gameOf = (name: string): LibraryGame => ({
    ...(byKey.get(gameKey(name)) ?? gameFromName(name)),
    // The list's own spelling: what moves and drops name it by.
    name
  })
  const notSet = library.games.filter((g) => placeOf(lists, g.name) === NOT_SET).sort(byActivity)

  const end = (): void => {
    setDrag(undefined)
    setOver(undefined)
    setOverGroup(undefined)
  }
  const state: DragState = {
    drag,
    over,
    start: (event, next) => {
      event.stopPropagation()
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', 'game' in next ? next.game : next.group)
      setDrag(next)
    },
    move: (next) => {
      if (
        next.place !== over?.place ||
        next.mark?.game !== over.mark?.game ||
        next.mark?.side !== over.mark?.side
      )
        setOver(next)
    },
    drop: (at) => {
      if (drag && 'game' in drag) setLists(putGame(lists, drag.game, at.place, at.before))
      if (drag && 'group' in drag && drag.group !== at.place) {
        // Dropped on a group below: after it. Above: before it.
        const ids = lists.groups.map((g) => g.id)
        const to = ids.indexOf(at.place)
        const down = ids.indexOf(drag.group) < to
        setLists(putGroup(lists, drag.group, down ? ids[to + 1] : at.place))
      }
      end()
    },
    end
  }

  const section = (place: Place, name: string, head: ReactNode, body: ReactNode): ReactNode => {
    const isGroup = place !== NOT_SET && place !== EXCLUDED
    const target = drag && 'game' in drag && over?.place === place
    return (
      <section
        key={place}
        aria-label={name}
        data-testid="priority-group"
        className={[
          groupClass,
          target ? overClass : '',
          drag && 'group' in drag && drag.group === place ? dragging : '',
          drag && 'group' in drag && overGroup === place && drag.group !== place ? groupBefore : ''
        ].join(' ')}
        onDragOver={(event) => {
          if (!drag || ('group' in drag && !isGroup)) return
          event.preventDefault()
          if ('group' in drag) setOverGroup(place)
          else state.move({ place })
        }}
        onDrop={(event) => {
          event.preventDefault()
          state.drop({ place })
        }}
      >
        <div className={groupHead}>{head}</div>
        {body}
      </section>
    )
  }

  const gamesIn = (place: Place, items: readonly LibraryGame[], extra?: ReactNode): ReactNode => (
    <ol className={list ? rows : tiles} data-keys={list ? 'list' : 'grid'}>
      {items.map((game, i) => (
        <Game
          key={game.key}
          game={game}
          place={place}
          rank={place === EXCLUDED ? undefined : ranks.get(game.key)}
          next={items[i + 1]?.name}
          status={stateText(tileState(game, library.collecting.has(game.key)), now)}
          list={list}
          state={state}
        />
      ))}
      {extra}
    </ol>
  )

  const newGroup = (): void => {
    const names = new Set(lists.groups.map((g) => g.name))
    let n = 1
    while (names.has(t.defaultName(n))) n++
    const id = crypto.randomUUID()
    setLists(addGroup(lists, id, t.defaultName(n)))
    setRenaming(id)
  }

  const collectsNotSet = PLATFORMS.filter(
    (p) =>
      miningOf(settings, p).priorityMode !== 'priorityOnly' &&
      notSet.some((g) => g.on[p] && isCollectedOn(lists, g.name, p))
  ).map((p) => PLATFORM_INFO[p].name)

  return (
    <div className={page}>
      <div>
        <a className={back} href={routeHref({ page: 'library' })}>
          <Icon.back />
          {strings.library.label}
        </a>
        <div className={bar}>
          <h1>{t.label}</h1>
          <Segmented
            label={t.viewLabel}
            options={(['tiles', 'list'] as const).map((value) => ({
              value,
              label: t.views[value]
            }))}
            value={list ? 'list' : 'tiles'}
            onChange={(value) => setList(value === 'list')}
          />
          <button type="button" className={`${btn} ${primary}`} onClick={newGroup}>
            {t.newGroup}
          </button>
        </div>
      </div>
      <div className={groupsClass}>
        {lists.groups.map((group) => {
          const step = (direction: -1 | 1, label: string, icon: ReactNode): ReactNode => {
            const next = stepGroup(lists, group.id, direction)
            return (
              <button
                type="button"
                className={iconButton}
                aria-label={label}
                data-tip={label}
                disabled={!next}
                onClick={() => setLists(next)}
              >
                {icon}
              </button>
            )
          }
          return section(
            group.id,
            group.name,
            <>
              <span
                className={grip}
                draggable
                data-tip={t.drag}
                onDragStart={(event) => state.start(event, { group: group.id })}
                onDragEnd={end}
              >
                <Icon.grip />
              </span>
              {renaming === group.id ? (
                <NameField
                  name={group.name}
                  onDone={(name) => {
                    setRenaming(undefined)
                    if (name) setLists(renameGroup(lists, group.id, name))
                  }}
                />
              ) : (
                <h2>{group.name}</h2>
              )}
              <span className={grow} />
              {step(-1, t.moveUp(group.name), <Icon.up />)}
              {step(1, t.moveDown(group.name), <Icon.dn />)}
              <GroupOptions
                group={group}
                onRename={() => setRenaming(group.id)}
                onRemove={() => setLists(removeGroup(lists, group.id))}
              />
            </>,
            gamesIn(
              group.id,
              group.games.map(gameOf),
              <li>
                <Popover
                  label={t.addTo(group.name)}
                  buttonClass={list ? addRow : addTile}
                  button={
                    <>
                      <Icon.add />
                      {t.add}
                    </>
                  }
                  side={!list}
                  width={340}
                >
                  {() => (
                    <AddGames
                      group={group}
                      lists={lists}
                      library={library.games}
                      onAdd={(game) => setLists(putGame(lists, game, group.id))}
                    />
                  )}
                </Popover>
              </li>
            )
          )
        })}
        {section(
          NOT_SET,
          strings.list.notSet,
          <>
            <h2>{strings.list.notSet}</h2>
            {notSet.length > 0 && <span className={muted}>{t.notSetNote(collectsNotSet)}</span>}
            <span className={grow} />
            {notSet.length > NOT_SET_SHOWN && (
              <button
                type="button"
                className={`${btn} ${btnSmall}`}
                aria-expanded={showAll}
                onClick={() => setShowAll(!showAll)}
              >
                {showAll ? t.showFewer : t.showAll(notSet.length)}
              </button>
            )}
          </>,
          gamesIn(NOT_SET, showAll ? notSet : notSet.slice(0, NOT_SET_SHOWN))
        )}
        {section(
          EXCLUDED,
          strings.list.excluded,
          <>
            <h2>{strings.list.excluded}</h2>
            {lists.exclude.length === 0 && <span className={muted}>{t.noneExcluded}</span>}
          </>,
          gamesIn(EXCLUDED, lists.exclude.map(gameOf))
        )}
      </div>
    </div>
  )
}
