// Up next: both platforms' queues as one list in the order campaigns start, with the rail, the day
// headings, the filters and the sort.
import type { SettingsView } from '@tdc/ipc-contract'
import { useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { queuePatch, useSettingsPatch, useStoredFlag } from '../data'
import { PLATFORMS, type Platform, type PlatformChoice } from '../platform'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { GroupPill } from '../ui/GroupPill'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { SectionHeading } from '../ui/SectionHeading'
import { Segmented } from '../ui/Segmented'
import { boxArtOf } from './art'
import styles from './Drops.module.css'
import { gamesIn, groupByGame, layoutOf, type Listed, type Row, type Side } from './model'
import { useQueueActions } from './queue-actions'
import { UpNextRow, type RowActions } from './Row'
import { SortMenu } from './SortMenu'

const t = strings.drops

/** Where the rail's marks sit: one platform in the middle, two side by side. */
const nodeAt = (platform: Platform, count: number): number =>
  count === 1 ? 94 : platform === 'twitch' ? 85 : 103

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

/**
 * How many drop pictures fit in a wide row: its width less everything else in it (the rail,
 * handle, cover, names, needs, buttons and gaps), then 36 for each.
 */
const fitting = (width: number): number => Math.max(1, Math.floor((width - 56 - 910 - 55) / 36))

export function UpNext(props: {
  settings: SettingsView
  /** The platforms the filter shows. */
  sides: readonly Side[]
  rows: readonly Row[]
  excluded: readonly Listed[]
  now: number
  width: number
  compact: boolean
  /** Both platforms are signed in, so there's something to filter. */
  two: boolean
  filter: PlatformChoice
  onFilter: (filter: PlatformChoice) => void
  unlinked: number
  onLinks: () => void
}): ReactNode {
  const { settings, sides, excluded, now, compact } = props
  const { save } = useSettingsPatch()
  const [folded, setFolded] = useStoredFlag('tdc.next.collapsed.upNext')
  const [openRow, setOpenRow] = useState<string>()
  const [showExcluded, setShowExcluded] = useState(false)
  const [dragged, setDragged] = useState<Row>()
  const [over, setOver] = useState<{ key: string; where: 'before' | 'after' }>()

  const platforms = sides.map((s) => s.platform)
  const layout = layoutOf(settings, platforms)
  const byGame = layout === 'games'
  const rows = useMemo(
    () => (byGame ? groupByGame(props.rows) : [...props.rows]),
    [props.rows, byGame]
  )
  const miners = useMemo(() => new Map(sides.map((s) => [s.platform, s.miner])), [sides])
  const queue = useQueueActions(settings, miners, rows)

  // The rows are memoized, so they get one object of actions that reads the latest of everything.
  const latest = useRef({ queue, dragged, over })
  useLayoutEffect(() => {
    latest.current = { queue, dragged, over }
  })
  const actions = useMemo((): RowActions => {
    const end = (): void => {
      setDragged(undefined)
      setOver(undefined)
    }
    const half = (event: DragEvent<HTMLElement>): 'before' | 'after' => {
      const box = event.currentTarget.getBoundingClientRect()
      return event.clientY < box.top + box.height / 2 ? 'before' : 'after'
    }
    const takes = (row: Row): boolean => {
      const moving = latest.current.dragged
      return !!moving && moving.platform === row.platform && moving.key !== row.key
    }
    return {
      toggle: (key) => setOpenRow((was) => (was === key ? undefined : key)),
      collect: (row) => latest.current.queue.collect(row),
      step: (row, direction) => latest.current.queue.step(row, direction),
      moveAbove: (row, above) => latest.current.queue.moveAbove(row, above),
      drag: {
        start: setDragged,
        end,
        over: (row, event) => {
          if (!takes(row)) return
          event.preventDefault()
          const where = half(event)
          const was = latest.current.over
          if (was?.key !== row.key || was.where !== where) setOver({ key: row.key, where })
        },
        drop: (row, event) => {
          if (!takes(row)) return
          event.preventDefault()
          latest.current.queue.place(latest.current.dragged!, row, half(event))
          end()
        }
      }
    }
  }, [])

  const covers = (platform: Platform, row: Listed): string | undefined =>
    boxArtOf(miners.get(platform)!, row.campaign)
  const dayOf = (row: Row | undefined): string => DAY.format(now + (row?.start ?? 0) * 60_000)
  const items = rows.map((row, i) => {
    // Grouped by game, days go back and forth: each row says its own.
    const heading = layout !== 'games' && dayOf(row) !== dayOf(rows[i - 1]) ? dayOf(row) : undefined
    return (
      <div key={row.key}>
        {heading && <div className={styles['day']}>{heading}</div>}
        <UpNextRow
          row={row}
          now={now}
          compact={compact}
          pictures={fitting(props.width)}
          open={openRow === row.key}
          dated={layout === 'games'}
          node={nodeAt(row.platform, platforms.length)}
          cover={covers(row.platform, row)}
          canUp={queue.canStep(row, -1)}
          canDown={queue.canStep(row, 1)}
          target={over?.key === row.key ? over.where : undefined}
          actions={actions}
        />
      </div>
    )
  })

  return (
    <section aria-labelledby="d-next">
      <SectionHeading
        title={t.upNext}
        id="d-next"
        count={gamesIn(rows)}
        open={!folded}
        onToggle={() => setFolded(!folded)}
      >
        {props.unlinked > 0 && (
          <Button variant="ghost" onClick={props.onLinks}>
            <Icon name="link" size={13} />
            {t.notLinkedCount(props.unlinked)}
          </Button>
        )}
        <span className={styles['grow']} />
        {props.two && (
          <Segmented
            label={t.platform}
            options={[
              { value: 'both', label: t.both },
              ...PLATFORMS.map((value) => ({
                value,
                label: value === 'kick' ? 'Kick' : 'Twitch',
                mark: value
              }))
            ]}
            value={props.filter}
            onChange={props.onFilter}
          />
        )}
        {!compact && (
          <Segmented
            label={t.groupBy}
            options={[
              { value: 'games', label: t.game },
              { value: 'campaigns', label: t.campaign }
            ]}
            value={layout ?? ('' as 'games' | 'campaigns')}
            onChange={(value) =>
              save(
                platforms.reduce(
                  (all, p) => ({
                    ...all,
                    ...queuePatch(p, { layout: value === 'games' ? 'games' : 'campaigns' })
                  }),
                  {}
                )
              )
            }
          />
        )}
        <SortMenu settings={settings} platforms={platforms} compact={compact} />
        {excluded.length > 0 && (
          <Button
            variant="ghost"
            aria-expanded={showExcluded}
            onClick={() => setShowExcluded(!showExcluded)}
          >
            {compact
              ? t.excludedShort(showExcluded, excluded.length)
              : t.excludedToggle(showExcluded, excluded.length)}
          </Button>
        )}
      </SectionHeading>
      {!folded && (
        <div className={styles['rows']} data-keys="cards">
          {rows.length > 0 &&
            platforms.map((p) => (
              <div
                key={p}
                className={`${styles['rail']} ${styles[p]}`}
                style={{ left: nodeAt(p, platforms.length) + 5 }}
                aria-hidden="true"
              />
            ))}
          {items}
        </div>
      )}
      {showExcluded && excluded.length > 0 && (
        <div className={styles['excluded']}>
          {excluded.map(({ platform, campaign }) => (
            <div key={`${platform}:${campaign.id}`} className={styles['excludedRow']}>
              <Cover
                game={campaign.game}
                url={covers(platform, { platform, campaign })}
                width={30}
                height={40}
                style={{ opacity: 0.6 }}
              />
              <PlatformMark platform={platform} />
              <span style={{ fontWeight: 600 }}>{campaign.game}</span>
              <span
                className={`${styles['muted']} ${styles['grow']} ${styles['cut']}`}
                title={campaign.name}
              >
                {campaign.name}
              </span>
              <GroupPill game={campaign.game} align="end" />
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
