// The list of games beside the Library and the game page (the design's App-Side): Home, search,
// three quick filters, and every game under the headings of the chosen grouping.
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { PLATFORM_INFO } from '../platform'
import { routeHref } from '../router'
import { Cover } from '../ui/Cover'
import { CountBadge } from '../ui/CountBadge'
import { Icon, type IconName } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import ui from '../ui/ui.module.css'
import { headingOf } from './headings'
import { passes, type GameRow, type Grouping, type QuickFilter, type Section } from './model'
import type { FoundGame } from './search'
import styles from './Sidebar.module.css'
import { strings } from './strings'
import type { Lists } from '../lists'

const t = strings

const QUICK: readonly { id: QuickFilter; label: string; icon: IconName }[] = [
  { id: 'running', label: t.filterRunning, icon: 'play' },
  { id: 'received', label: t.filterReceived, icon: 'gift' },
  { id: 'notLinked', label: t.filterNotLinked, icon: 'link' }
]

const Row = memo(function Row(props: { row: GameRow; current: boolean }): ReactNode {
  const { row, current } = props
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
  /** Ctrl+F comes here unless the page has a search of its own. */
  shortcut: boolean
}): ReactNode {
  const { rows, lists, grouping, query, found, selected } = props
  const [filter, setFilter] = useState<QuickFilter>()
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const q = query.trim().toLowerCase()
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
        <span className={styles['count']}>{count}</span>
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
        <label className={styles['search']}>
          <Icon name="search" size={13} />
          <input
            type="search"
            placeholder={t.search}
            aria-label={t.searchAll}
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
        {sections.map((s) => (
          <section key={s.key} aria-label={s.label}>
            {heading(s.key, s.label, s.rows.length)}
            {!collapsed.has(s.key) &&
              s.rows.map((r) => <Row key={r.key} row={r} current={r.key === selected} />)}
          </section>
        ))}
        {q && (
          <section aria-label={t.onBoth}>
            {heading('found', t.onBoth, found.length, true)}
            {!collapsed.has('found') &&
              found.map((f) => (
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
          </section>
        )}
      </div>
    </aside>
  )
}
