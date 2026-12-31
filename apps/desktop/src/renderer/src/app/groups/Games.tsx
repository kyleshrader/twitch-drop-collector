// One game on the Priority groups page: its cover (the design's App-Cover), or a row of the list.
import {
  memo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode
} from 'react'
import { duration, minutesUntil } from '../format'
import { isCollectedOn, type Lists } from '../lists'
import { PLATFORM_INFO, PLATFORMS, type Platform } from '../platform'
import { routeHref } from '../router'
import { CountBadge } from '../ui/CountBadge'
import { Cover } from '../ui/Cover'
import { GroupPill } from '../ui/GroupPill'
import { groupOptions } from '../ui/group-options'
import { Icon } from '../ui/Icon'
import { LookUpButtons } from '../ui/LookUp'
import { MenuItem, MenuLabel, MenuRule } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { useDismiss, useFit } from '../ui/popover-hooks'
import { Switch } from '../ui/Switch'
import ui from '../ui/ui.module.css'
import styles from './Groups.module.css'
import { ordinal, type Game } from './model'
import { strings } from './strings'

const t = strings

export interface GameProps {
  game: Game
  /** Its number in the group; none in Not set and Excluded. */
  position: number | undefined
  lists: Lists
  now: number
  /** The section it's in, and that section's name. */
  place: string
  placeName: string
  excluded: boolean
  focused: boolean
  faded: boolean
  onDragStart: (event: DragEvent<HTMLElement>, game: Game) => void
  onDragEnd: () => void
  index: number
  /** Dragged over: at which index of its section a drop would land. */
  onOver: (event: DragEvent, place: string, index: number) => void
  onKey: (event: KeyboardEvent<HTMLElement>, game: Game) => void
  onSwitch: (game: string, platform: Platform, on: boolean) => void
  onMove: (game: string, place: string) => void
}

const href = (game: string): string => routeHref({ page: 'library', gameId: `name:${game}` })

const SWITCH_ON: Record<Platform, string> = {
  twitch: 'var(--twitch-solid)',
  kick: 'var(--kick-switch)'
}

/** What a platform shows for a game; `never`: no drops there so far. */
function stateOf(game: Game, lists: Lists, platform: Platform): 'on' | 'off' | 'never' {
  const other = platform === 'twitch' ? 'kick' : 'twitch'
  // A game with no drops anywhere keeps Twitch's switch, as drawn.
  const never = !game.seen[platform] && (platform === 'kick' || Boolean(game.seen[other]))
  if (never) return 'never'
  return isCollectedOn(lists, game.name, platform) ? 'on' : 'off'
}

const bothOff = (game: Game, lists: Lists): boolean =>
  PLATFORMS.every((p) => stateOf(game, lists, p) !== 'on')

const label = (props: GameProps, off: boolean): string =>
  [
    props.game.name,
    props.placeName,
    props.position === undefined ? '' : t.number(props.position),
    off ? t.bothOff : ''
  ]
    .filter(Boolean)
    .join(', ')

const dragProps = (props: GameProps) => ({
  draggable: true,
  'data-testid': 'priority-game',
  'data-game': props.game.key,
  onDragStart: (event: DragEvent<HTMLElement>) => props.onDragStart(event, props.game),
  onDragEnd: props.onDragEnd
})

/** The "…" menu of a cover: Move to, then the ways to look the game up. */
function CoverMenu(props: {
  game: string
  place: string
  lists: Lists
  open: boolean
  setOpen: (open: boolean) => void
  onMove: (game: string, place: string) => void
}): ReactNode {
  const { game, open, setOpen } = props
  const wrap = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLSpanElement>(null)
  const byKeyboard = useRef(false)
  useDismiss(wrap, open, () => setOpen(false))
  useFit(panel, open)
  return (
    <span ref={wrap}>
      <button
        type="button"
        className={styles['dots']}
        aria-label={t.menu(game)}
        title={t.moreTip}
        aria-expanded={open}
        onClick={(event) => {
          byKeyboard.current = event.detail === 0
          setOpen(!open)
        }}
      >
        <Icon name="dots" stroke={3} />
      </button>
      {open && (
        <span
          ref={(el) => {
            panel.current = el
            if (el && byKeyboard.current) {
              byKeyboard.current = false
              el.querySelector<HTMLElement>('button')?.focus()
            }
          }}
          className={`${ui['pop']} ${ui['menu']} ${styles['coverMenu']}`}
          role="dialog"
          aria-label={t.menu(game)}
          data-keys="menu"
        >
          <MenuLabel>{t.moveTo}</MenuLabel>
          {groupOptions(props.lists).map((o) => (
            <MenuItem
              key={o.id}
              checked={o.id === props.place}
              onClick={() => {
                setOpen(false)
                if (o.id !== props.place) props.onMove(game, o.id)
              }}
            >
              {o.name}
            </MenuItem>
          ))}
          <MenuRule />
          <LookUpButtons game={game} look="menu" onPick={() => setOpen(false)} />
        </span>
      )}
    </span>
  )
}

export const Tile = memo(function Tile(props: GameProps): ReactNode {
  const { game, position, lists, excluded } = props
  const [menu, setMenu] = useState(false)
  const off = !excluded && bothOff(game, lists)
  const states = PLATFORMS.map((p) => ({ p, state: stateOf(game, lists, p) }))
  const context = (event: MouseEvent): void => {
    event.preventDefault()
    setMenu(true)
  }
  return (
    <div
      {...dragProps(props)}
      data-key-card=""
      className={[
        styles['tile'],
        menu ? styles['open'] : '',
        props.faded ? styles['faded'] : '',
        props.focused ? styles['focused'] : ''
      ].join(' ')}
      onContextMenu={context}
      onDragOver={(event) => {
        const box = event.currentTarget.getBoundingClientRect()
        const after = event.clientX > box.left + box.width / 2
        props.onOver(event, props.place, props.index + (after ? 1 : 0))
      }}
    >
      <a
        className={styles['art']}
        href={href(game.name)}
        draggable={false}
        aria-label={label(props, off)}
        title={game.name}
        onKeyDown={(event) => props.onKey(event, game)}
      >
        <span className={`${styles['picture']} ${off || excluded ? styles['grey'] : ''}`}>
          <Cover
            game={game.name}
            url={game.cover}
            width="100%"
            radius={0}
            letterSize={42}
            letterPadding={position === undefined ? '7px 11px' : '29px 11px 0'}
          />
        </span>
      </a>
      {position !== undefined && (
        <span className={styles['place']} title={t.inGroup(ordinal(position), props.placeName)}>
          <span className={ui['caps']}>{position}</span>
        </span>
      )}
      {!excluded && (
        <>
          {(off || states.some((s) => s.state !== 'never')) && (
            <span aria-hidden="true" className={styles['chip']}>
              {off ? (
                <span className={styles['chipOff']}>
                  <span className={ui['caps']}>{t.off}</span>
                </span>
              ) : (
                states.map(
                  (s) =>
                    s.state !== 'never' && (
                      <PlatformMark
                        key={s.p}
                        platform={s.p}
                        size={11}
                        decorative
                        onArt={s.state === 'on'}
                        off={s.state === 'off'}
                      />
                    )
                )
              )}
            </span>
          )}
          <span className={styles['switches']}>
            {states.map(({ p, state }) => {
              const { name } = PLATFORM_INFO[p]
              if (state === 'never') {
                return (
                  <span
                    key={p}
                    className={styles['never']}
                    role="img"
                    aria-label={t.noDropsOn(name)}
                    title={t.noDropsOn(name)}
                  >
                    <PlatformMark platform={p} size={11} decorative faint />
                  </span>
                )
              }
              const tip = state === 'on' ? t.switchOn(name) : t.switchOff(name)
              return (
                <Switch
                  key={p}
                  platform={p}
                  checked={state === 'on'}
                  label={tip}
                  title={tip}
                  onChange={(on) => props.onSwitch(game.name, p, on)}
                />
              )
            })}
          </span>
        </>
      )}
      <CoverMenu
        game={game.name}
        place={props.place}
        lists={lists}
        open={menu}
        setOpen={setMenu}
        onMove={props.onMove}
      />
    </div>
  )
})

export const Line = memo(function Line(props: GameProps): ReactNode {
  const { game, position, lists, now } = props
  const off = !props.excluded && bothOff(game, lists)
  return (
    <div
      {...dragProps(props)}
      className={[
        styles['row'],
        styles['line'],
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
      <a
        className={styles['game']}
        href={href(game.name)}
        draggable={false}
        aria-label={label(props, off)}
        onKeyDown={(event) => props.onKey(event, game)}
      >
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
        {off && <span className={styles['out']}>{t.notCollected}</span>}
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
      {PLATFORMS.map((p) => {
        const { name } = PLATFORM_INFO[p]
        const state = stateOf(game, lists, p)
        const on = isCollectedOn(lists, game.name, p)
        // With drops nowhere, only Twitch's is offered here (as drawn).
        const none = state === 'never'
        return (
          <span key={p} className={styles['switchColumn']}>
            {none ? (
              <span className={`${styles['muted']} ${styles['value']}`} title={t.noDropsOn(name)}>
                {t.noneYet}
              </span>
            ) : (
              <Switch
                checked={on}
                label={t.switchFor(game.name, name)}
                {...(on ? { style: { background: SWITCH_ON[p] } } : {})}
                onChange={(next) => props.onSwitch(game.name, p, next)}
              />
            )}
          </span>
        )
      })}
      <span className={styles['groupColumn']}>
        <GroupPill
          game={game.name}
          maxWidth={140}
          align="end"
          onPick={(place) => props.onMove(game.name, place)}
        />
      </span>
    </div>
  )
})
