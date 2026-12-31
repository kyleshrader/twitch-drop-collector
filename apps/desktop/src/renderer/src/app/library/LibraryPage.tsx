// The Library (the design's App-Library): the sidebar, then the games under the chosen grouping,
// the drops received, or one game's page.
import type { SettingsView } from '@tdc/ipc-contract'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useLists, useNow, useStored } from '../data'
import { GamePage } from '../game/GamePage'
import { PLATFORM_INFO, type PlatformChoice } from '../platform'
import { navigate, routeHref, type Route } from '../router'
import type { PlatformState } from '../sources'
import { useSteamActions } from '../steam/connect'
import { buttonClass } from '../ui/button-class'
import { Icon, type IconName } from '../ui/Icon'
import { MenuItem, MenuLabel } from '../ui/menu'
import { Popover } from '../ui/Popover'
import { Segmented } from '../ui/Segmented'
import ui from '../ui/ui.module.css'
import { useGameContextMenu } from './context-menu'
import { DropsGallery } from './DropsGallery'
import { Covers, GameTable, LoadingCovers, NextDay, SearchResults, type View } from './GamesView'
import { findGame } from './library'
import styles from './Library.module.css'
import { GROUPINGS, rowsOf, running, sectionsOf, type GameRow, type Grouping } from './model'
import { NewGamesPage } from './NewGamesPage'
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

export function LibraryPage(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
  route: Extract<Route, { page: 'library' | 'newGames' }>
}): ReactNode {
  const { sources, settings, route } = props
  const newPage = route.page === 'newGames'
  const gameId = route.page === 'library' ? route.gameId : undefined
  const routeView = route.page === 'library' ? route.view : undefined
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
  const steam = useSteamActions()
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
  const contextMenu = useGameContextMenu(game?.name)
  const gallery = !gameId && routeView === 'drops'
  const searching = !gallery && query.trim() !== ''
  // Found games already in the library are left to "In your library".
  const have = new Set(all.filter((r) => !added.has(r.key)).map((r) => r.key))
  const found = query.trim()
    ? search.found.filter(
        (f) => !have.has(f.key) && (platform === 'both' || f.platforms.includes(platform))
      )
    : []

  const shownSections = sections(rows)
  const flat =
    grouping === 'ending'
      ? [...running(rows), ...rows.filter((r) => r.endsIn === undefined)]
      : shownSections.flatMap((s) => s.rows)

  const searchAll = (): void =>
    document.querySelector<HTMLInputElement>(`input[aria-label="${t.searchAll}"]`)?.focus()
  /** The games are the page: not the gallery, not a search. */
  const listing = !gallery && !searching
  const empty = listing && !data.loading && all.length === 0
  const nothingHere = listing && !data.loading && all.length > 0 && rows.length === 0
  const shown = listing && !data.loading && rows.length > 0

  return (
    <div className={styles['library']} onContextMenu={contextMenu}>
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
          if (next && (gallery || newPage)) navigate({ page: 'library' })
        }}
        found={found}
        added={added}
        selected={game?.key}
        home={!gameId && !newPage}
        newGames={newPage}
        loading={data.loading}
        searching={search.searching}
        failed={search.failed}
        shortcut={!gallery}
      />
      {/* Keyed, so each game opens at its top. */}
      <div
        key={newPage ? 'new' : (gameId ?? '')}
        className={styles['pane']}
        data-testid="library-pane"
      >
        {newPage ? (
          <NewGamesPage sources={sources} settings={settings} />
        ) : gameId ? (
          <GamePage
            game={game}
            view={routeView}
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
                            searchAll()
                          }}
                        >
                          {t.searchPlatforms}
                        </MenuItem>
                        <MenuItem
                          icon="steam"
                          onClick={() => {
                            close()
                            steam.connectToImport()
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
                onRetry={search.retry}
              />
            )}
            {listing && data.loading && <LoadingCovers small={view !== 'covers'} />}
            {empty && (
              <section className={styles['fresh']}>
                <h2>{t.noGames}</h2>
                <p>{t.noGamesText}</p>
                <div className={styles['freshButtons']}>
                  <button type="button" className={buttonClass()} onClick={searchAll}>
                    <Icon name="search" size={13} />
                    {t.searchPlatforms}
                  </button>
                  <button type="button" className={buttonClass()} onClick={steam.connectToImport}>
                    <Icon name="steam" size={13} />
                    {t.importSteam}
                  </button>
                </div>
              </section>
            )}
            {nothingHere && platform !== 'both' && (
              <div className={styles['none']}>
                <span>{t.noGamesOn(PLATFORM_INFO[platform].name)}</span>
                <button type="button" className={buttonClass()} onClick={() => setPlatform('both')}>
                  {t.showBoth}
                </button>
              </div>
            )}
            {shown && view !== 'list' && (
              <>
                {grouping === 'ending' && <NextDay rows={rows} times={times} now={now} />}
                <Covers
                  sections={shownSections.filter((s) => s.by.kind !== 'next24')}
                  lists={lists}
                  small={view === 'small'}
                  grouping={grouping}
                  now={now}
                />
              </>
            )}
            {shown && view === 'list' && <GameTable rows={flat} />}
          </div>
        )}
      </div>
    </div>
  )
}
