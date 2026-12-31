// One game on the Priority groups page, as a tile or as a row of the list.
import { memo, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { duration, minutesUntil } from '../format'
import { isCollectedOn, type Lists, type Place } from '../lists'
import { PLATFORM_INFO, PLATFORMS, type Platform } from '../platform'
import { routeHref } from '../router'
import { CountBadge } from '../ui/CountBadge'
import { Cover } from '../ui/Cover'
import { GroupPill } from '../ui/GroupPill'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import ui from '../ui/ui.module.css'
import styles from './Groups.module.css'
import type { Game } from './model'
import { offStyle } from './off-style'
import { strings } from './strings'

const t = strings

export interface GameProps {
  game: Game
  /** Its number in the group; none in Not set and Excluded. */
  position: number | undefined
  lists: Lists
  now: number
  excluded: boolean
  focused: boolean
  faded: boolean
  onDragStart: (event: DragEvent<HTMLElement>, game: Game) => void
  onDragEnd: () => void
  /** Where it is, and dragged over: at which index of its section a drop would land. */
  place: Place
  index: number
  onOver: (event: DragEvent, place: Place, index: number) => void
  onKey: (event: KeyboardEvent<HTMLElement>, game: string) => void
  onSwitch: (game: string, platform: Platform, on: boolean) => void
}

const href = (game: string): string => routeHref({ page: 'library', gameId: `name:${game}` })

const scroll = (el: HTMLElement | null): void => el?.scrollIntoView({ block: 'nearest' })

const dragProps = (props: GameProps) => ({
  draggable: true,
  'data-testid': 'priority-game',
  'data-game': props.game.key,
  onDragStart: (event: DragEvent<HTMLElement>) => props.onDragStart(event, props.game),
  onDragEnd: props.onDragEnd,
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => props.onKey(event, props.game.name)
})

export const Tile = memo(function Tile(props: GameProps): ReactNode {
  const { game, position, lists } = props
  return (
    <div
      {...dragProps(props)}
      ref={props.focused ? scroll : null}
      className={[
        styles['tile'],
        props.excluded ? styles['excluded'] : '',
        props.faded ? styles['faded'] : '',
        props.focused ? styles['focused'] : ''
      ].join(' ')}
      title={game.name}
      onDragOver={(event) => {
        const box = event.currentTarget.getBoundingClientRect()
        const after = event.clientX > box.left + box.width / 2
        props.onOver(event, props.place, props.index + (after ? 1 : 0))
      }}
    >
      <a className={styles['art']} href={href(game.name)} draggable={false} aria-label={game.name}>
        <Cover
          game={game.name}
          url={game.cover}
          width="100%"
          letterSize={42}
          style={{ borderRadius: '4px 4px 0 0' }}
        />
      </a>
      <div className={styles['platforms']}>
        {position !== undefined && (
          <span className={`${styles['num']} ${styles['place']}`}>
            <span className={ui['caps']}>{position}</span>
          </span>
        )}
        {PLATFORMS.map((p) => {
          const on = isCollectedOn(lists, game.name, p)
          const label = t.toggle(PLATFORM_INFO[p].name, on)
          return (
            <button
              key={p}
              type="button"
              aria-pressed={on}
              aria-label={label}
              title={label}
              onClick={() => props.onSwitch(game.name, p, !on)}
            >
              <PlatformMark platform={p} decorative {...offStyle(on)} />
            </button>
          )
        })}
      </div>
    </div>
  )
})

export const Line = memo(function Line(props: GameProps): ReactNode {
  const { game, position, lists, now } = props
  return (
    <div
      {...dragProps(props)}
      ref={props.focused ? scroll : null}
      className={[
        styles['row'],
        styles['line'],
        props.excluded ? styles['excluded'] : '',
        props.faded ? styles['faded'] : '',
        props.focused ? styles['focused'] : ''
      ].join(' ')}
      onDragOver={(event) => {
        const box = event.currentTarget.getBoundingClientRect()
        const after = event.clientY > box.top + box.height / 2
        props.onOver(event, props.place, props.index + (after ? 1 : 0))
      }}
    >
      <span className={`${styles['grip']} ${styles['lineGrip']}`}>
        <Icon name="grip" stroke={3} />
      </span>
      <span className={`${styles['num']} ${styles['muted']} ${styles['rank']}`}>{position}</span>
      <a className={styles['game']} href={href(game.name)} draggable={false}>
        <Cover
          game={game.name}
          url={game.cover}
          width={23}
          height={31}
          radius={2}
          letterSize={13}
        />
        <span
          className={`${styles['cut']} ${styles['strong']} ${styles['gameName']}`}
          title={game.name}
        >
          {game.name}
        </span>
      </a>
      <span className={styles['campaigns']}>
        {PLATFORMS.map(
          (p) =>
            game.seen[p] > 0 && (
              <CountBadge key={p} platform={p} count={game.seen[p]} running={game.running[p]} />
            )
        )}
      </span>
      <span className={`${styles['num']} ${styles['muted']} ${styles['ends']} ${styles['value']}`}>
        {game.endsAt === undefined
          ? '–'
          : duration(minutesUntil(new Date(game.endsAt).toISOString(), now))}
      </span>
      {PLATFORMS.map((p) => (
        <span key={p} className={styles['switchColumn']}>
          <input
            type="checkbox"
            role="switch"
            className={`${styles['switch']} ${styles[p]}`}
            aria-label={t.switchFor(game.name, PLATFORM_INFO[p].name)}
            checked={isCollectedOn(lists, game.name, p)}
            onChange={(event) => props.onSwitch(game.name, p, event.target.checked)}
          />
        </span>
      ))}
      <span className={styles['groupColumn']}>
        <GroupPill game={game.name} maxWidth={140} align="end" />
      </span>
    </div>
  )
})
