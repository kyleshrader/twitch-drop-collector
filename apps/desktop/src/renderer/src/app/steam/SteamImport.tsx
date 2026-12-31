// "Import from Steam" (the design's App-Library): every game of the connected account, ticked
// ones put into a group. Only the rows in view are drawn: an account can have 20,000 games.
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { useSteam } from '../../live'
import { useLists } from '../data'
import { useLibrary } from '../library/use-library'
import { putGames, STEAM_GROUP, type Lists, type Place } from '../lists'
import type { SeenByGame } from '../library/library'
import type { PlatformState } from '../sources'
import { Button, IconButton } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { Segmented } from '../ui/Segmented'
import {
  addToOptions,
  inFilter,
  isTicked,
  searched,
  steamRows,
  tickedNames,
  type Choices,
  type SteamFilter,
  type SteamRow
} from './model'
import { useSteamActions } from './connect'
import { usePlatforms } from './platforms'
import styles from './SteamImport.module.css'
import { strings } from './strings'

const t = strings

const ROW = 44
/** Rows drawn beyond the ones in view, above and below. */
const SPARE = 6

const Row = memo(function Row(props: {
  row: SteamRow
  ticked: boolean
  twitch: boolean
  kick: boolean
  onTick: (appId: number, on: boolean) => void
}): ReactNode {
  const { row, ticked } = props
  const played = [t.played(row.minutes), row.placeName].filter(Boolean).join(' · ')
  return (
    <label className={styles['game']} data-testid="steam-game">
      <input
        type="checkbox"
        className={styles['check']}
        checked={ticked}
        onChange={(event) => props.onTick(row.appId, event.target.checked)}
      />
      <Cover
        game={row.name}
        url={row.cover}
        width={25}
        height={33}
        radius={2}
        letterSize={14}
        letterPadding="3px 5px"
      />
      <span className={styles['grow']}>
        <span className={styles['name']} title={row.name}>
          {row.name}
        </span>
        <span className={styles['played']} title={played}>
          {played}
        </span>
      </span>
      <span className={styles['on']}>
        {props.twitch && <PlatformMark platform="twitch" />}
        {props.kick && <PlatformMark platform="kick" />}
      </span>
      <span className={styles['campaigns']}>{t.before(row.campaigns)}</span>
    </label>
  )
})

/** The rows in view, and a space as tall as all of them. */
function Games(props: {
  rows: readonly SteamRow[]
  choices: Choices
  onTick: (appId: number, on: boolean) => void
}): ReactNode {
  const { rows, choices, onTick } = props
  const scroller = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  const [height, setHeight] = useState(430)
  useLayoutEffect(() => {
    const el = scroller.current!
    const observer = new ResizeObserver(() => setHeight(el.clientHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  // The list may have become shorter than where it was scrolled to.
  const top = Math.min(at, Math.max(0, rows.length - Math.ceil(height / ROW)))
  const first = Math.max(0, top - SPARE)
  const shown = rows.slice(first, top + Math.ceil(height / ROW) + 1 + SPARE)
  const platforms = usePlatforms(shown.map((r) => r.name))
  return (
    <div
      ref={scroller}
      className={styles['scroll']}
      onScroll={(event) => setAt(Math.floor(event.currentTarget.scrollTop / ROW))}
    >
      <div style={{ height: rows.length * ROW, paddingTop: first * ROW }}>
        {shown.map((row) => {
          const on = platforms(row.name)
          return (
            <Row
              key={row.appId}
              row={row}
              ticked={isTicked(row, choices)}
              twitch={on?.twitch === true}
              kick={on?.kick === true}
              onTick={onTick}
            />
          )
        })}
      </div>
    </div>
  )
}

function Window(props: {
  account: string
  rows: readonly SteamRow[]
  lists: Lists
  onAdd: (names: string[], to: Place) => void
  onClose: () => void
}): ReactNode {
  const { rows, lists, onClose } = props
  const steam = useSteamActions()
  const dialog = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SteamFilter>('all')
  const [choices, setChoices] = useState<Choices>(new Map())
  const [picked, setPicked] = useState<Place>(STEAM_GROUP)
  useEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
    search.current?.focus()
    return () => el?.close()
  }, [])

  const options = addToOptions(lists)
  // The picked group may be gone, or there may be no room for Steam's.
  const to = (options.find((o) => o.id === picked) ?? options.at(-1)!).id
  const had = useMemo(() => inFilter(rows, 'had'), [rows])
  const current = filter === 'had' ? had : rows
  const listed = useMemo(() => searched(current, query), [current, query])
  const names = useMemo(() => tickedNames(current, choices), [current, choices])
  const ticked = useMemo(
    () => listed.reduce((n, row) => n + (isTicked(row, choices) ? 1 : 0), 0),
    [listed, choices]
  )
  const all = listed.length > 0 && ticked === listed.length

  const tick = useCallback(
    (appId: number, on: boolean) => setChoices((was) => new Map(was).set(appId, on)),
    []
  )
  const tickListed = (on: boolean): void => {
    const next = new Map(choices)
    for (const row of listed) next.set(row.appId, on)
    setChoices(next)
  }
  // A new search or filter starts its list at the top.
  const view = `${filter}:${query.trim().toLowerCase()}`

  return (
    <dialog
      ref={dialog}
      className={styles['dialog']}
      aria-label={t.title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A click on the backdrop lands on the dialog itself.
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className={styles['head']}>
        <h2 className={styles['grow']}>{t.title}</h2>
        <span className={styles['account']}>
          <Icon name="check" size={13} />
          {t.account(props.account, rows.length)}
        </span>
        <Button
          variant="ghost"
          onClick={() => {
            onClose()
            steam.connectToImport()
          }}
        >
          {t.change}
        </Button>
        <IconButton label={t.close} icon="x" onClick={onClose} />
      </div>
      <div className={styles['filters']}>
        <label className={styles['search']}>
          <Icon name="search" size={13} />
          <input
            ref={search}
            type="search"
            placeholder={t.search}
            aria-label={t.search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // Or the first Escape only empties the box.
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              event.preventDefault()
              onClose()
            }}
          />
        </label>
        <Segmented<SteamFilter>
          label={t.filter}
          options={[
            { value: 'all', label: t.all(rows.length) },
            { value: 'had', label: t.had(had.length) }
          ]}
          value={filter}
          onChange={setFilter}
        />
      </div>
      <div className={styles['columns']}>
        <input
          type="checkbox"
          className={styles['check']}
          aria-label={t.selectAll}
          ref={(el) => {
            if (el) el.indeterminate = !all && ticked > 0
          }}
          checked={all}
          disabled={listed.length === 0}
          onChange={(event) => tickListed(event.target.checked)}
        />
        <span className={styles['grow']}>{t.game}</span>
        <span className={styles['on']}>{t.on}</span>
        <span className={styles['campaignsHead']}>{t.campaigns}</span>
      </div>
      <Games key={view} rows={listed} choices={choices} onTick={tick} />
      <div className={styles['foot']}>
        <label className={styles['to']}>
          <span>{t.addTo}</span>
          <select
            className={styles['select']}
            value={to}
            onChange={(event) => setPicked(event.target.value)}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <span className={styles['grow']} />
        <Button variant="ghost" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button variant="go" disabled={names.length === 0} onClick={() => props.onAdd(names, to)}>
          {t.add(names.length)}
        </Button>
      </div>
    </dialog>
  )
}

/** Shown while there's a Steam account. */
export function SteamImport(props: {
  sources: readonly PlatformState[]
  onClose: () => void
}): ReactNode {
  const { sources, onClose } = props
  const account = useSteam()?.account
  const { games, known } = useLibrary(sources)
  const { lists, setLists } = useLists()
  if (!account) return null
  const seen: SeenByGame = {}
  for (const { platform, miner } of sources) {
    if (miner?.seenByGame) seen[platform] = miner.seenByGame
  }
  return (
    <Window
      account={account.name}
      rows={steamRows(account.games, { library: games, known, seen, lists })}
      lists={lists}
      onAdd={(names, to) => {
        setLists(putGames(lists, names, to, to === STEAM_GROUP ? t.group : undefined))
        onClose()
      }}
      onClose={onClose}
    />
  )
}
