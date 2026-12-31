// The Library's games: covers or a list under the grouping's headings, the wide cards of the next
// 24 hours, and what a search found.
import { memo, type ReactNode } from 'react'
import { useLists } from '../data'
import { clockTime, duration, NONE } from '../format'
import { EXCLUDED, NOT_SET, placeOf, putGame, type Lists, type Place } from '../lists'
import { PLATFORM_INFO, type Platform } from '../platform'
import { routeHref } from '../router'
import { strings as app } from '../strings'
import { buttonClass } from '../ui/button-class'
import { BadgesOnArt, CountBadge } from '../ui/CountBadge'
import { Cover } from '../ui/Cover'
import { groupOptions } from '../ui/group-options'
import { GroupPill } from '../ui/GroupPill'
import { Icon } from '../ui/Icon'
import { MenuItem, MenuLabel } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import ui from '../ui/ui.module.css'
import { headingOf } from './headings'
import styles from './Library.module.css'
import { needsLink, running, type GameRow, type Section } from './model'
import { timesKey, type CampaignTimes } from './queue'
import type { FoundGame } from './search'
import { strings } from './strings'

const t = strings

export type View = 'covers' | 'small' | 'list'

const hrefOf = (row: GameRow): string => routeHref({ page: 'library', gameId: row.game.id })

const endsText = (row: GameRow): string =>
  row.endsIn === undefined ? t.nothingRunning : t.endsIn(duration(row.endsIn))

const Tile = memo(function Tile(props: {
  row: GameRow
  /** The text under it: none on small covers. */
  caption: string | undefined
  shadow?: boolean
}): ReactNode {
  const { row, caption, shadow = true } = props
  const small = caption === undefined
  return (
    <a
      className={styles['tile']}
      href={hrefOf(row)}
      title={small ? row.name : undefined}
      aria-label={[row.name, caption].filter(Boolean).join(', ')}
    >
      <span className={styles['art']}>
        <Cover
          game={row.name}
          url={row.game.boxArtUrl}
          width="100%"
          radius={4}
          letterSize={small ? 40 : 64}
          letterPadding="10px 14px"
          className={shadow ? styles['shadow'] : undefined}
        />
        {row.badges.length > 0 && (
          <span className={`${styles['corner']} ${small ? styles['near'] : ''}`}>
            <BadgesOnArt>
              {row.badges.map((b) => (
                <CountBadge
                  key={b.platform}
                  platform={b.platform}
                  count={b.seen}
                  running={b.running > 0}
                />
              ))}
            </BadgesOnArt>
          </span>
        )}
      </span>
      {!small && (
        <>
          <span className={styles['name']} title={row.name}>
            {row.name}
          </span>
          <span className={styles['caption']}>{caption}</span>
        </>
      )}
    </a>
  )
})

function Heading(props: { title: string; count: number; tight?: boolean }): ReactNode {
  return (
    <div className={`${styles['head']} ${props.tight ? styles['tight'] : ''}`}>
      <h2>{props.title}</h2>
      <span>{t.gameCount(props.count)}</span>
    </div>
  )
}

export function Covers(props: {
  sections: readonly Section[]
  lists: Lists
  small: boolean
}): ReactNode {
  const { sections, lists, small } = props
  return sections.map((s) => {
    const label = headingOf(s.by, lists)
    return (
      <section key={s.key} className={styles['section']} aria-label={label}>
        <Heading title={label} count={s.rows.length} />
        <div className={small ? styles['smallTiles'] : styles['tiles']} data-keys="grid">
          {s.rows.map((r) => (
            <Tile key={r.key} row={r} caption={small ? undefined : endsText(r)} />
          ))}
        </div>
      </section>
    )
  })
}

/** How far the cards' time line reaches: the design's 14 hours, or further when needed. */
const REACH = 840

/** Within the next 24 hours the design gives the time alone, without the weekday. */
const timeOfDay = (at: number): string => clockTime(at, at)

function SoonCard(props: {
  row: GameRow
  times: CampaignTimes | undefined
  reach: number
  now: number
}): ReactNode {
  const { row, times, reach, now } = props
  const campaign = row.soonest!
  const ends = row.endsIn!
  const at = (minutes: number): number => Math.max(0, Math.min(100, (minutes / reach) * 100))
  const warning = times?.warning ?? false
  const state =
    times?.state === 'collecting'
      ? { text: t.collecting, tone: styles['on'] }
      : times?.state === 'paused'
        ? { text: t.paused, tone: '' }
        : warning
          ? { text: t.wontFinish, tone: styles['warn'] }
          : times
            ? { text: t.upNext, tone: styles['next'] }
            : needsLink(campaign)
              ? { text: t.notLinked, tone: '' }
              : undefined
  const drawn = times && times.state !== 'paused'
  const from = drawn && times.start > 0 ? t.starts(timeOfDay(now + times.start * 60_000)) : ''
  const claimed = campaign.drops.filter((d) => d.claimed).length
  const endsAt = at(ends)
  return (
    <a className={styles['soon']} href={hrefOf(row)}>
      <Cover game={row.name} url={row.game.boxArtUrl} width={78} height={104} />
      <span className={ui['grow']}>
        <span className={styles['soonTitle']}>
          <span className={ui['cut']} title={row.name}>
            {row.name}
          </span>
          {state && <span className={`${styles['state']} ${state.tone}`}>{state.text}</span>}
        </span>
        <span className={styles['soonSub']}>
          <PlatformMark platform={campaign.platform} />
          <span className={ui['cut']} title={campaign.name}>
            {campaign.name}, {t.cardDrops(claimed, campaign.drops.length)}
          </span>
        </span>
        <span className={styles['line']}>
          <span className={styles['track']} />
          {drawn && (
            <span
              className={`${styles['span']} ${warning ? styles['late'] : ''}`}
              style={{
                left: `${at(times.start)}%`,
                width: `${at(times.finish) - at(times.start)}%`
              }}
            />
          )}
          <span className={styles['endMark']} style={{ left: `${endsAt}%` }} />
          {from && (
            <span
              className={styles['lineText']}
              style={{ left: `max(${at(times!.start)}%, 74px)`, marginLeft: -74 }}
            >
              {from}
            </span>
          )}
          <span
            className={`${styles['lineText']} ${warning ? styles['lateText'] : ''}`}
            style={{
              left: `${endsAt}%`,
              ...(endsAt > 85
                ? { translate: '-100%' }
                : { marginLeft: from ? -4 : endsAt < 6 ? 0 : -30 })
            }}
          >
            {t.ends(timeOfDay(Date.parse(campaign.endsAt)))}
          </span>
        </span>
      </span>
    </a>
  )
}

export function NextDay(props: {
  rows: readonly GameRow[]
  times: ReadonlyMap<string, CampaignTimes>
  now: number
}): ReactNode {
  const { times, now } = props
  const soon = running(props.rows).filter((r) => r.endsIn! <= 1440)
  if (soon.length === 0) return null
  const timesOf = (r: GameRow): CampaignTimes | undefined =>
    times.get(timesKey(r.soonest!.platform, r.soonest!.id))
  const reach = Math.max(
    REACH,
    ...soon.flatMap((r) => {
      const own = timesOf(r)
      return [r.endsIn!, own && own.state !== 'paused' ? Math.min(own.finish, 1440) : 0]
    })
  )
  return (
    <section className={styles['next24']} aria-label={t.next24}>
      <Heading title={t.next24} count={soon.length} tight />
      <div className={styles['soonGrid']} data-keys="grid">
        {soon.map((r) => (
          <SoonCard key={r.key} row={r} times={timesOf(r)} reach={reach} now={now} />
        ))}
      </div>
    </section>
  )
}

export function GameTable(props: { rows: readonly GameRow[] }): ReactNode {
  const c = t.columns
  return (
    <table className={styles['table']}>
      <thead>
        <tr>
          {(
            [
              [c.game, 27],
              [c.group, 15],
              [c.campaigns, 10],
              [c.running, 20],
              [c.endsIn, 9],
              [c.drops, 9],
              [c.watched, 10]
            ] as const
          ).map(([label, width]) => (
            <th key={label} scope="col" style={{ width: `${width}%` }}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody data-keys="list">
        {props.rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">
              <a className={styles['cellGame']} href={hrefOf(row)}>
                <Cover
                  game={row.name}
                  url={row.game.boxArtUrl}
                  width={22}
                  height={29}
                  radius={2}
                  letterSize={13}
                />
                <span className={ui['cut']} title={row.name}>
                  {row.name}
                </span>
              </a>
            </th>
            <td>
              <GroupPill game={row.name} />
            </td>
            <td>
              <span className={styles['badges']}>
                {row.badges.map((b) => (
                  <CountBadge
                    key={b.platform}
                    platform={b.platform}
                    count={b.seen}
                    running={b.running > 0}
                  />
                ))}
              </span>
            </td>
            <td>
              <span className={styles['cellText']} title={row.soonest?.name}>
                {row.soonest?.name ?? NONE}
              </span>
            </td>
            <td className={ui['num']}>{row.endsIn === undefined ? NONE : duration(row.endsIn)}</td>
            <td className={ui['num']}>{row.received || NONE}</td>
            <td className={ui['num']}>{row.watched ? duration(row.watched) : NONE}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** "Add", with the groups to add to; once added, where it went. */
function AddButton(props: { game: string; added: Place | undefined; onAdd: () => void }) {
  const { game, added, onAdd } = props
  const { lists, setLists } = useLists()
  const group = groupOptions(lists).find((g) => g.id === added && g.id !== EXCLUDED)
  const add = (place: Place, close: () => void): void => {
    setLists(putGame(lists, game, place))
    onAdd()
    close()
  }
  return (
    <Popover
      label={group ? `${game}, ${group.name}` : t.addLabel(game)}
      buttonClass={buttonClass(group ? 'primary' : 'plain', styles['add'])}
      width={190}
      button={
        <>
          <Icon name={group ? 'check' : 'plus'} size={13} />
          <span className={ui['cut']}>{group?.name ?? t.add}</span>
        </>
      }
    >
      {(close) => (
        <>
          <MenuLabel>{t.addTo}</MenuLabel>
          {lists.groups.map((g) => (
            <MenuItem key={g.id} onClick={() => add(g.id, close)}>
              {g.name}
            </MenuItem>
          ))}
          <MenuItem onClick={() => add(NOT_SET, close)}>{app.groups.notSet}</MenuItem>
        </>
      )}
    </Popover>
  )
}

export function SearchResults(props: {
  rows: readonly GameRow[]
  query: string
  found: readonly FoundGame[]
  added: ReadonlySet<string>
  onAdded: (key: string) => void
  asked: boolean
  searching: boolean
  failed: readonly Platform[]
}): ReactNode {
  const { rows, found: others, added, asked, searching, failed } = props
  const q = props.query.trim().toLowerCase()
  const { lists } = useLists()
  const mine = rows.filter((r) => !added.has(r.key) && r.name.toLowerCase().includes(q))
  return (
    <>
      <section className={styles['mine']} aria-label={t.inLibrary}>
        <Heading title={t.inLibrary} count={mine.length} />
        <div className={styles['tiles']} data-keys="grid">
          {mine.map((r) => (
            <Tile key={r.key} row={r} caption={endsText(r)} shadow={false} />
          ))}
        </div>
      </section>
      <section aria-label={t.onBoth}>
        <Heading title={t.onBoth} count={others.length} />
        {asked && searching && others.length === 0 && (
          <p className={styles['note']}>{t.searching}</p>
        )}
        {asked && failed.length > 0 && (
          <p className={styles['note']}>
            {t.searchFailed(failed.map((p) => PLATFORM_INFO[p].name))}
          </p>
        )}
        <div className={styles['foundTiles']}>
          {others.map((f) => (
            <div key={f.key} className={styles['found']}>
              <span className={styles['art']}>
                <Cover
                  game={f.name}
                  url={f.boxArtUrl}
                  width="100%"
                  radius={4}
                  letterSize={64}
                  letterPadding="10px 14px"
                />
                <span className={styles['marks']}>
                  {f.platforms.map((p) => (
                    <span key={p} title={t.onPlatformMark(PLATFORM_INFO[p].name)}>
                      <PlatformMark platform={p} />
                    </span>
                  ))}
                </span>
              </span>
              <span className={styles['name']} title={f.name}>
                {f.name}
              </span>
              <AddButton
                game={f.name}
                added={added.has(f.key) ? placeOf(lists, f.name) : undefined}
                onAdd={() => props.onAdded(f.key)}
              />
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
