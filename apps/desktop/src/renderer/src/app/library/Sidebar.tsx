// The list of games beside the Library and the game page (the design's App-Side): Home, search,
// three quick filters, and every game under the headings of the chosen grouping.
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNewGames } from '../new-games'
import { PLATFORM_INFO, type Platform } from '../platform'
import { routeHref } from '../router'
import { Cover } from '../ui/Cover'
import { CountBadge } from '../ui/CountBadge'
import { Icon, type IconName } from '../ui/Icon'
import { Placeholder } from '../ui/Placeholder'
import { PlatformMark } from '../ui/PlatformMark'
import { Spinner } from '../ui/Spinner'
import ui from '../ui/ui.module.css'
import { headingOf } from './headings'
import { passes, type GameRow, type Grouping, type QuickFilter, type Section } from './model'
import type { FoundGame } from './search'
import styles from './Sidebar.module.css'
import { strings } from './strings'
import type { Lists } from '../lists'
import { Windowed } from './Windowed'

const t = strings

const QUICK: readonly { id: QuickFilter; label: string; icon: IconName }[] = [
  { id: 'running', label: t.filterRunning, icon: 'play' },
  { id: 'received', label: t.filterReceived, icon: 'gift' },
  { id: 'notLinked', label: t.filterNotLinked, icon: 'link' }
]

/** The placeholders' widths while the games load. */
const BONES = [62, 38, 70, 54, 46, 66, 40, 58, 50, 72, 44, 60]

const Row = memo(function Row(props: { row: GameRow; current: boolean; at: number }): ReactNode {
  const { row, current, at } = props
  const link = useRef<HTMLAnchorElement>(null)
  // A game opened from the page comes into view in the list.
  useEffect(() => {
    if (current) link.current?.scrollIntoView({ block: 'nearest' })
  }, [current])
  return (
    <a
      ref={link}
      className={styles['row']}
      href={routeHref({ page: 'library', gameId: row.game.id })}
      aria-current={current ? 'page' : undefined}
      data-at={at}
      data-game={row.name}
    >
      <Cover
        game={row.name}
        url={row.game.boxArtUrl}
        width={20}
        height={27}
        radius={2}
        letterSize={12}
      />
      <span className={`${ui['grow']} ${ui['cut']}`} title={row.name}>
        {row.name}
      </span>
      {row.badges.map((b) => (
        <CountBadge key={b.platform} platform={b.platform} count={b.seen} running={b.running > 0} />
      ))}
    </a>
  )
})

export function Sidebar(props: {
  /** The headings and games, before the quick filters. */
  sections: (rows: readonly GameRow[]) => Section[]
  rows: readonly GameRow[]
  lists: Lists
  grouping: Grouping
  query: string
  onQuery: (query: string) => void
  found: readonly FoundGame[]
  /** Added from this search: they stay with the found ones. */
  added: ReadonlySet<string>
  /** The game whose page is open. */
  selected: string | undefined
  home: boolean
  /** The New games page is open. */
  newGames: boolean
  loading: boolean
  searching: boolean
  /** The platforms that couldn't be searched. */
  failed: readonly Platform[]
  /** Ctrl+F comes here unless the page has a search of its own. */
  shortcut: boolean
}): ReactNode {
  const { rows, lists, grouping, query, found, selected, searching, failed } = props
  const where = t.onBoth
  const [filter, setFilter] = useState<QuickFilter>()
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const q = query.trim().toLowerCase()
  const { toSort } = useNewGames()
  const kept = rows.filter((r) => passes(r, filter))
  const sections = q
    ? [
        {
          key: 'mine',
          label: t.inLibrary,
          rows: kept.filter((r) => !props.added.has(r.key) && r.name.toLowerCase().includes(q))
        }
      ]
    : props.sections(kept).map((s) => ({ key: s.key, label: headingOf(s.by, lists), rows: s.rows }))
  const shownSections = sections.filter((s) => s.rows.length > 0)
  const toggle = (key: string): void => {
    const next = new Set(collapsed)
    if (!next.delete(key)) next.add(key)
    setCollapsed(next)
  }
  const heading = (key: string, label: string, count: number, tall = false): ReactNode => {
    const shut = collapsed.has(key)
    return (
      <button
        type="button"
        className={`${styles['heading']} ${tall ? styles['tall'] : ''}`}
        aria-expanded={!shut}
        onClick={() => toggle(key)}
      >
        <Icon name={shut ? 'right' : 'down'} size={11} />
        <span className={ui['cut']}>{label}</span>
        {key === 'found' && searching && <Spinner size={12} />}
        {(key !== 'found' || count > 0) && <span className={styles['count']}>{count}</span>}
      </button>
    )
  }
  return (
    <aside className={styles['side']} aria-label={t.sidebar}>
      <div className={styles['top']}>
        <a
          className={styles['home']}
          href={routeHref({ page: 'library' })}
          aria-current={props.home ? 'page' : undefined}
        >
          <Icon name="home" />
          {t.home}
        </a>
        <a
          className={`${styles['home']} ${styles['newGames']}`}
          href="#/library/new"
          aria-current={props.newGames ? 'page' : undefined}
        >
          <Icon name="spark" />
          <span className={ui['grow']}>{t.newGames}</span>
          {toSort.length > 0 && (
            <span className={styles['toSort']} aria-label={t.toSort(toSort.length)}>
              <span className={ui['caps']}>{toSort.length}</span>
            </span>
          )}
        </a>
        <label className={styles['search']}>
          <Icon name="search" size={13} />
          <input
            type="search"
            placeholder={t.search}
            aria-label={t.searchAll}
            title={t.searchTip}
            aria-keyshortcuts={props.shortcut ? 'Control+F' : undefined}
            value={query}
            onChange={(event) => props.onQuery(event.target.value)}
          />
        </label>
        <div className={styles['quick']}>
          {QUICK.map((f) => (
            <button
              key={f.id}
              type="button"
              className={ui['iconButton']}
              aria-pressed={filter === f.id}
              aria-label={f.label}
              title={f.label}
              onClick={() => setFilter(filter === f.id ? undefined : f.id)}
            >
              <Icon name={f.icon} />
            </button>
          ))}
          <span className={ui['grow']} />
          <span className={styles['grouping']}>{t.groupings[grouping].side}</span>
        </div>
      </div>
      <div className={styles['scroll']} data-keys="list">
        {props.loading && (
          <div className={styles['bones']} aria-busy="true" aria-label={t.loading}>
            {BONES.map((width, i) => (
              <div key={i} className={styles['bone']}>
                <Placeholder width={20} height={27} radius={2} />
                <Placeholder width={`${width}%`} height={10} />
              </div>
            ))}
          </div>
        )}
        {!props.loading && !q && rows.length === 0 && <p className={styles['none']}>{t.noGames}</p>}
        {shownSections.map((s) => {
          const current = s.rows.findIndex((r) => r.key === selected)
          return (
            <section key={s.key} aria-label={s.label}>
              {heading(s.key, s.label, s.rows.length)}
              {!collapsed.has(s.key) && (
                <Windowed items={s.rows} keep={current < 0 ? undefined : current}>
                  {(r, at) => <Row key={r.key} row={r} current={r.key === selected} at={at} />}
                </Windowed>
              )}
            </section>
          )
        })}
        {q && (
          <section aria-label={where}>
            {heading('found', where, found.length, true)}
            {!collapsed.has('found') && (
              <>
                {failed.map((p) => (
                  <div key={p} className={styles['failed']} role="status">
                    <PlatformMark platform={p} decorative />
                    {t.searchFailed(PLATFORM_INFO[p].name)}
                  </div>
                ))}
                {!searching && failed.length === 0 && found.length === 0 && (
                  <p className={styles['noMatch']}>{t.noMatch}</p>
                )}
                {found.map((f) => (
                  <div key={f.key} className={styles['found']}>
                    <Cover
                      game={f.name}
                      url={f.boxArtUrl}
                      width={20}
                      height={27}
                      radius={2}
                      letterSize={12}
                    />
                    <span className={`${ui['grow']} ${ui['cut']}`} title={f.name}>
                      {f.name}
                    </span>
                    {f.platforms.map((p) => (
                      <span key={p} title={t.onPlatformMark(PLATFORM_INFO[p].name)}>
                        <PlatformMark platform={p} />
                      </span>
                    ))}
                  </div>
                ))}
              </>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}
