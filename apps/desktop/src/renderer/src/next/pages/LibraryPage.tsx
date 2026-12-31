// The Library: every game on both platforms in a list beside the page, under the user's priority
// groups (or another sort), searchable. The page shows covers, one game, or every claimed drop as a
// gallery. Games and their grouping come from library.ts.
import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { MIN_SEARCH, useCollected, useGameSearch, useLists, useNow } from '../data'
import games from '../Games.module.css'
import { icons } from '../icons'
import { EXCLUDED, isCollectedOn, placeOf, ranksOf } from '../lists'
import { Cover, PlatformMarks, PlatformPicker, Popover, Segmented } from '../parts'
import { placeName } from '../place-name'
import { type PlatformChoice } from '../platform'
import { navigate, routeHref, type Route } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import { Gallery } from './Gallery'
import { GamePage } from './GamePage'
import styles from './Library.module.css'
import {
  activeOn,
  applyFilters,
  breakdown,
  findGame,
  FILTERS,
  gameFromName,
  groupGames,
  SORTINGS,
  tileState,
  type Filter,
  type LibraryGame,
  type Sorting
} from './library'
import { stateText } from './state-text'
import { useLibrary } from './use-library'

const t = strings.library
const Icon = icons
const { bar, shelf, shelfHead, count, tile, coverButton, dim } = games
const {
  library,
  side,
  sideTop,
  sideSearch,
  sideList,
  sideNote,
  allGames,
  group: groupClass,
  groupHead,
  groupToggle,
  groupLink,
  number,
  row,
  rowCover,
  rowName,
  rowNow,
  quiet,
  pane,
  home,
  covers,
  tileText,
  tileName,
  tileState: tileStateClass,
  showAll
} = styles
const { search, btn, iconButton, menuItem, check, popHeading, separator, coverFill, empty, muted } =
  ui

/** How many covers a group shows before "Show all". */
const COVERS = 24
const COLLAPSED_KEY = 'tdc.next.library.collapsed'

/** The collapsed groups in the list, remembered; Excluded starts collapsed. */
function useCollapsed(): [ReadonlySet<string>, (key: string) => void] {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(COLLAPSED_KEY) ?? 'null')
      if (Array.isArray(saved)) return new Set(saved.filter((k) => typeof k === 'string'))
    } catch {
      // Starts as new.
    }
    return new Set([EXCLUDED])
  })
  const toggle = (key: string): void => {
    const next = new Set(collapsed)
    if (!next.delete(key)) next.add(key)
    setCollapsed(next)
    try {
      window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]))
    } catch {
      // Remembered until the window closes.
    }
  }
  return [collapsed, toggle]
}

const summaryOf = (g: LibraryGame): string => {
  const { counts, unlisted } = breakdown(g)
  return t.breakdown(g.seen, counts, unlisted)
}

type InView = Pick<Extract<Route, { page: 'library' }>, 'view'>

/** A game in the list: bright with marks when it has active drops, quiet without. */
function Row(props: {
  game: LibraryGame
  current: boolean
  collecting: boolean
  inView: InView
}): ReactNode {
  const { game: g, current, collecting, inView } = props
  const active = activeOn(g)
  const link = useRef<HTMLAnchorElement>(null)
  // A game opened from its cover, or found by a link, comes into view in the list.
  useEffect(() => {
    if (current) link.current?.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <li>
      <a
        ref={link}
        className={`${row} ${active.length === 0 ? quiet : ''}`}
        href={routeHref({ page: 'library', gameId: g.id, ...inView })}
        aria-label={g.name}
        aria-current={current ? 'page' : undefined}
        title={g.seen > 0 ? `${g.name}\n${summaryOf(g)}` : g.name}
      >
        <Cover game={g.name} url={g.boxArtUrl} size={rowCover} />
        <span className={rowName}>{g.name}</span>
        {collecting && <span className={rowNow}>{t.now}</span>}
        <PlatformMarks platforms={active} />
      </a>
    </li>
  )
}

/** A heading in the list: the arrow collapses it; its name shows just its games. */
function Group(props: {
  label: string
  href: string
  current: boolean
  items: readonly LibraryGame[]
  collapsed: boolean
  onToggle: () => void
  children: ReactNode
}): ReactNode {
  const { label, href, current, items, collapsed, onToggle, children } = props
  const listId = useId()
  return (
    <section className={groupClass} aria-label={label}>
      <div className={groupHead}>
        <button
          type="button"
          className={groupToggle}
          aria-expanded={!collapsed}
          aria-controls={listId}
          aria-label={collapsed ? t.expandGroup(label) : t.collapseGroup(label)}
          onClick={onToggle}
        >
          <Icon.down />
        </button>
        <a className={groupLink} href={href} aria-current={current ? 'page' : undefined}>
          <span>{label}</span>
          <span className={number}>{items.length}</span>
        </a>
      </div>
      <ul id={listId} hidden={collapsed}>
        {!collapsed && children}
      </ul>
    </section>
  )
}

function Shelf(props: {
  label: string
  note?: string
  items: readonly LibraryGame[]
  collecting: ReadonlySet<string>
  excluded?: boolean
  /** Where all of its games are, when only the first show here. */
  more?: string | undefined
  now: number
}): ReactNode {
  const { label, note, items, collecting, excluded = false, more, now } = props
  const cut = more !== undefined && items.length > COVERS
  return (
    <section className={shelf} aria-label={label}>
      <div className={shelfHead}>
        <h2>{label}</h2>
        <span className={count}>{note ?? t.games(items.length)}</span>
        {cut && (
          <a className={showAll} href={more}>
            {t.showAll(items.length)}
          </a>
        )}
      </div>
      <ul className={covers} data-keys="grid">
        {(cut ? items.slice(0, COVERS) : items).map((g) => (
          <li key={g.id} className={`${tile} ${excluded ? dim : ''}`}>
            <a
              className={coverButton}
              href={routeHref({ page: 'library', gameId: g.id })}
              aria-label={g.name}
            >
              <Cover game={g.name} url={g.boxArtUrl} size={coverFill} />
            </a>
            <div className={tileText} title={g.seen > 0 ? `${g.name}\n${summaryOf(g)}` : g.name}>
              <span className={tileName}>{g.name}</span>
              <span className={tileStateClass}>
                <span>{stateText(tileState(g, collecting.has(g.key)), now)}</span>
                <PlatformMarks platforms={activeOn(g)} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SortAndFilter(props: {
  sorting: Sorting
  onSort: (sorting: Sorting) => void
  filters: ReadonlySet<Filter>
  onFilters: (filters: ReadonlySet<Filter>) => void
}): ReactNode {
  const { sorting, onSort, filters, onFilters } = props
  return (
    <Popover
      label={t.sortLabel}
      buttonClass={iconButton}
      button={<Icon.filter />}
      tip={t.sortLabel}
      align="end"
      width={290}
    >
      {(close) => (
        <>
          <div role="radiogroup" aria-label={t.sortLabel}>
            {SORTINGS.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={sorting === s}
                className={menuItem}
                onClick={() => {
                  onSort(s)
                  close()
                }}
              >
                <span className={check}>{sorting === s && <Icon.check />}</span>
                {t.sortings[s]}
              </button>
            ))}
          </div>
          <hr className={separator} />
          <div className={popHeading}>{t.filters}</div>
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="checkbox"
              aria-checked={filters.has(f)}
              className={menuItem}
              onClick={() => {
                const next = new Set(filters)
                if (!next.delete(f)) next.add(f)
                onFilters(next)
              }}
            >
              <span className={check}>{filters.has(f) && <Icon.check />}</span>
              {t.filterNames[f]}
            </button>
          ))}
        </>
      )}
    </Popover>
  )
}

export function LibraryPage(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
  gameId: string | undefined
  /** Show only this heading's games. */
  group: string | undefined
  view: 'drops' | undefined
}): ReactNode {
  const { sources, settings, gameId, group: shownGroup, view = 'campaigns' } = props
  const now = useNow()
  const { lists } = useLists()
  const { games: all, known, collecting } = useLibrary(sources)
  const drops = useCollected(sources, view === 'drops')
  const [sorting, setSorting] = useState<Sorting>('list')
  const [filters, setFilters] = useState<ReadonlySet<Filter>>(new Set())
  const [platform, setPlatform] = useState<PlatformChoice>('both')
  const [query, setQuery] = useState('')
  const [collapsed, toggleCollapsed] = useCollapsed()
  // Twitch's games for the search, less the ones already in the Library.
  const twitch = useGameSearch(query)

  const inView: InView = view === 'drops' ? { view } : {}
  const q = query.trim().toLowerCase()
  const inPlatform = all.filter(
    (g) => platform === 'both' || (g.on[platform] && isCollectedOn(lists, g.name, platform))
  )
  const place = (game: string): string => placeOf(lists, game)
  const ranks = ranksOf(lists)
  const shown = applyFilters(
    inPlatform.filter((g) => !q || g.name.toLowerCase().includes(q)),
    filters,
    place,
    now
  )
  const groups = groupGames(
    shown,
    sorting,
    { groups: lists.groups.map((g) => g.id), placeOf: place, rank: (key) => ranks.get(key) },
    now
  )
  const have = new Set(all.map((g) => g.key))
  const found =
    platform === 'kick'
      ? []
      : twitch.results
          .filter((r) => !have.has(gameKey(r.name)))
          .map(({ name, ...info }) =>
            gameFromName(name, { twitch: new Map([[gameKey(name), info]]) })
          )
  const headings: Readonly<Record<string, string>> = t.headings
  const label = (key: string): string =>
    sorting === 'list' ? placeName(lists, key) : (headings[key] ?? key)
  const idOf = new Map(all.map((g) => [g.key, g.id]))
  const searched = q.length >= MIN_SEARCH && platform !== 'kick'
  const selected = gameId ? findGame(all, gameId, known) : undefined
  const shelves = shownGroup ? groups.filter((g) => g.key === shownGroup) : groups
  const nothing = found.length === 0 && !(searched && twitch.searching)
  // The gallery follows the list: its search and filters, or one heading's games.
  const narrowed = q !== '' || filters.size > 0 || shownGroup !== undefined
  const galleryGames = narrowed
    ? new Set(shelves.flatMap((g) => g.games.map((x) => x.key)))
    : undefined
  const rows = (items: readonly LibraryGame[]): ReactNode =>
    items.map((g) => (
      <Row
        key={g.id}
        game={g}
        current={selected?.key === g.key}
        collecting={collecting.has(g.key)}
        inView={inView}
      />
    ))

  return (
    <div className={library}>
      <nav className={side} aria-label={t.list}>
        <div className={sideTop}>
          <label className={`${search} ${sideSearch}`}>
            <Icon.search />
            <input
              type="search"
              placeholder={t.search}
              aria-label={t.search}
              aria-keyshortcuts="Control+F"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <SortAndFilter
            sorting={sorting}
            onSort={(next) => {
              setSorting(next)
              // The headings change with the sort.
              if (shownGroup) navigate({ page: 'library', ...inView })
            }}
            filters={filters}
            onFilters={setFilters}
          />
        </div>
        <div className={sideList} data-keys="list">
          <a
            className={allGames}
            href={routeHref({ page: 'library', ...inView })}
            aria-current={gameId || shownGroup ? undefined : 'page'}
          >
            <span>{t.allGames}</span>
            <span className={number}>{shown.length}</span>
          </a>
          {groups.map((g) => (
            <Group
              key={g.key}
              label={label(g.key)}
              href={routeHref({ page: 'library', group: g.key, ...inView })}
              current={!gameId && shownGroup === g.key}
              items={g.games}
              // A search shows what it found, in collapsed groups too.
              collapsed={q === '' && collapsed.has(g.key)}
              onToggle={() => toggleCollapsed(g.key)}
            >
              {rows(g.games)}
            </Group>
          ))}
          {found.length > 0 && (
            <section className={groupClass} aria-label={t.onTwitch}>
              <div className={groupHead}>
                <span className={groupLink}>{t.onTwitch}</span>
              </div>
              <ul>{rows(found)}</ul>
            </section>
          )}
          {searched && twitch.searching && found.length === 0 && (
            <p className={sideNote}>{t.searching}</p>
          )}
          {searched && twitch.failed && <p className={sideNote}>{t.searchFailed}</p>}
          {groups.length === 0 && nothing && <p className={sideNote}>{t.noMatch}</p>}
        </div>
      </nav>
      {/* Keyed, so each game and heading opens at its top. */}
      <div key={gameId ?? shownGroup ?? ''} className={pane} data-testid="library-pane">
        {gameId ? (
          <GamePage
            game={selected}
            view={view}
            drops={drops}
            sources={sources}
            settings={settings}
            now={now}
          />
        ) : (
          <div className={home}>
            <div className={bar}>
              <h1>{t.label}</h1>
              <Segmented
                label={t.viewLabel}
                options={(['campaigns', 'drops'] as const).map((value) => ({
                  value,
                  label: t.views[value]
                }))}
                value={view}
                onChange={(value) =>
                  navigate({
                    page: 'library',
                    ...(shownGroup ? { group: shownGroup } : {}),
                    ...(value === 'drops' ? { view: value } : {})
                  })
                }
              />
              <PlatformPicker value={platform} onChange={setPlatform} />
              <a className={btn} href={routeHref({ page: 'priority' })}>
                {strings.priority.edit}
              </a>
            </div>
            {view === 'drops' && (
              <Gallery
                drops={drops?.filter((d) => platform === 'both' || d.platform === platform)}
                {...(galleryGames ? { games: galleryGames } : {})}
                gameIdOf={(name) => idOf.get(gameKey(name))}
                now={now}
              />
            )}
            {view === 'campaigns' && (
              <>
                {shelves.map((g) => (
                  <Shelf
                    key={g.key}
                    label={label(g.key)}
                    items={g.games}
                    collecting={collecting}
                    excluded={g.key === EXCLUDED}
                    more={shownGroup ? undefined : routeHref({ page: 'library', group: g.key })}
                    now={now}
                  />
                ))}
                {!shownGroup && found.length > 0 && (
                  <Shelf
                    label={t.onTwitch}
                    note={t.onTwitchNote}
                    items={found}
                    collecting={collecting}
                    now={now}
                  />
                )}
                {searched && twitch.searching && found.length === 0 && (
                  <p className={muted}>{t.searching}</p>
                )}
                {shelves.length === 0 && (nothing || shownGroup) && (
                  <p className={empty}>{t.noMatch}</p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
