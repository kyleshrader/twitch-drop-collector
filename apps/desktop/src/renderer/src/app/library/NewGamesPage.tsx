// New games (the design's App-New): each game Twitch or Kick has had a first campaign for this
// week, sorted into a group with one press. A sorted row shrinks where it is, so nothing else moves.
import { gameKey, type SettingsView } from '@tdc/ipc-contract'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode
} from 'react'
import { useLists, useNow } from '../data'
import { EXCLUDED, NOT_SET, placeOf, putGames, type Place } from '../lists'
import { useNewGames, type NewGame } from '../new-games'
import { PLATFORM_INFO, PLATFORMS, type PlatformChoice } from '../platform'
import { routeHref } from '../router'
import type { PlatformState } from '../sources'
import { buttonClass } from '../ui/button-class'
import { Cover } from '../ui/Cover'
import { DropArt } from '../ui/DropArt'
import { useGameMenu } from '../ui/game-menu'
import { groupOptions } from '../ui/group-options'
import { Icon } from '../ui/Icon'
import { LookUpButtons } from '../ui/LookUp'
import { useSteamMatch } from '../ui/steam-match'
import { useMessage } from '../ui/message-store'
import { NotLinkedTag } from '../ui/NotLinkedTag'
import { PlatformMark } from '../ui/PlatformMark'
import ui from '../ui/ui.module.css'
import { barText, campaignLine, dayOf, doneText, firstEnd, unsortGames } from './new-page'
import styles from './NewGames.module.css'
import { strings } from './strings'
import { useLibrary } from './use-library'

const t = strings.newPage

/** Narrower than this, rows are one line each. */
const COMPACT = 900
/** Group buttons on a row; the rest are in "…". */
const MAX_GROUPS = 3
const MAX_GROUPS_COMPACT = 2

type Sort = 'newest' | 'ending'

interface Choice {
  place: Place
  label: string
  /** Said aloud and in the tooltip. */
  name: string
  key: string
  group: boolean
}

function choicesOf(groups: readonly { id: string; name: string }[], most: number): Choice[] {
  const own = groups.slice(0, most).map((g, i) => ({
    place: g.id,
    label: g.name,
    name: g.name,
    key: String(i + 1),
    group: true
  }))
  return [
    ...own,
    { place: NOT_SET, label: t.notSet, name: t.leaveNotSet, key: '0', group: false },
    { place: EXCLUDED, label: t.exclude, name: t.exclude, key: 'X', group: false }
  ]
}

function Choices(props: {
  label: string
  choices: readonly Choice[]
  compact: boolean
  onPick: (place: Place) => void
}): ReactNode {
  const { compact } = props
  return (
    <div className={`${ui['seg']} ${styles['choices']}`} role="group" aria-label={props.label}>
      {props.choices.map((c) => (
        <button
          key={c.place}
          type="button"
          className={c.group ? styles['toGroup'] : undefined}
          title={t.keyed(c.name, c.key)}
          aria-label={c.name}
          onClick={() => props.onPick(c.place)}
        >
          {c.place === EXCLUDED && <Icon name="ban" size={14} />}
          {!(compact && c.place === EXCLUDED) && <span className={ui['cut']}>{c.label}</span>}
        </button>
      ))}
    </div>
  )
}

interface RowProps {
  game: NewGame
  cover: string | undefined
  href: string
  now: number
}

function Art(props: { game: string; url: string | undefined; size: 'row' | 'small' | 'line' }) {
  const [width, height, letterSize, letterPadding] =
    props.size === 'row'
      ? [51, 68, 26, '5px 8px']
      : props.size === 'small'
        ? [32, 43, 16, '3px 5px']
        : [21, 28, 12, '2px 3px']
  return (
    <Cover
      game={props.game}
      url={props.url}
      width={width as number}
      height={height as number}
      radius={3}
      letterSize={letterSize as number}
      letterPadding={letterPadding as string}
    />
  )
}

/** Steam's one line about the game, only when View on Steam shows, so it can't be another's. */
function About(props: { game: string }): ReactNode {
  const match = useSteamMatch(props.game)
  if (match?.result !== 'exact' || !match.description) return null
  return <div className={styles['about']}>{match.description}</div>
}

function Campaigns(props: { game: NewGame; now: number }): ReactNode {
  const { game, now } = props
  // The pictures' column is as wide as the game's fullest campaign.
  const most = Math.max(0, ...game.campaigns.map((c) => Math.min(4, c.drops.length)))
  return (
    <div className={styles['camps']}>
      {game.campaigns.map((c) => {
        const line = campaignLine(c, now)
        return (
          <div key={`${c.platform}:${c.id}`} className={styles['camp']}>
            <PlatformMark platform={c.platform} />
            <span className={styles['pics']} style={{ width: Math.max(0, most * 33 - 3) }}>
              {c.drops.slice(0, 4).map((d) => (
                <span key={d.id} className={styles['pic']} title={d.name}>
                  <DropArt url={d.imageUrl} />
                </span>
              ))}
            </span>
            <span className={styles['campText']}>
              <span className={styles['campName']}>
                <span className={ui['cut']} title={c.name}>
                  {c.name}
                </span>
                {!c.linked && !c.linkUnknown && !c.badgesEmotes && (
                  <NotLinkedTag game={game.game} platform={c.platform} url={c.linkUrl} />
                )}
              </span>
              <span className={styles['campSub']}>
                {line.summary}, <span className={line.soon ? styles['soon'] : ''}>{line.end}</span>
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

function Summary(props: { game: NewGame; now: number }): ReactNode {
  const { campaigns } = props.game
  if (campaigns.length === 0) return null
  const lines = campaigns.map((c) => ({ c, line: campaignLine(c, props.now) }))
  const first = [...lines].sort((a, b) => a.c.endsAt.localeCompare(b.c.endsAt))[0]!.line
  const unlinked = campaigns.some((c) => !c.linked && !c.linkUnknown && !c.badgesEmotes)
  return (
    <div className={styles['sum']}>
      {unlinked && (
        <span role="img" aria-label={t.notLinked} title={t.notLinked} className={styles['unlink']}>
          <Icon name="unlink" size={13} />
        </span>
      )}
      <span className={ui['cut']}>
        {campaigns.length > 1 ? t.campaigns(campaigns.length) : first.summary},{' '}
        <span className={lines.some((l) => l.line.soon) ? styles['soon'] : ''}>{first.end}</span>
      </span>
    </div>
  )
}

function Name(props: { game: string; href: string }): ReactNode {
  return (
    <a className={`${styles['name']} ${ui['cut']}`} href={props.href} title={props.game}>
      {props.game}
    </a>
  )
}

function OpenRow(
  props: RowProps & {
    compact: boolean
    selected: boolean
    choices: readonly Choice[]
    more: boolean
    onTick: (range: boolean) => void
    onPick: (place: Place) => void
    onMenu: (button: HTMLElement) => void
  }
): ReactNode {
  const { game, compact, selected } = props
  // Ctrl or Shift with a click on the row itself ticks it.
  const click = (event: MouseEvent): void => {
    if ((event.target as Element).closest('a, button, input')) return
    if (event.ctrlKey || event.metaKey || event.shiftKey) props.onTick(event.shiftKey)
  }
  const check = (
    <input
      type="checkbox"
      className={styles['check']}
      aria-label={t.select(game.game)}
      checked={selected}
      onChange={(event) => props.onTick((event.nativeEvent as unknown as MouseEvent).shiftKey)}
    />
  )
  const choices = (
    <Choices
      label={t.sortGame(game.game)}
      choices={props.choices}
      compact={compact}
      onPick={props.onPick}
    />
  )
  const menu = (label: string, title?: string): ReactNode => (
    <button
      type="button"
      className={ui['iconButton']}
      aria-label={label}
      title={title}
      aria-haspopup="dialog"
      onClick={(event) => props.onMenu(event.currentTarget)}
    >
      <Icon name="dots" stroke={3} />
    </button>
  )
  return (
    <article
      className={`${compact ? styles['small'] : styles['row']} ${selected ? styles['picked'] : ''}`}
      data-id={gameKey(game.game)}
      aria-label={game.game}
      onClick={click}
    >
      {check}
      {compact ? (
        <>
          <Art game={game.game} url={props.cover} size="small" />
          <div className={ui['grow']}>
            <div className={styles['smallName']}>
              <Name game={game.game} href={props.href} />
              {game.platforms.map((p) => (
                <PlatformMark key={p} platform={p} />
              ))}
            </div>
            <Summary game={game} now={props.now} />
          </div>
          {choices}
          {menu(t.menu(game.game))}
        </>
      ) : (
        <>
          <a className={styles['artLink']} href={props.href} tabIndex={-1} aria-hidden="true">
            <Art game={game.game} url={props.cover} size="row" />
          </a>
          <div className={styles['about0']}>
            <Name game={game.game} href={props.href} />
            <About game={game.game} />
            <div className={styles['looks']}>
              <LookUpButtons game={game.game} look="links" />
            </div>
          </div>
          <Campaigns game={game} now={props.now} />
          <span className={styles['sorting']}>
            {choices}
            {props.more && menu(t.moreGroupsFor(game.game), t.moreGroups)}
          </span>
        </>
      )}
    </article>
  )
}

export function NewGamesPage(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
}): ReactNode {
  const { all } = useNewGames()
  const { games: library } = useLibrary(props.sources)
  const { lists, setLists } = useLists()
  const now = useNow(60_000)
  const message = useMessage()
  const menus = useGameMenu()
  const [platform, setPlatform] = useState<PlatformChoice>('both')
  const [sort, setSort] = useState<Sort>('newest')
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [fold, setFold] = useState<boolean>()
  const [width, setWidth] = useState(0)
  const page = useRef<HTMLDivElement>(null)
  /**
   * Games that were to sort while this page has been open (sorted, they stay where they are),
   * and whether each was in the library by hand then.
   */
  const [seen, setSeen] = useState<ReadonlyMap<string, boolean>>(new Map())
  const lastTicked = useRef<string>(undefined)
  /** The row whose "…" was opened, to move on from once its game is sorted there. */
  const menuRow = useRef<string>(undefined)

  useLayoutEffect(() => {
    const el = page.current!
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const compact = width > 0 && width < COMPACT

  const keyOf = (g: NewGame): string => gameKey(g.game)
  const unseen = all.filter((g) => !g.sorted && !seen.has(keyOf(g)))
  if (unseen.length > 0) {
    const added = new Set(lists.added.map(gameKey))
    setSeen(new Map([...seen, ...unseen.map((g) => [keyOf(g), added.has(keyOf(g))] as const)]))
  }
  const onPlatform = (g: NewGame): boolean => platform === 'both' || g.platforms.includes(platform)
  const open = all.filter((g) => seen.has(keyOf(g)) && onPlatform(g))
  if (sort === 'ending') open.sort((a, b) => firstEnd(a) - firstEnd(b))
  const todo = open.filter((g) => !g.sorted)
  const old = all.filter((g) => g.sorted && !seen.has(keyOf(g)))
  const selected = todo.filter((g) => picked.has(keyOf(g))).map(keyOf)
  const groups = lists.groups
  const options = groupOptions(lists)
  const groupName = (place: Place): string => options.find((o) => o.id === place)?.name ?? ''

  const byKey = new Map(library.map((g) => [g.key, g]))
  const rowProps = (g: NewGame): RowProps => {
    const known = byKey.get(keyOf(g))
    return {
      game: g,
      cover: known?.boxArtUrl ?? g.campaigns.find((c) => c.boxArtUrl)?.boxArtUrl,
      href: routeHref({ page: 'library', gameId: known?.id ?? `name:${g.game}` }),
      now
    }
  }

  const focusRow = (key: string): void => {
    const row = [...(page.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].find(
      (el) => el.dataset['id'] === key
    )
    row?.querySelector<HTMLElement>('input, button')?.focus({ focusVisible: true } as FocusOptions)
  }
  /** The next game still to sort after these, going round to the top. */
  const nextAfter = (keys: readonly string[]): string | undefined => {
    const order = todo.map(keyOf)
    const at = order.indexOf(keys.at(-1)!)
    return [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))].find(
      (k) => !keys.includes(k)
    )
  }
  const unsort = (names: readonly string[]): void =>
    setLists((latest) =>
      unsortGames(latest, names, new Set([...seen].filter(([, was]) => was).map(([key]) => key)))
    )

  const place = (keys: readonly string[], to: Place): void => {
    const names = todo.filter((g) => keys.includes(keyOf(g))).map((g) => g.game)
    if (names.length === 0) return
    const next = nextAfter(keys)
    menuRow.current = undefined
    setLists(putGames(lists, names, to))
    setPicked(new Set())
    if (names.length > 1) {
      message.undo(barText(names.length, to, groupName(to)), () => unsort(names))
    }
    if (next) window.setTimeout(() => focusRow(next), 40)
  }

  // Sorted from the "…" menu, which saves by itself: move on all the same.
  useEffect(() => {
    const key = menuRow.current
    if (!key || !open.some((g) => keyOf(g) === key && g.sorted)) return
    menuRow.current = undefined
    const order = open.map(keyOf)
    const at = order.indexOf(key)
    const next = [...open.slice(at + 1), ...open.slice(0, at)].find((g) => !g.sorted)
    if (next) window.setTimeout(() => focusRow(keyOf(next)), 40)
  })

  const tick = (key: string, range: boolean): void => {
    const order = todo.map(keyOf)
    const next = new Set(selected)
    const from = order.indexOf(lastTicked.current ?? '')
    if (range && from >= 0) {
      const to = order.indexOf(key)
      for (const k of order.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(k)
    } else if (!next.delete(key)) next.add(key)
    lastTicked.current = key
    setPicked(next)
  }

  const onKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return
    const target = event.target as HTMLElement
    if (target !== document.body && !page.current?.contains(target)) return
    if (target.matches('input:not([type="checkbox"]), select, textarea')) return
    const key = event.key
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'a') {
      event.preventDefault()
      setPicked(new Set(todo.map(keyOf)))
      return
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (key === 'Escape') setPicked(new Set())
    const row = target.closest<HTMLElement>('[data-id]')
    const rows = [...(page.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])]
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const step = key === 'ArrowDown' ? 1 : -1
      const to = row ? rows[rows.indexOf(row) + step] : rows[0]
      if (!to) return
      event.preventDefault()
      focusRow(to.dataset['id']!)
      return
    }
    const id = row?.dataset['id']
    if (key === ' ' && id && target.matches('a')) {
      event.preventDefault()
      tick(id, false)
      return
    }
    const ids = selected.length > 0 ? selected : id ? [id] : []
    if (ids.length === 0) return
    const to =
      groups[Number(key) - 1]?.id ??
      (key === '0' ? NOT_SET : key.toLowerCase() === 'x' ? EXCLUDED : undefined)
    if (to === undefined) return
    event.preventDefault()
    place(ids, to)
  }
  const handler = useRef(onKey)
  useLayoutEffect(() => {
    handler.current = onKey
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent): void => handler.current(event)
    document.addEventListener('keydown', listen)
    return () => document.removeEventListener('keydown', listen)
  }, [])

  const choices = choicesOf(groups, compact ? MAX_GROUPS_COMPACT : MAX_GROUPS)
  const days: { label: string; games: NewGame[] }[] = []
  for (const g of open) {
    const label = sort === 'ending' ? '' : dayOf(g.since, now)
    const last = days.at(-1)
    if (last?.label === label) last.games.push(g)
    else days.push({ label, games: [g] })
  }
  const oldOpen = fold ?? open.length === 0
  const filterable = todo.length > 0 || platform !== 'both'

  return (
    <div ref={page} className={`${styles['page']} ${compact ? styles['compact'] : ''}`}>
      <div className={styles['header']}>
        {selected.length > 0 ? (
          <>
            <input
              type="checkbox"
              className={`${styles['check']} ${styles['all']}`}
              aria-label={t.selectAll}
              checked={selected.length === todo.length}
              onChange={() =>
                setPicked(selected.length === todo.length ? new Set() : new Set(todo.map(keyOf)))
              }
            />
            <span className={styles['count']} role="status">
              {t.selected(selected.length)}
            </span>
            <span className={styles['putIn']}>{t.putIn}</span>
            <Choices
              label={t.sortSelected}
              choices={choices}
              compact={compact}
              onPick={(to) => place(selected, to)}
            />
            <span className={ui['grow']} />
            <button
              type="button"
              className={buttonClass('ghost')}
              title="Esc"
              onClick={() => setPicked(new Set())}
            >
              {t.clear}
            </button>
          </>
        ) : (
          <>
            <h1>{t.title}</h1>
            {todo.length > 0 && (
              <span className={styles['badge']}>
                <span className={ui['caps']}>{todo.length}</span>
              </span>
            )}
            <span className={ui['grow']} />
            {filterable && (
              <>
                <div className={ui['seg']} role="group" aria-label={t.platform} data-keys="row">
                  <button
                    type="button"
                    aria-pressed={platform === 'both'}
                    onClick={() => setPlatform('both')}
                  >
                    {t.both}
                  </button>
                  {PLATFORMS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={platform === p}
                      aria-label={PLATFORM_INFO[p].name}
                      onClick={() => setPlatform(p)}
                    >
                      <PlatformMark platform={p} decorative />
                      {!compact && PLATFORM_INFO[p].name}
                    </button>
                  ))}
                </div>
                <div className={ui['seg']} role="group" aria-label={t.sort} data-keys="row">
                  <button
                    type="button"
                    aria-pressed={sort === 'newest'}
                    onClick={() => setSort('newest')}
                  >
                    {t.newest}
                  </button>
                  <button
                    type="button"
                    aria-pressed={sort === 'ending'}
                    onClick={() => setSort('ending')}
                  >
                    {compact ? t.endingShort : t.ending}
                  </button>
                </div>
                {todo.length > 0 && (
                  <button
                    type="button"
                    className={buttonClass()}
                    onClick={() => place(todo.map(keyOf), NOT_SET)}
                  >
                    {compact ? t.leaveAllShort : t.leaveAll}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
      {open.length === 0 && (
        <p className={styles['empty']}>
          {old.length > 0 ? t.allSorted : t.noneNew} {t.when}
        </p>
      )}
      {days.map((day) => (
        <section
          key={day.label || sort}
          className={styles['day']}
          aria-label={day.label || t.title}
        >
          {day.label && <h2>{day.label}</h2>}
          <div className={styles['rows']}>
            {day.games.map((g) => {
              const key = keyOf(g)
              const row = rowProps(g)
              if (g.sorted) {
                const to = placeOf(lists, g.game)
                return (
                  <div key={key} className={styles['done']} data-id={key} role="status">
                    <Icon name="check" className={styles['tick']} />
                    <Art game={g.game} url={row.cover} size="line" />
                    <Name game={g.game} href={row.href} />
                    <span className={`${styles['doneText']} ${ui['cut']}`}>
                      {doneText(to, groupName(to))}
                    </span>
                    <span className={ui['grow']} />
                    <button
                      type="button"
                      className={buttonClass('ghost')}
                      onClick={() => {
                        unsort([g.game])
                        window.setTimeout(() => focusRow(key), 40)
                      }}
                    >
                      {t.undo}
                    </button>
                  </div>
                )
              }
              return (
                <OpenRow
                  key={key}
                  {...row}
                  compact={compact}
                  selected={selected.includes(key)}
                  choices={choices}
                  more={groups.length > MAX_GROUPS}
                  onTick={(range) => tick(key, range)}
                  onPick={(to) => place([key], to)}
                  onMenu={(button) => {
                    menuRow.current = key
                    menus.open(g.game, button)
                  }}
                />
              )
            })}
          </div>
        </section>
      ))}
      {old.length > 0 && (
        <section aria-labelledby="new-sorted">
          <div className={styles['sortedHead']}>
            <h2 id="new-sorted">
              <button
                type="button"
                className={`${styles['fold']} ${oldOpen ? '' : styles['shut']}`}
                aria-label={t.showSorted}
                aria-expanded={oldOpen}
                onClick={() => setFold(!oldOpen)}
              >
                <Icon name="down" size={13} />
              </button>
              {t.sorted}{' '}
              <span className={styles['badge']}>
                <span className={ui['caps']}>{old.length}</span>
              </span>
            </h2>
            <span>{t.lastDays}</span>
          </div>
          {oldOpen && (
            <div className={styles['oldGrid']}>
              {old.map((g) => {
                const row = rowProps(g)
                const to = placeOf(lists, g.game)
                const at = groups.findIndex((group) => group.id === to)
                return (
                  <div key={keyOf(g)} className={styles['old']}>
                    <Cover
                      game={g.game}
                      url={row.cover}
                      width={25}
                      height={33}
                      radius={3}
                      letterSize={13}
                      letterPadding="2px 4px"
                    />
                    <span className={ui['grow']}>
                      <Name game={g.game} href={row.href} />
                      <span className={`${styles['oldDay']} ${ui['cut']}`}>
                        {dayOf(g.since, now)}
                      </span>
                    </span>
                    <button
                      type="button"
                      className={`${styles['pill']} ${at === 0 ? styles['first'] : ''} ${at < 0 ? styles['quiet'] : ''}`}
                      aria-haspopup="dialog"
                      aria-label={t.change(g.game, groupName(to))}
                      onClick={(event) => menus.open(g.game, event.currentTarget)}
                    >
                      <span className={ui['caps']}>{groupName(to)}</span>
                      <Icon name="down" size={11} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
