// The Library (the design's App-Library): the sidebar, then the games under the chosen grouping,
// the drops received, or one game's page.
import type { SettingsView } from '@tdc/ipc-contract'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useSteam } from '../../live'
import { useLists, useNow } from '../data'
import { GamePage } from '../game/GamePage'
import type { PlatformChoice } from '../platform'
import { navigate, routeHref, type Route } from '../router'
import type { PlatformState } from '../sources'
import { useSteamActions } from '../steam/connect'
import { SteamImport } from '../steam/SteamImport'
import { buttonClass } from '../ui/button-class'
import { Icon, type IconName } from '../ui/Icon'
import { MenuItem, MenuLabel } from '../ui/menu'
import { Popover } from '../ui/Popover'
import { Segmented } from '../ui/Segmented'
import ui from '../ui/ui.module.css'
import { DropsGallery } from './DropsGallery'
import { Covers, GameTable, NextDay, SearchResults, type View } from './GamesView'
import { findGame } from './library'
import styles from './Library.module.css'
import { GROUPINGS, rowsOf, running, sectionsOf, type GameRow, type Grouping } from './model'
import { useCampaignTimes } from './queue'
import { usePlatformSearch } from './search'
import { Sidebar } from './Sidebar'
import { strings } from './strings'
import { useLibraryData } from './use-rows'

const t = strings

const VIEWS: readonly { id: View; icon: IconName }[] = [
  { id: 'covers', icon: 'layout' },
  { id: 'small', icon: 'grid' },
  { id: 'list', icon: 'menu' }
]

/** A choice kept on this computer; browser storage may be unavailable. */
function useStored<T extends string>(key: string, all: readonly T[]): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = window.localStorage.getItem(key)
      return all.find((v) => v === saved) ?? all[0]!
    } catch {
      return all[0]!
    }
  })
  const store = (next: T): void => {
    setValue(next)
    try {
      window.localStorage.setItem(key, next)
    } catch {
      // Remembered until the window closes.
    }
  }
  return [value, store]
}

export function LibraryPage(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
  route: Extract<Route, { page: 'library' }>
}): ReactNode {
  const { sources, settings, route } = props
  const { gameId } = route
  const now = useNow()
  const { lists } = useLists()
  const data = useLibraryData(sources)
  const times = useCampaignTimes(sources, settings)

  const [view, setView] = useStored<View>('tdc.library.view', ['covers', 'small', 'list'])
  const [grouping, setGrouping] = useStored<Grouping>('tdc.library.grouping', GROUPINGS)
  const [platform, setPlatform] = useState<PlatformChoice>('both')
  const [query, setQuery] = useState('')
  const [dropQuery, setDropQuery] = useState('')
  const [dropsBy, setDropsBy] = useState<'date' | 'game'>('date')
  const search = usePlatformSearch(query)
  const account = useSteam()?.account
  const steam = useSteamActions()
  const [importing, setImporting] = useState(false)
  // What was added from these results stays among them, showing its group, until the search ends.
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())

  const { games, seenByGame, received, watched } = data
  const from = { lists, seenByGame, received, watched, now }
  // The sidebar always covers both platforms; the page follows its platform filter.
  const all = rowsOf(games, from)
  const rows = platform === 'both' ? all : rowsOf(games, from, platform)
  const sections = useCallback(
    (list: readonly GameRow[]) => sectionsOf(list, grouping, lists, now),
    [grouping, lists, now]
  )
  const drops = useMemo(
    () => data.drops?.filter((d) => platform === 'both' || d.platform === platform),
    [data.drops, platform]
  )

  const game = gameId ? findGame(games, gameId, data.known) : undefined
  const gallery = !gameId && route.view === 'drops'
  const searching = !gallery && query.trim() !== ''
  // Found games already in the library are left to "In your library".
  const have = new Set(all.filter((r) => !added.has(r.key)).map((r) => r.key))
  const found = query.trim() ? search.found.filter((f) => !have.has(f.key)) : []

  const shownSections = sections(rows)
  const flat =
    grouping === 'ending'
      ? [...running(rows), ...rows.filter((r) => r.endsIn === undefined)]
      : shownSections.flatMap((s) => s.rows)

  return (
    <div className={styles['library']}>
      <Sidebar
        rows={all}
        sections={sections}
        lists={lists}
        grouping={grouping}
        query={query}
        onQuery={(next) => {
          setQuery(next)
          if (!next) setAdded(new Set())
          // A search from the gallery shows its games.
          if (next && gallery) navigate({ page: 'library' })
        }}
        found={found}
        added={added}
        selected={game?.key}
        home={!gameId}
        shortcut={!gallery}
      />
      {/* Keyed, so each game opens at its top. */}
      <div key={gameId ?? ''} className={styles['pane']} data-testid="library-pane">
        {gameId ? (
          <GamePage
            game={game}
            view={route.view}
            data={data}
            times={times}
            sources={sources}
            now={now}
          />
        ) : (
          <div className={styles['home']}>
            <div className={styles['toolbar']}>
              <Segmented
                label={t.show}
                options={[
                  { value: 'games', label: t.games },
                  { value: 'drops', label: t.drops }
                ]}
                value={gallery ? 'drops' : 'games'}
                onChange={(value) =>
                  navigate({ page: 'library', ...(value === 'drops' ? { view: value } : {}) })
                }
              />
              <Segmented<PlatformChoice>
                label={t.platform}
                options={[
                  { value: 'both', label: t.both },
                  { value: 'twitch', label: 'Twitch', mark: 'twitch' },
                  { value: 'kick', label: 'Kick', mark: 'kick' }
                ]}
                value={platform}
                onChange={setPlatform}
              />
              <span className={ui['grow']} />
              {gallery ? (
                <>
                  <label className={styles['dropSearch']}>
                    <Icon name="search" size={13} />
                    <input
                      type="search"
                      placeholder={t.searchDrops}
                      aria-label={t.searchDrops}
                      aria-keyshortcuts="Control+F"
                      value={dropQuery}
                      onChange={(event) => setDropQuery(event.target.value)}
                    />
                  </label>
                  <Segmented
                    label={t.sort}
                    options={[
                      { value: 'date', label: t.byDate },
                      { value: 'game', label: t.byGame }
                    ]}
                    value={dropsBy}
                    onChange={setDropsBy}
                  />
                </>
              ) : (
                <>
                  <Popover
                    label={t.groupButton(t.groupings[grouping].button)}
                    buttonClass={buttonClass()}
                    align="end"
                    width={200}
                    button={
                      <>
                        <Icon name="sort" size={13} />
                        {t.groupButton(t.groupings[grouping].button)}
                        <Icon name="down" size={13} />
                      </>
                    }
                  >
                    {(close) => (
                      <>
                        <MenuLabel>{t.groupBy}</MenuLabel>
                        {GROUPINGS.map((g) => (
                          <MenuItem
                            key={g}
                            checked={g === grouping}
                            onClick={() => {
                              setGrouping(g)
                              close()
                            }}
                          >
                            {t.groupings[g].menu}
                          </MenuItem>
                        ))}
                      </>
                    )}
                  </Popover>
                  <div
                    className={`${ui['seg']} ${styles['views']}`}
                    role="group"
                    aria-label={t.view}
                    data-keys="row"
                  >
                    {VIEWS.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        aria-pressed={view === v.id}
                        aria-label={t.views[v.id]}
                        title={t.views[v.id]}
                        onClick={() => setView(v.id)}
                      >
                        <Icon name={v.icon} size={14} />
                      </button>
                    ))}
                  </div>
                  <Popover
                    label={t.addGames}
                    buttonClass={buttonClass()}
                    align="end"
                    width={220}
                    button={
                      <>
                        <Icon name="plus" size={13} />
                        {t.addGames}
                        <Icon name="down" size={13} />
                      </>
                    }
                  >
                    {(close) => (
                      <>
                        <MenuItem
                          icon="search"
                          onClick={() => {
                            close()
                            document
                              .querySelector<HTMLInputElement>(`input[aria-label="${t.searchAll}"]`)
                              ?.focus()
                          }}
                        >
                          {t.searchPlatforms}
                        </MenuItem>
                        <MenuItem
                          icon="steam"
                          onClick={() => {
                            close()
                            if (account) setImporting(true)
                            else steam.connectToImport()
                          }}
                        >
                          {t.importSteam}
                        </MenuItem>
                      </>
                    )}
                  </Popover>
                  <a className={buttonClass()} href={routeHref({ page: 'priority' })}>
                    <Icon name="groups" size={13} />
                    {t.priorityGroups}
                  </a>
                </>
              )}
            </div>
            {gallery && <DropsGallery drops={drops} query={dropQuery} by={dropsBy} now={now} />}
            {searching && (
              <SearchResults
                rows={rows}
                query={query}
                found={found}
                added={added}
                onAdded={(key) => setAdded((was) => new Set(was).add(key))}
                asked={search.asked}
                searching={search.searching}
                failed={search.failed}
              />
            )}
            {!gallery && !searching && rows.length === 0 && (
              <p className={styles['note']}>
                {data.loading ? t.loading : all.length === 0 ? t.noGames : t.noGamesMatch}
              </p>
            )}
            {!gallery && !searching && rows.length > 0 && view !== 'list' && (
              <>
                {grouping === 'ending' && <NextDay rows={rows} times={times} now={now} />}
                <Covers
                  sections={shownSections.filter((s) => s.by.kind !== 'next24')}
                  lists={lists}
                  small={view === 'small'}
                />
              </>
            )}
            {!gallery && !searching && rows.length > 0 && view === 'list' && (
              <GameTable rows={flat} />
            )}
          </div>
        )}
      </div>
      {importing && <SteamImport sources={sources} onClose={() => setImporting(false)} />}
    </div>
  )
}
