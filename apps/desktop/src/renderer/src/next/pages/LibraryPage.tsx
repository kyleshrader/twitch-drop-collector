// The Library: every game on both platforms under the user's priority groups, searchable, and
// every claimed drop as a gallery. Games and their grouping come from library.ts.
import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { MIN_SEARCH, useCollected, useGameSearch, useLists, useNow } from '../data'
import games from '../Games.module.css'
import { icons } from '../icons'
import { EXCLUDED, isCollectedOn, placeOf, ranksOf } from '../lists'
import { Cover, PlatformName, PlatformPicker, Popover, Segmented } from '../parts'
import { placeName } from '../place-name'
import { type PlatformChoice } from '../platform'
import { navigate, routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import { Gallery } from './Gallery'
import { GamePage } from './GamePage'
import {
  applyFilters,
  breakdown,
  findGame,
  FILTERS,
  gameFromName,
  groupGames,
  platformsOf,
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
const {
  page,
  bar,
  shelf,
  shelfHead,
  count,
  wall,
  tile,
  coverButton,
  text,
  name: nameClass,
  lineRow,
  platforms,
  dim
} = games
const { search, btn, iconButton, menuItem, check, popHeading, separator, coverFill, empty, muted } =
  ui

const summaryOf = (g: LibraryGame): string => {
  const { counts, unlisted } = breakdown(g)
  return t.breakdown(g.seen, counts, unlisted)
}

function Shelf(props: {
  label: string
  note?: string
  items: readonly LibraryGame[]
  collecting: ReadonlySet<string>
  excluded?: boolean
  now: number
}): ReactNode {
  const { label, note, items, collecting, excluded = false, now } = props
  return (
    <section className={shelf} aria-label={label}>
      <div className={shelfHead}>
        <h2>{label}</h2>
        <span className={count}>{note ?? t.games(items.length)}</span>
      </div>
      <ul className={wall} data-keys="grid">
        {items.map((g) => (
          <li key={g.id} className={`${tile} ${excluded ? dim : ''}`}>
            <a
              className={coverButton}
              href={routeHref({ page: 'library', gameId: g.id })}
              aria-label={g.name}
            >
              <Cover game={g.name} url={g.boxArtUrl} size={coverFill} />
            </a>
            <div className={text} title={g.seen > 0 ? summaryOf(g) : undefined}>
              <span className={nameClass}>{g.name}</span>
              <span className={lineRow}>{stateText(tileState(g, collecting.has(g.key)), now)}</span>
              <span className={platforms}>
                {platformsOf(g).map((p) => (
                  <PlatformName key={p} platform={p} />
                ))}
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
  view: 'drops' | undefined
}): ReactNode {
  const { sources, settings, gameId, view = 'campaigns' } = props
  const now = useNow()
  const { lists } = useLists()
  const library = useLibrary(sources)
  const drops = useCollected(sources, view === 'drops')
  const [sorting, setSorting] = useState<Sorting>('list')
  const [filters, setFilters] = useState<ReadonlySet<Filter>>(new Set())
  const [platform, setPlatform] = useState<PlatformChoice>('both')
  const [query, setQuery] = useState('')
  // Twitch's games for the search, less the ones already in the Library.
  const twitch = useGameSearch(gameId ? '' : query)

  if (gameId) {
    return (
      <GamePage
        game={findGame(library.games, gameId, library.known)}
        view={view}
        drops={drops}
        sources={sources}
        settings={settings}
        now={now}
      />
    )
  }

  const q = query.trim().toLowerCase()
  const inView = library.games.filter(
    (g) => platform === 'both' || (g.on[platform] && isCollectedOn(lists, g.name, platform))
  )
  const place = (game: string): string => placeOf(lists, game)
  const ranks = ranksOf(lists)
  const shown = applyFilters(
    inView.filter((g) => !q || g.name.toLowerCase().includes(q)),
    filters,
    place,
    now
  )
  const shelves = groupGames(
    shown,
    sorting,
    { groups: lists.groups.map((g) => g.id), placeOf: place, rank: (key) => ranks.get(key) },
    now
  )
  const have = new Set(library.games.map((g) => g.key))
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
  const idOf = new Map(library.games.map((g) => [g.key, g.id]))
  const searched = q.length >= MIN_SEARCH && platform !== 'kick'

  return (
    <div className={page}>
      <div className={bar}>
        <h1>{t.label}</h1>
        {view === 'campaigns' && (
          <>
            <label className={search}>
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
              onSort={setSorting}
              filters={filters}
              onFilters={setFilters}
            />
          </>
        )}
        <Segmented
          label={t.viewLabel}
          options={(['campaigns', 'drops'] as const).map((value) => ({
            value,
            label: t.views[value]
          }))}
          value={view}
          onChange={(value) =>
            navigate({ page: 'library', ...(value === 'drops' ? { view: value } : {}) })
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
          gameIdOf={(name) => idOf.get(gameKey(name))}
          now={now}
        />
      )}
      {view === 'campaigns' && (
        <>
          {shelves.map((group) => (
            <Shelf
              key={group.key}
              label={label(group.key)}
              items={group.games}
              collecting={library.collecting}
              excluded={group.key === EXCLUDED}
              now={now}
            />
          ))}
          {found.length > 0 && (
            <Shelf
              label={t.onTwitch}
              note={t.onTwitchNote}
              items={found}
              collecting={library.collecting}
              now={now}
            />
          )}
          {searched && twitch.searching && found.length === 0 && (
            <p className={muted}>{t.searching}</p>
          )}
          {searched && twitch.failed && <p className={muted}>{t.searchFailed}</p>}
          {shelves.length === 0 && found.length === 0 && !(searched && twitch.searching) && (
            <p className={empty}>{t.noMatch}</p>
          )}
        </>
      )}
    </div>
  )
}
