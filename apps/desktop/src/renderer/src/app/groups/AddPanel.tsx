// "Add games": what's running and in no group, or a search of Twitch and Kick, added to the group
// picked at the top, by the button or by dragging.
import { useState, type DragEvent, type ReactNode } from 'react'
import { useBothSearch } from '../data'
import { duration, minutesUntil } from '../format'
import type { Lists } from '../lists'
import { PLATFORM_INFO, PLATFORMS } from '../platform'
import { Button, IconButton } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import styles from './Groups.module.css'
import { runningNotSet, searchPicks, type Game } from './model'
import { strings } from './strings'

const t = strings

export function AddPanel(props: {
  lists: Lists
  games: ReadonlyMap<string, Game>
  now: number
  onAdd: (game: string, group: string) => void
  onDragStart: (event: DragEvent<HTMLElement>, game: Game) => void
  onDragEnd: () => void
  /** Opens the Steam import, connecting Steam first if need be. */
  onImport: () => void
}): ReactNode {
  const { lists, games, now, onAdd } = props
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string>()
  // The last group unless another is picked.
  const to = lists.groups.find((g) => g.id === picked)?.id ?? lists.groups.at(-1)?.id ?? ''
  const search = useBothSearch(query)
  const searching = query.trim() !== ''
  const picks = searching
    ? searchPicks(lists, games, search.results, query)
    : runningNotSet(lists, games)
  const note = searching
    ? search.failed.length > 0
      ? t.searchFailed(search.failed.map((p) => PLATFORM_INFO[p].name))
      : picks.length === 0
        ? search.searching
          ? t.searching
          : t.noMatch
        : undefined
    : picks.length === 0
      ? t.none
      : undefined

  return (
    <aside className={styles['panel']} aria-label={t.addGames}>
      <div className={`${styles['row']} ${styles['panelHead']}`}>
        <h2 className={styles['grow']}>{t.addGames}</h2>
        <span className={`${styles['muted']} ${styles['value']}`}>{t.to}</span>
        <select
          className={styles['select']}
          aria-label={t.addTo}
          value={to}
          disabled={!to}
          onChange={(event) => setPicked(event.target.value)}
        >
          {lists.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      <div className={styles['searchBox']}>
        <label className={styles['search']}>
          <Icon name="search" size={13} />
          <input
            type="search"
            placeholder={t.searchBoth}
            aria-label={t.searchBoth}
            aria-keyshortcuts="Control+F"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <div className={`${styles['scroll']} ${styles['picks']}`}>
        <div className={`${styles['row']} ${styles['picksHead']}`}>
          {searching ? t.results : t.runningNotSet}
          <span className={styles['muted']}>{picks.length}</span>
        </div>
        {note && <div className={styles['pickLine']}>{note}</div>}
        {picks.map(({ game, on }) => (
          <div
            key={game.key}
            className={`${styles['row']} ${styles['pick']}`}
            data-testid="add-pick"
            draggable
            onDragStart={(event) => props.onDragStart(event, game)}
            onDragEnd={props.onDragEnd}
          >
            <Cover
              game={game.name}
              url={game.cover}
              width={26}
              height={35}
              radius={2}
              letterSize={15}
            />
            <span className={styles['grow']}>
              <span className={`${styles['cut']} ${styles['pickName']}`} title={game.name}>
                {game.name}
              </span>
              <span className={`${styles['row']} ${styles['pickInfo']}`}>
                {PLATFORMS.filter((p) => on.includes(p)).map((p) => (
                  <PlatformMark key={p} platform={p} />
                ))}
                <span className={styles['cut']}>
                  {game.endsAt === undefined
                    ? t.nothingRunning
                    : t.endsIn(duration(minutesUntil(new Date(game.endsAt).toISOString(), now)))}
                </span>
              </span>
            </span>
            <IconButton
              label={t.add(game.name)}
              title={t.addTip}
              icon="plus"
              iconSize={13}
              className={styles['add']}
              disabled={!to}
              onClick={() => onAdd(game.name, to)}
            />
          </div>
        ))}
      </div>
      <div className={styles['steam']}>
        <Button onClick={props.onImport}>
          <Icon name="steam" size={13} />
          {t.steam}
        </Button>
      </div>
    </aside>
  )
}
