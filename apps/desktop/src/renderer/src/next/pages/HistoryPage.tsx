// History (docs/new-ui/history.md): what the app did on this computer on both platforms, newest
// first, by day: claims, watching, new campaigns and how campaigns ended. Views narrow the list to
// one of these; beside it are the range's totals, and its games, which filter by game. Main builds
// the timelines; sums and groups are in history.ts.
import { useQuery } from '@tanstack/react-query'
import { gameKey } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { useStoredFlag } from '../data'
import { fullDate } from '../format'
import games from '../Games.module.css'
import { icons } from '../icons'
import { ChannelLink, Cover, PlatformName, PlatformPicker, Segmented, Truncated } from '../parts'
import { CALLS, PLATFORMS, type Platform, type PlatformChoice } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import {
  byDay,
  daysAgo,
  gameOf,
  HISTORY_FILTERS,
  HISTORY_RANGES,
  inScope,
  mergeHistory,
  totalsOf,
  visibleEntries,
  type HistoryFilter,
  type HistoryRange,
  type HistoryRow,
  type HistoryTotals
} from './history'
import styles from './History.module.css'

const t = strings.history
const Icon = icons
const { split, splitMain, panel, bar } = games
const {
  day,
  dayHead,
  dayDate,
  entry,
  entryCover,
  badge,
  entryText,
  entryTitle,
  entrySub,
  entryOn,
  entryTime,
  gameLink,
  rangeSelect,
  asideHead,
  table,
  watched,
  gameRow,
  gameRowText,
  gameRowHead,
  gameBar,
  barTwitch,
  barKick,
  startMarker,
  emptyBox
} = styles
const { search, btn, btnSmall, ghost, muted, selectable, grow } = ui

/** How many entries show before "Show more". */
const PAGE = 120
/** How many games the side list shows before "Show all". */
const GAMES_SHOWN = 8
const RANGE_KEY = 'tdc.next.history.range'

const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'long' })
const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' })
const DATE_YEAR = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'long',
  year: 'numeric'
})
const time = (iso: string): string => TIME.format(new Date(iso))

function storedRange(): HistoryRange {
  try {
    const saved = window.localStorage.getItem(RANGE_KEY)
    return HISTORY_RANGES.find((r) => r === saved) ?? '30d'
  } catch {
    return '30d'
  }
}

/** "Today", "Yesterday" or "Monday" with the date beside it, or "Monday, 3 November". */
function dayLabel(start: number, now: number): { name: string; date?: string } {
  const ago = daysAgo(start, now)
  const sameYear = new Date(start).getFullYear() === new Date(now).getFullYear()
  const date = (sameYear ? DATE : DATE_YEAR).format(new Date(start))
  const weekday = WEEKDAY.format(new Date(start))
  if (ago === 0) return { name: t.today, date }
  if (ago === 1) return { name: t.yesterday, date }
  if (ago < 7) return { name: weekday, date }
  return { name: `${weekday}, ${date}` }
}

const gameHref = (game: string): string => routeHref({ page: 'library', gameId: `name:${game}` })

const APP_ICONS = { paused: Icon.pause, resumed: Icon.play, updated: Icon.update } as const

function titleOf(e: HistoryRow): ReactNode {
  switch (e.kind) {
    case 'claim':
      return <Truncated text={t.claimed(e.rewards.join(', ') || e.drop)} selectable />
    case 'watch':
      return (
        <>
          {t.watched(e.minutes)} {t.on}{' '}
          <ChannelLink
            platform={e.platforms[0] ?? 'twitch'}
            login={e.channelLogin}
            name={e.channelName}
          />
        </>
      )
    case 'ended':
      return <Truncated text={t.ended[e.outcome](e.campaign)} selectable />
    case 'started':
      return <Truncated text={t.started(e.campaign)} selectable />
    case 'list':
      return `${e.game} ${t.list[e.list]}`
    case 'linked':
      return `${t.linked} ${e.game}`
    case 'app':
      return e.event === 'updated' ? t.app.updated(e.version ?? '', e.from) : t.app[e.event]
    case 'newGame':
      return t.newGame
    case 'new':
      return <Truncated text={t.newCampaigns(e.campaigns.map((c) => c.name))} selectable />
  }
}

/** What follows the game's name under the title. */
function detailsOf(e: HistoryRow): string[] {
  switch (e.kind) {
    case 'claim':
    case 'watch':
      return e.campaign ? [e.campaign] : []
    case 'ended':
      return [
        t.endedDrops(e.claimed, e.total),
        ...(e.outcome === 'notEarnable' ? [t.notEarnable] : []),
        ...(e.watchedMinutes >= 1 ? [t.watchedFor(e.watchedMinutes)] : [])
      ]
    case 'newGame':
      return e.campaigns.map((c) => c.name)
    case 'new':
      return e.campaigns.length > 1 ? e.campaigns.map((c) => c.name) : []
    default:
      return []
  }
}

function Entry(props: { e: HistoryRow; art: ReadonlyMap<string, string> }): ReactNode {
  const { e, art } = props
  const game = gameOf(e)
  const AppIcon = e.kind === 'app' ? APP_ICONS[e.event] : undefined
  const details = detailsOf(e)
  // A list change or a linked account names its game in the title.
  const named = e.kind === 'list' || e.kind === 'linked'
  return (
    <li
      className={entry}
      data-testid="history-entry"
      data-kind={e.kind}
      data-outcome={e.kind === 'ended' ? e.outcome : undefined}
    >
      {game !== undefined ? (
        <a href={gameHref(game)} aria-label={strings.upNext.openGame(game)}>
          <Cover game={game} url={art.get(gameKey(game))} size={entryCover} />
        </a>
      ) : (
        <span className={badge} aria-hidden="true">
          {AppIcon && <AppIcon />}
        </span>
      )}
      <div className={entryText}>
        <div className={entryTitle}>{titleOf(e)}</div>
        {game !== undefined && !named && (
          <div className={`${entrySub} ${selectable}`}>
            <a className={gameLink} href={gameHref(game)}>
              {game}
            </a>
            {details.map((d) => `, ${d}`).join('')}
            {e.kind === 'claim' && e.fromTwitch && (
              <span data-tip={t.fromTwitchTip}>{` (${t.fromTwitch})`}</span>
            )}
          </div>
        )}
      </div>
      <span className={entryOn}>
        {e.platforms.map((p) => (
          <PlatformName key={p} platform={p} />
        ))}
      </span>
      <time className={entryTime} dateTime={e.at} data-tip={fullDate(e.at)}>
        {time(e.at)}
      </time>
    </li>
  )
}

const TOTALS: readonly {
  key: keyof typeof t.stats
  value: (totals: HistoryTotals) => string
}[] = [
  { key: 'drops', value: (x) => x.drops.toLocaleString() },
  { key: 'watched', value: (x) => t.hours(x.minutes) },
  { key: 'completed', value: (x) => x.completed.toLocaleString() },
  { key: 'missed', value: (x) => x.missed.toLocaleString() }
]

function Totals(props: {
  on: Readonly<Record<Platform, HistoryTotals>>
  both: HistoryTotals
}): ReactNode {
  return (
    <table className={table}>
      <thead>
        <tr>
          <td />
          {PLATFORMS.map((p) => (
            <th key={p} scope="col">
              <PlatformName platform={p} />
            </th>
          ))}
          <th scope="col">{strings.platforms.both}</th>
        </tr>
      </thead>
      <tbody>
        {TOTALS.map(({ key, value }) => (
          <tr key={key}>
            <th scope="row">{t.stats[key]}</th>
            {PLATFORMS.map((p) => (
              <td key={p}>{value(props.on[p])}</td>
            ))}
            <td>{value(props.both)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function HistoryPage(props: { sources: readonly PlatformState[]; now: number }): ReactNode {
  const { sources, now } = props
  const read = (platform: Platform) => ({
    queryKey: ['history', platform],
    queryFn: CALLS[platform].history,
    refetchInterval: 30_000
  })
  const twitch = useQuery(read('twitch'))
  const kick = useQuery(read('kick'))
  const [range, setRangeState] = useState<HistoryRange>(storedRange)
  const [filter, setFilterState] = useState<HistoryFilter>('all')
  const [platform, setPlatformState] = useState<PlatformChoice>('both')
  const [text, setTextState] = useState('')
  const [game, setGameState] = useState<string>()
  const [limit, setLimit] = useState(PAGE)
  const [allGames, setAllGames] = useStoredFlag('tdc.next.history.allGames')
  // Any change to what's shown starts the list from the top again.
  const reset =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value)
      setLimit(PAGE)
    }
  const setRange = reset((value: HistoryRange) => {
    setRangeState(value)
    try {
      window.localStorage.setItem(RANGE_KEY, value)
    } catch {
      // Remembered until the window closes.
    }
  })
  const setFilter = reset(setFilterState)
  const setPlatform = reset(setPlatformState)
  const setText = reset(setTextState)
  const setGame = reset(setGameState)

  const art = new Map<string, string>()
  for (const { miner } of sources) {
    for (const [name, known] of Object.entries(miner?.games ?? {})) {
      const key = gameKey(name)
      if (known.boxArtUrl && !art.has(key)) art.set(key, known.boxArtUrl)
    }
    for (const c of miner?.campaigns ?? []) {
      const key = gameKey(c.game)
      if (c.boxArtUrl && !art.has(key)) art.set(key, c.boxArtUrl)
    }
  }

  const loading = twitch.isLoading || kick.isLoading
  const all = mergeHistory({
    twitch: twitch.data?.entries ?? [],
    kick: kick.data?.entries ?? []
  })
  const entries = all.filter((e) => platform === 'both' || e.platforms.includes(platform))
  const query = { range, filter, text, game, now }
  const shown = visibleEntries(entries, query)
  const days = byDay(shown.slice(0, limit))
  const narrowed = text !== '' || game !== undefined
  const filtered = filter !== 'all' || narrowed
  // The totals compare the platforms, so they ignore the platform picked for the list. The game
  // picked in the list of games narrows the totals but not that list.
  const totalsFor = (entry: readonly HistoryRow[]) => ({
    on: {
      twitch: totalsOf(entry.filter((e) => e.platforms.includes('twitch'))),
      kick: totalsOf(entry.filter((e) => e.platforms.includes('kick')))
    },
    both: totalsOf(entry)
  })
  const totals = totalsFor(inScope(all, query))
  const byGame = totalsFor(inScope(all, { range, text, now }))
  const watchedGames = byGame.both.games.filter((g) => g.minutes >= 1)
  const minutesOn = (p: Platform, name: string): number =>
    byGame.on[p].games.find((g) => gameKey(g.game) === gameKey(name))?.minutes ?? 0
  const most = Math.max(1, watchedGames[0]?.minutes ?? 0)
  // The very first entry is on screen: say that's where the history starts.
  const startsShown = range === 'all' && !filtered && shown.length <= limit
  const running = (twitch.data?.runningAtStart ?? 0) + (kick.data?.runningAtStart ?? 0)

  return (
    <div className={split}>
      <div className={splitMain}>
        <div className={bar}>
          <h1>{t.heading}</h1>
          <label className={search}>
            <Icon.search />
            <input
              type="search"
              placeholder={t.search}
              aria-label={t.search}
              aria-keyshortcuts="Control+F"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <PlatformPicker value={platform} onChange={setPlatform} />
          <Segmented
            label={t.filterLabel}
            options={HISTORY_FILTERS.map((value) => ({ value, label: t.filters[value] }))}
            value={filter}
            onChange={setFilter}
          />
        </div>

        {loading && <p className={muted}>{t.loading}</p>}
        {(twitch.isError || kick.isError) && <p role="alert">{t.failed}</p>}
        {!loading && shown.length === 0 && (
          <div className={emptyBox}>
            <span>{all.length === 0 ? t.empty : narrowed ? t.noMatch : t.noneInRange[filter]}</span>
            {filtered && all.length > 0 && (
              <button
                type="button"
                className={`${btn} ${btnSmall}`}
                onClick={() => {
                  setFilter('all')
                  setText('')
                  setGame(undefined)
                }}
              >
                {t.clearFilters}
              </button>
            )}
          </div>
        )}
        {days.map((d) => {
          const label = dayLabel(d.start, now)
          return (
            <section key={d.start} className={day} aria-label={label.name}>
              <div className={dayHead}>
                <h2>{label.name}</h2>
                {label.date && <span className={dayDate}>{label.date}</span>}
              </div>
              <ol>
                {d.entries.map((e) => (
                  <Entry key={`${e.platforms.join()}:${e.id}`} e={e} art={art} />
                ))}
              </ol>
            </section>
          )
        })}
        {shown.length > limit && (
          <div>
            <button type="button" className={btn} onClick={() => setLimit(limit + PAGE)}>
              {t.showMore(Math.min(PAGE, shown.length - limit))}
            </button>
          </div>
        )}
        {startsShown && all.length > 0 && <div className={startMarker}>{t.starts(running)}</div>}
      </div>

      <aside className={panel} aria-label={t.totals}>
        <div className={asideHead}>
          <h2>{t.totals}</h2>
          <select
            className={rangeSelect}
            aria-label={t.rangeLabel}
            value={range}
            onChange={(event) => setRange(event.target.value as HistoryRange)}
          >
            {HISTORY_RANGES.map((value) => (
              <option key={value} value={value}>
                {t.ranges[value]}
              </option>
            ))}
          </select>
        </div>
        <Totals {...totals} />
        {watchedGames.length > 0 && (
          <section className={watched} aria-label={t.games}>
            <h2>{t.games}</h2>
            <div data-keys="list">
              {(allGames ? watchedGames : watchedGames.slice(0, GAMES_SHOWN)).map((g) => {
                const on = game !== undefined && gameKey(game) === gameKey(g.game)
                return (
                  <button
                    key={g.game}
                    type="button"
                    className={gameRow}
                    aria-pressed={on}
                    title={on ? t.allGames : t.onlyGame(g.game)}
                    onClick={() => setGame(on ? undefined : g.game)}
                  >
                    <Cover game={g.game} url={art.get(gameKey(g.game))} size={entryCover} />
                    <span className={gameRowText}>
                      <span className={gameRowHead}>
                        <span className={grow}>{g.game}</span>
                        <span className={muted}>{t.hours(g.minutes)}</span>
                      </span>
                      <span className={gameBar}>
                        {PLATFORMS.map((p) => {
                          const minutes = minutesOn(p, g.game)
                          return (
                            minutes > 0 && (
                              <i
                                key={p}
                                className={p === 'kick' ? barKick : barTwitch}
                                style={{ width: `${(minutes / most) * 100}%` }}
                              />
                            )
                          )
                        })}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
            {watchedGames.length > GAMES_SHOWN && (
              <button
                type="button"
                className={`${btn} ${btnSmall} ${ghost}`}
                onClick={() => setAllGames(!allGames)}
              >
                {allGames ? t.showFewerGames : t.showAllGames(watchedGames.length)}
              </button>
            )}
          </section>
        )}
      </aside>
    </div>
  )
}
