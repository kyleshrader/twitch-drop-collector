// The History page (the design's App-History): totals and the chart, filters, the list by day and
// time per game. Platform and range change all of them; kind and search only the list. Each of the
// three parts has its own loading, empty and failed state.
import { useQuery } from '@tanstack/react-query'
import { gameKey } from '@tdc/ipc-contract'
import {
  memo,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode
} from 'react'
import { useNow, usePastCampaigns, useStored } from '../data'
import { count, timeWatched } from '../format'
import { CALLS, PLATFORMS, type Platform, type PlatformChoice } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { Cover } from '../ui/Cover'
import { DropPicture } from '../ui/DropPicture'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Placeholder } from '../ui/Placeholder'
import { PlatformMark } from '../ui/PlatformMark'
import { Segmented } from '../ui/Segmented'
import { Spinner } from '../ui/Spinner'
import { searchText, show, type Shown } from './entries'
import styles from './History.module.css'
import { mergeHistory } from './merge'
import {
  addDays,
  barsOf,
  daysOf,
  KINDS,
  midnight,
  onlyPlatform,
  RANGES,
  takeDays,
  timePerGame,
  totalsOf,
  unitOf,
  watchedOf,
  type Bar,
  type Kind,
  type Range,
  type Unit
} from './model'
import { strings } from './strings'

const t = strings

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const DATE = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' })
const DATE_YEAR = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric'
})
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short' })
const MONTH_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' })

/** How many entries are drawn at first, and added as the end of the list comes near. */
const PAGE = 100
/** How long adding them may take before the list says so. */
const SLOW_MS = 500
/** How many games Time per game shows before it asks. */
const GAMES = 12

/** Widths of the placeholder chart's bars and rows, as drawn. */
const BONE_BARS = [38, 62, 50, 28, 70, 44, 56, 34, 66, 48, 74, 40, 58, 52]
const BONE_ROWS = [46, 58, 38, 52, 44, 60, 36, 50].map((title, i) => ({
  title: `${title}%`,
  sub: `${[30, 24, 34, 22][i % 4]}%`
}))

const hours = (minutes: number): string => (minutes < 1 ? t.noHours : timeWatched(minutes))

function barWhen(bar: Bar, unit: Unit, today: number): string {
  if (unit === 'month') return MONTH_YEAR.format(bar.from)
  if (unit === 'week') return t.weekOf(SHORT.format(bar.from))
  return bar.from === today ? t.today : SHORT.format(bar.from)
}

/** The date under a bar, for the bars that have one. */
function barTick(bars: readonly Bar[], i: number, range: Range, today: number): string {
  const bar = bars[i]!
  const fromEnd = bars.length - 1 - i
  if (range === '7d') return bar.from === today ? t.today : SHORT.format(bar.from)
  if (range === '30d') return fromEnd % 7 === 0 ? SHORT.format(bar.from) : ''
  if (range === '90d') return i % 2 === 0 ? SHORT.format(bar.from) : ''
  return fromEnd % Math.ceil(bars.length / 14) === 0 ? MONTH.format(bar.from) : ''
}

function Chart(props: {
  bars: readonly Bar[]
  range: Range
  choice: PlatformChoice
  /** A history from one platform: its bars all go up and use the full height. */
  only: Platform | undefined
  today: number
}): ReactNode {
  const { bars, range, choice, only, today } = props
  const [over, setOver] = useState<number>()
  const unit = unitOf(range)
  const at = over !== undefined && over < bars.length ? over : bars.length - 1
  const shown = bars[at]
  const platforms = only ? [only] : PLATFORMS.filter((p) => choice === 'both' || choice === p)
  // Both sides share one scale, whichever platform is picked.
  const scaled = only ? [only] : PLATFORMS
  const top = Math.max(1, ...bars.flatMap((b) => scaled.map((p) => b.minutes[p])))
  const height = (bar: Bar, p: Platform): string =>
    `${platforms.includes(p) ? (bar.minutes[p] / top) * 96 : 0}%`
  const label = (b: Bar): string =>
    only
      ? t.barLabelOne(barWhen(b, unit, today), hours(b.minutes[only]))
      : t.barLabel(barWhen(b, unit, today), hours(b.minutes.twitch), hours(b.minutes.kick))
  return (
    <div className={styles['chart']}>
      <div className={`${styles['row']} ${styles['tip']}`}>
        <span className={`${styles['strong']} ${styles['tipDay']}`}>
          {shown && barWhen(shown, unit, today)}
        </span>
        {shown &&
          platforms.map((p) => (
            <span key={p} className={`${styles['row']} ${styles['num']} ${styles['tipValue']}`}>
              <PlatformMark platform={p} />
              {hours(shown.minutes[p])}
            </span>
          ))}
        <span className={styles['grow']} />
        <span className={styles['muted']}>{t.hoursWatched(t.unit[unit])}</span>
      </div>
      <div className={styles['bars']} data-keys="row" onMouseLeave={() => setOver(undefined)}>
        {bars.map((b, i) => (
          <button
            key={b.from}
            type="button"
            className={`${styles['bar']} ${i === at ? styles['on'] : ''}`}
            aria-label={label(b)}
            onMouseEnter={() => setOver(i)}
            onFocus={() => setOver(i)}
          >
            <span className={styles['up']}>
              <span
                className={`${styles['fill']} ${styles[only ?? 'twitch']}`}
                style={{ height: height(b, only ?? 'twitch') }}
              />
            </span>
            <span className={styles['zero']} />
            {!only && (
              <span className={styles['down']}>
                <span
                  className={`${styles['fill']} ${styles['kick']}`}
                  style={{ height: height(b, 'kick') }}
                />
              </span>
            )}
          </button>
        ))}
      </div>
      <div className={`${styles['row']} ${styles['num']} ${styles['muted']} ${styles['axis']}`}>
        {bars.map((b, i) => (
          <span key={b.from} className={styles['tick']}>
            <span>{barTick(bars, i, range, today)}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

/** A part that couldn't be read, with a way to read it again. */
function Failed(props: { text: string; onRetry: () => void }): ReactNode {
  return (
    <div className={`${styles['row']} ${styles['failed']}`} role="status">
      <Icon name="circleX" className={styles['error']} />
      <span>{props.text}</span>
      <Button onClick={props.onRetry}>{t.tryAgain}</Button>
    </div>
  )
}

function ChartBones(): ReactNode {
  return (
    <div className={styles['chart']} aria-busy="true">
      <div className={styles['boneTip']}>
        <Placeholder width={180} height={12} />
      </div>
      <div className={styles['boneBars']}>
        {BONE_BARS.map((h, i) => (
          <span key={i} style={{ height: `${h}%` }}>
            <Placeholder width="100%" height="100%" radius={3} />
          </span>
        ))}
      </div>
      <div className={styles['axis']} />
    </div>
  )
}

function ListBones(): ReactNode {
  return (
    <section aria-busy="true">
      <div className={styles['boneHead']}>
        <Placeholder width={120} height={13} />
      </div>
      <div className={`${styles['card']} ${styles['entries']}`}>
        {BONE_ROWS.map((r, i) => (
          <div key={i} className={`${styles['row']} ${styles['entry']}`}>
            <Placeholder width={36} height={36} />
            <div className={`${styles['grow']} ${styles['boneLines']}`}>
              <Placeholder width={r.title} height={11} />
              <Placeholder width={r.sub} height={9} />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function GameBones(): ReactNode {
  return (
    <div className={`${styles['card']} ${styles['gameList']}`} aria-busy="true">
      {BONE_ROWS.map((_, i) => (
        <div key={i} className={`${styles['row']} ${styles['game']}`}>
          <Placeholder width={28} height={37} />
          <div className={`${styles['grow']} ${styles['boneLines']}`}>
            <Placeholder width="100%" height={11} />
            <Placeholder width="100%" height={7} />
          </div>
        </div>
      ))}
    </div>
  )
}

const Entry = memo(function Entry(props: { e: Shown }): ReactNode {
  const { e } = props
  return (
    <div className={`${styles['row']} ${styles['entry']}`} data-testid="history-entry">
      {e.picture ? (
        <DropPicture name={e.title} imageUrl={e.picture} state="waiting" size={36} />
      ) : (
        <span className={styles['mark']} aria-hidden="true">
          <Icon name={e.icon} className={styles[e.tone === 'muted' ? 'quiet' : e.tone]} />
        </span>
      )}
      <div className={styles['grow']}>
        <div className={`${styles['cut']} ${styles['name']}`} title={e.title}>
          {e.title}
        </div>
        <div className={`${styles['row']} ${styles['sub']}`}>
          {e.platform && <PlatformMark platform={e.platform} />}
          <span className={styles['cut']} title={e.sub}>
            {e.sub}
          </span>
        </div>
      </div>
      <time className={`${styles['num']} ${styles['muted']} ${styles['time']}`} dateTime={e.row.at}>
        {TIME.format(new Date(e.row.at))}
      </time>
    </div>
  )
})

function dayHead(start: number, today: number): { label: string; date: string } {
  const year = new Date(start).getFullYear() === new Date(today).getFullYear()
  const label =
    start === today ? t.today : start === addDays(today, -1) ? t.yesterday : WEEKDAY.format(start)
  return { label, date: (year ? DATE : DATE_YEAR).format(start) }
}

/** True once something has been pending for a while. */
function useSlow(pending: boolean): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [pending])
  return pending && slow
}

/** Draws more of the list as its end comes near. */
function More(props: { onNear: () => void }): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  const near = useRef(props.onNear)
  useEffect(() => {
    near.current = props.onNear
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && near.current(),
      { root: el.closest('main'), rootMargin: '600px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return <div ref={ref} />
}

export function HistoryPage(props: { sources: readonly PlatformState[] }): ReactNode {
  const { sources } = props
  const now = useNow()
  const read = (platform: Platform) => ({
    queryKey: ['history', platform],
    queryFn: CALLS[platform].history,
    refetchInterval: 30_000
  })
  const twitch = useQuery(read('twitch'))
  const kick = useQuery(read('kick'))
  const past = usePastCampaigns()
  const [picked, setPicked] = useState<PlatformChoice>('both')
  const [range, setRange] = useStored<Range>('tdc.next.history.range', RANGES, '30d')
  const rangeDays = range === 'all' ? undefined : Number.parseInt(range, 10)
  const [kind, setKind] = useState<Kind>('all')
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [allGames, setAllGames] = useState(false)
  const [adding, startAdding] = useTransition()
  const slow = useSlow(adding)
  // Typing stays quick while a long history is searched.
  const query = useDeferredValue(text)

  const rows = useMemo(
    () => mergeHistory({ twitch: twitch.data?.entries ?? [], kick: kick.data?.entries ?? [] }),
    [twitch.data, kick.data]
  )
  const watched = useMemo(() => watchedOf(rows), [rows])
  const only = useMemo(() => onlyPlatform(rows), [rows])
  // With one platform there is no platform filter, so nothing may stay picked.
  const choice = only ? 'both' : picked
  const campaigns = sources.flatMap((s) => s.miner?.campaigns ?? [])
  const dropCounts = new Map([...past, ...campaigns].map((c) => [c.id, c.drops.length]))
  const countsKey = [...dropCounts].join()
  const items = useMemo(
    () => rows.map((row) => show(row, (id) => dropCounts.get(id))),
    // The counts are a new map on every render; their content says when they changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, countsKey]
  )
  const today = midnight(now)
  const days = useMemo(
    () => daysOf(items, { range, choice, kind, text: query, now: today }, searchText),
    [items, range, choice, kind, query, today]
  )
  const total = days.reduce((sum, d) => sum + d.items.length, 0)

  const art = new Map<string, string>()
  const know = (name: string, url: string | undefined): void => {
    if (url && !art.has(gameKey(name))) art.set(gameKey(name), url)
  }
  for (const { miner } of sources) {
    for (const [name, known] of Object.entries(miner?.games ?? {})) know(name, known.boxArtUrl)
  }
  for (const c of [...campaigns, ...past]) know(c.game, c.boxArtUrl)

  // Rows are newest first, so the last one is the oldest.
  const oldest = rows.length > 0 ? Date.parse(rows[rows.length - 1]!.at) : Infinity
  const first = Math.min(
    oldest,
    ...[twitch.data?.startedAt, kick.data?.startedAt].flatMap((at) =>
      at === undefined ? [] : [Date.parse(at)]
    )
  )
  const totals = useMemo(
    () => totalsOf(rows, watched, range, choice, today),
    [rows, watched, range, choice, today]
  )
  const bars = useMemo(
    () => barsOf(range, watched, Number.isFinite(first) ? first : undefined, today),
    [range, watched, first, today]
  )
  const games = useMemo(
    () => timePerGame(watched, range, choice, today),
    [watched, range, choice, today]
  )
  const shownGames = allGames ? games : games.slice(0, GAMES)
  const most = Math.max(
    1,
    ...games.flatMap((g) => (only ? [g.minutes[only]] : [g.minutes.twitch, g.minutes.kick]))
  )
  const loading = twitch.isLoading || kick.isLoading
  // A refresh that fails keeps what was read before.
  const failed = !loading && ((twitch.isError && !twitch.data) || (kick.isError && !kick.data))
  const retry = (): void => {
    void twitch.refetch()
    void kick.refetch()
  }

  // Any change to what's shown starts the list from the top again.
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T): void => {
      set(value)
      setLimit(PAGE)
    }

  return (
    <div className={styles['page']} data-testid="history-page">
      <section className={`${styles['card']} ${styles['summary']}`} aria-label={t.ranges[range]}>
        <div className={`${styles['num']} ${styles['totals']}`}>
          {(
            [
              ['drops', count(totals.drops)],
              ['watched', hours(totals.minutes)],
              ['completed', count(totals.completed)],
              ['missed', count(totals.missed)]
            ] as const
          ).map(([key, value]) => (
            <div key={key} className={`${styles['row']} ${styles['total']}`}>
              <span className={`${styles['muted']} ${styles['grow']}`}>{t.totals[key]}</span>
              {loading ? (
                <Placeholder width={58} height={15} />
              ) : (
                <span className={`${styles['strong']} ${styles['figure']}`}>
                  {failed ? t.unknown : value}
                </span>
              )}
            </div>
          ))}
        </div>
        {loading ? (
          <ChartBones />
        ) : failed || watched.length === 0 ? (
          <div className={`${styles['row']} ${styles['chartNote']}`}>
            {failed ? (
              <Failed text={t.chartFailed} onRetry={retry} />
            ) : (
              <span className={styles['muted']}>{t.noWatched}</span>
            )}
          </div>
        ) : (
          <Chart key={range} bars={bars} range={range} choice={choice} only={only} today={today} />
        )}
      </section>

      <div className={styles['filters']}>
        {!only && (
          <Segmented
            label={t.platformLabel}
            options={[
              { value: 'both', label: t.both },
              { value: 'twitch', label: 'Twitch', mark: 'twitch' },
              { value: 'kick', label: 'Kick', mark: 'kick' }
            ]}
            value={choice}
            onChange={change(setPicked)}
          />
        )}
        <Segmented
          label={t.rangeLabel}
          options={RANGES.map((value) => ({ value, label: t.ranges[value] }))}
          value={range}
          onChange={change(setRange)}
        />
        <Segmented
          label={t.kindLabel}
          options={KINDS.map((value) => ({ value, label: t.kinds[value] }))}
          value={kind}
          onChange={change(setKind)}
        />
        <label className={styles['search']}>
          <Icon name="search" size={13} />
          <input
            type="search"
            placeholder={t.searchPlaceholder}
            aria-label={t.search}
            aria-keyshortcuts="Control+F"
            value={text}
            onChange={(event) => change(setText)(event.target.value)}
          />
        </label>
      </div>

      <div className={styles['columns']}>
        <div className={styles['list']}>
          {loading ? (
            <ListBones />
          ) : failed ? (
            <div className={styles['note']}>
              <Failed text={t.listFailed} onRetry={retry} />
            </div>
          ) : rows.length === 0 ? (
            <div className={styles['note']}>{t.noHistory}</div>
          ) : (
            <>
              {takeDays(days, limit).map((day) => {
                const head = dayHead(day.start, today)
                return (
                  <section
                    key={day.start}
                    className={styles['day']}
                    style={{ containIntrinsicSize: `auto ${day.items.length * 48 + 31}px` }}
                  >
                    <div className={`${styles['row']} ${styles['dayHead']}`}>
                      <h2>{head.label}</h2>
                      <span className={`${styles['muted']} ${styles['small']}`}>{head.date}</span>
                      <span className={styles['grow']} />
                      <span className={`${styles['muted']} ${styles['small']}`}>
                        {t.dayDrops(day.drops)}
                      </span>
                    </div>
                    <div className={`${styles['card']} ${styles['entries']}`}>
                      {day.items.map((e) => (
                        <Entry key={e.key} e={e} />
                      ))}
                    </div>
                  </section>
                )
              })}
              {total === 0 && <div className={styles['line']}>{t.none}</div>}
              {slow && (
                <div className={`${styles['row']} ${styles['foot']}`} role="status">
                  <Spinner />
                  {t.older}
                </div>
              )}
              {total > 0 && total <= limit && (
                <div className={`${styles['row']} ${styles['foot']}`}>
                  {rangeDays === undefined ? t.end(DATE_YEAR.format(first)) : t.endRange(rangeDays)}
                </div>
              )}
              {/* A new one for each hundred, so one that's still near asks again. */}
              {total > limit && (
                <More key={limit} onNear={() => startAdding(() => setLimit(limit + PAGE))} />
              )}
            </>
          )}
        </div>

        <aside className={styles['games']} aria-label={t.timePerGame}>
          <div className={`${styles['row']} ${styles['gamesHead']}`}>
            <h2>{t.timePerGame}</h2>
          </div>
          {loading ? (
            <GameBones />
          ) : failed ? (
            <div className={styles['note']}>
              <Failed text={t.timesFailed} onRetry={retry} />
            </div>
          ) : games.length === 0 ? (
            <div className={styles['note']}>
              {rangeDays === undefined ? t.noTime : t.noTimeRange(rangeDays)}
            </div>
          ) : (
            <div className={`${styles['card']} ${styles['gameList']}`} data-keys="list">
              {shownGames.map((g) => (
                <a
                  key={g.game}
                  className={styles['game']}
                  href={routeHref({ page: 'library', gameId: `name:${g.game}` })}
                >
                  <Cover
                    game={g.game}
                    url={art.get(gameKey(g.game))}
                    width={28}
                    height={37}
                    letterSize={16}
                  />
                  {only ? (
                    <div className={styles['grow']}>
                      <div className={`${styles['row']} ${styles['num']} ${styles['soloTop']}`}>
                        <span className={`${styles['cut']} ${styles['soloName']}`} title={g.game}>
                          {g.game}
                        </span>
                        <span className={styles['soloTime']}>{sideText(g.minutes[only])}</span>
                      </div>
                      <div className={styles['solo']}>
                        <span
                          className={styles[only]}
                          style={{ width: `${(g.minutes[only] / most) * 100}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className={styles['grow']}>
                      <div className={`${styles['row']} ${styles['num']} ${styles['gameTop']}`}>
                        <span className={styles['side']}>
                          {choice !== 'kick' && sideText(g.minutes.twitch)}
                        </span>
                        <span className={`${styles['cut']} ${styles['gameName']}`} title={g.game}>
                          {g.game}
                        </span>
                        <span className={`${styles['side']} ${styles['right']}`}>
                          {choice !== 'twitch' && sideText(g.minutes.kick)}
                        </span>
                      </div>
                      <div className={styles['gameBars']}>
                        {PLATFORMS.map((p) => (
                          <span key={p} className={styles['track']}>
                            <span style={{ width: `${(g.minutes[p] / most) * 100}%` }} />
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </a>
              ))}
              {shownGames.length < games.length && (
                <Button
                  variant="ghost"
                  className={styles['moreGames']}
                  onClick={() => setAllGames(true)}
                >
                  {t.moreGames(games.length - shownGames.length)}
                </Button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

const sideText = (minutes: number): string => (minutes < 1 ? '–' : timeWatched(minutes))
