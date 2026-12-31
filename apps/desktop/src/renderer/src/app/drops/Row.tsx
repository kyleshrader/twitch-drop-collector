// One campaign in Up next: when it starts, on the rail, then its row; opened, its drops as cards.
import { memo, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { useOpenExternal } from '../data'
import { clockTime, hoursMinutes, progressText } from '../format'
import { useLinkAccount } from '../linking'
import { PLATFORM_INFO } from '../platform'
import { routeHref } from '../router'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { DropArt } from '../ui/DropArt'
import { DropPicture } from '../ui/DropPicture'
import { GroupPill } from '../ui/GroupPill'
import { Icon } from '../ui/Icon'
import { LookUpButtons } from '../ui/LookUp'
import { MenuItem, MenuRule } from '../ui/menu'
import { NotLinkedTag } from '../ui/NotLinkedTag'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import ui from '../ui/ui.module.css'
import styles from './Lists.module.css'
import { listStrings as t } from './lists-strings'
import { isOwed, ownNeed, type LaneDrop, type Row, type Stopped } from './model'
import { channelRule, endsText, linkByText, wontFinishText } from './text'

export interface RowActions {
  toggle: (key: string) => void
  collect: (row: Row) => void
  /** One place among its platform's rows. */
  step: (row: Row, direction: -1 | 1) => void
  moveAbove: (row: Row, above: { campaignId: string; game: string }) => void
  putBack: (row: Row) => void
  skip: (row: Row) => void
  /** The pointer went down on the row: it may become a drag. */
  grab: (row: Row, event: PointerEvent<HTMLElement>) => void
}

export interface RowProps {
  row: Row
  now: number
  compact: boolean
  /** How many drop pictures fit. */
  pictures: number
  open: boolean
  /** With its day: grouped by game there are no day headings. */
  dated: boolean
  /** Where its mark sits on the rail. */
  node: number
  cover: string | undefined
  stopped: Stopped | undefined
  /** Its game is in a priority group: only those get the amber warning. */
  ranked: boolean
  /** Moved by hand. */
  moved: 'up' | 'down' | undefined
  /** Said right after Move above: the game it passed. */
  justAbove: string | undefined
  /** A campaign whose watching counts for this one too. */
  along: string | undefined
  /** Every channel it allows is known to be offline. */
  dead: boolean
  canUp: boolean
  canDown: boolean
  /** While a row is dragged: the other platform's fade. */
  faded: boolean
  actions: RowActions
}

const claimed = (d: LaneDrop): boolean => d.drop.claimed

function QueueRow(props: RowProps): ReactNode {
  const { row, now, compact, open, actions, stopped, dead, moved } = props
  const { campaign, entry, platform, paused } = row
  const name = PLATFORM_INFO[platform].name
  const link = useLinkAccount()
  const openExternal = useOpenExternal()

  // Stopped other than paused, times are unknown.
  const blind = !!stopped && stopped !== 'paused'
  const late = !!entry.warning && !blind
  const warned = late && props.ranked
  const ends = (Date.parse(campaign.endsAt) - now) / 60_000
  const unclaimed = row.drops.filter((d) => !claimed(d))
  const owedDrops = row.drops.filter((d) => isOwed(campaign, d.drop))
  const unlinked = !campaign.linked && !campaign.badgesEmotes
  const shown = compact
    ? unclaimed.slice(0, 3)
    : row.drops.length > props.pictures
      ? row.drops.slice(0, props.pictures)
      : row.drops
  const more = compact ? 0 : row.drops.length - shown.length

  const startAt = now + row.start * 60_000
  const clock = clockTime(startAt, now)
  const start =
    stopped === 'paused' || paused
      ? t.paused
      : blind
        ? t.unknown
        : props.dated
          ? clock
          : clock.replace(/^\D{3} /, '')

  const statusOf = (d: LaneDrop): { long: string; card: string } => {
    if (d.drop.claimed) return { long: strings.drops.claimed, card: strings.drops.claimed }
    if (isOwed(campaign, d.drop)) {
      return { long: t.linkToClaimStatus, card: t.linkToClaimStatus }
    }
    if (stopped) return { long: hoursMinutes(d.needed - d.watched), card: '' }
    const due = clockTime(now + d.due * 60_000, now)
    return { long: strings.drops.due(due), card: due }
  }

  const rule = channelRule(campaign)
  const channels = dead ? t.noneLive(rule.text) : rule.text

  const own = ownNeed(campaign)
  const noExtra = entry.needMinutes === 0 && !!props.along
  const needTip =
    props.along === undefined
      ? undefined
      : noExtra
        ? t.alongWith(props.along)
        : entry.needMinutes < own
          ? t.partAlong(hoursMinutes(own), hoursMinutes(own - entry.needMinutes), props.along)
          : undefined

  const above = entry.warning?.moveAbove
  const hopeless = !above && entry.warning?.savedAtTop === false
  const fits = hopeless ? (entry.warning?.dropsIfFirst ?? 0) : 0
  const warningText = hopeless
    ? fits > 0
      ? t.cantFinish(fits, unclaimed.length)
      : t.cantFinishAny
    : wontFinishText(entry.needMinutes, ends, row.start)

  const ready = owedDrops.length
  const cardId = `drops-${row.key}`

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
    event.preventDefault()
    const direction = event.key === 'ArrowUp' ? -1 : 1
    if (direction < 0 ? props.canUp : props.canDown) actions.step(row, direction)
  }

  return (
    <div
      className={`${styles['item']} ${props.faded ? styles['faded'] : ''}`}
      data-key-card
      data-key={row.key}
      data-row={campaign.id}
      data-target={campaign.id}
      data-testid="queue-row"
      data-platform={platform}
      onKeyDown={onKeyDown}
    >
      <span className={`${styles['start']} ${stopped ? styles['muted'] : ''}`}>{start}</span>
      <span className={styles['node']} style={{ left: props.node }}>
        <PlatformMark platform={platform} size={12} />
      </span>
      <article
        className={styles['card']}
        aria-label={`${campaign.game}, ${campaign.name}, ${name}`}
        onPointerDown={(event) => actions.grab(row, event)}
      >
        <div className={styles['main']}>
          <span className={styles['grip']} title={strings.drops.drag}>
            <Icon name="grip" size={16} stroke={3} />
          </span>
          <Cover game={campaign.game} url={props.cover} width={33} height={44} />
          <div className={styles['name']}>
            <a
              className={styles['cut']}
              href={routeHref({ page: 'library', gameId: `name:${campaign.game}` })}
              title={campaign.game}
              draggable={false}
            >
              {campaign.game}
            </a>
            <div className={styles['under']}>
              <GroupPill game={campaign.game} maxWidth={compact ? 120 : 140} />
              {campaign.linkUnknown ? (
                <span
                  className={styles['tag']}
                  role="img"
                  aria-label={t.unsureLink}
                  title={t.unsureLink}
                >
                  <Icon name="circleHelp" size={13} />
                </span>
              ) : (
                !unlinked && (
                  <span
                    className={styles['tag']}
                    role="img"
                    aria-label={strings.drops.linked}
                    title={strings.drops.linked}
                  >
                    <Icon name="link" size={13} />
                  </span>
                )
              )}
            </div>
          </div>
          <button
            type="button"
            className={styles['expand']}
            aria-expanded={open}
            aria-controls={open ? cardId : undefined}
            aria-label={strings.drops.openRow(campaign.name, channels)}
            onClick={() => actions.toggle(row.key)}
          >
            <Icon name="right" size={13} className={styles['chevron']} />
            <span className={styles['grow']}>
              <span className={`${styles['cut']} ${styles['campName']}`} title={campaign.name}>
                {campaign.name}
              </span>
              <span className={`${styles['tag']} ${styles['channelRule']}`}>
                <Icon name="channel" size={13} />
                <span className={styles['cut']} title={rule.all}>
                  {channels}
                </span>
              </span>
            </span>
          </button>
          <div className={styles['pics']}>
            {shown.map((d) => (
              <span
                key={d.drop.id}
                className={isOwed(campaign, d.drop) ? styles['owed'] : styles['pic']}
              >
                <DropPicture
                  name={d.drop.name}
                  imageUrl={d.drop.imageUrl}
                  state={d.drop.claimed ? 'claimed' : 'waiting'}
                  size={32}
                  popover
                  status={statusOf(d).long}
                  minutes={progressText(d.watched, d.needed)}
                />
                {isOwed(campaign, d.drop) && (
                  <span className={styles['badge']} aria-hidden="true">
                    <Icon name="link" size={8} stroke={3.2} />
                  </span>
                )}
              </span>
            ))}
            {more > 0 && (
              <button
                type="button"
                className={styles['more']}
                aria-label={t.showAllDrops}
                title={t.showAllDrops}
                onClick={() => actions.toggle(row.key)}
              >
                +{more}
              </button>
            )}
            <span className={styles['tally']}>
              {strings.drops.tally(row.drops.length - unclaimed.length, row.drops.length)}
            </span>
            {unlinked && !campaign.linkUnknown && (
              <span className={styles['end']}>
                <NotLinkedTag
                  game={campaign.game}
                  platform={platform}
                  url={campaign.linkUrl}
                  compact={compact}
                />
              </span>
            )}
            {moved && (
              <span className={styles['end']}>
                <span className={styles['moved']}>
                  <Icon name={moved === 'down' ? 'arrowDown' : 'up'} size={11} />
                  {!compact && <span>{moved === 'down' ? t.movedDown : t.movedUp}</span>}
                  <button
                    type="button"
                    aria-label={t.putBackName(moved === 'down' ? t.movedDown : t.movedUp)}
                    title={t.putBack}
                    onClick={() => actions.putBack(row)}
                  >
                    <Icon name="x" size={11} />
                  </button>
                </span>
              </span>
            )}
          </div>
          <span className={styles['needs']} title={needTip}>
            {noExtra ? t.noExtra : strings.drops.needs(hoursMinutes(entry.needMinutes))}
            <br />
            <span
              title={late && !props.ranked ? warningText : undefined}
              style={{ color: warned ? 'var(--warning-text)' : 'var(--text-muted)' }}
            >
              {late && !props.ranked ? t.wontFinishShort : strings.drops.endsIn(endsText(ends))}
            </span>
          </span>
          <Button
            className={styles['collect']}
            aria-label={strings.drops.collectCampaign(campaign.name)}
            title={dead ? t.noLiveTip : compact ? strings.drops.collect : undefined}
            disabled={dead}
            onClick={() => actions.collect(row)}
          >
            <Icon name="zap" size={13} />
            <span>{strings.drops.collect}</span>
          </Button>
          <Popover
            label={strings.drops.campaignMenu(campaign.name)}
            tooltip
            align="end"
            width={236}
            buttonClass={`${ui['iconButton']} ${styles['menuButton']}`}
            button={<Icon name="dots" size={16} stroke={3} />}
          >
            {(close) => {
              const pick = (run: () => void) => (): void => {
                close()
                run()
              }
              return (
                <>
                  <MenuItem
                    icon="up"
                    disabled={!props.canUp}
                    end={<span className={styles['keys']}>Alt+↑</span>}
                    onClick={pick(() => actions.step(row, -1))}
                  >
                    {strings.drops.moveUp}
                  </MenuItem>
                  <MenuItem
                    icon="arrowDown"
                    disabled={!props.canDown}
                    end={<span className={styles['keys']}>Alt+↓</span>}
                    onClick={pick(() => actions.step(row, 1))}
                  >
                    {strings.drops.moveDown}
                  </MenuItem>
                  {moved && (
                    <MenuItem icon="undo" onClick={pick(() => actions.putBack(row))}>
                      {t.putBack}
                    </MenuItem>
                  )}
                  <MenuItem
                    icon="zap"
                    disabled={dead}
                    end={dead && <span className={styles['keys']}>{t.noLiveChannel}</span>}
                    onClick={pick(() => actions.collect(row))}
                  >
                    {strings.drops.collect}
                  </MenuItem>
                  <MenuRule />
                  <MenuItem icon="ban" onClick={pick(() => actions.skip(row))}>
                    {t.skip}
                  </MenuItem>
                  <MenuItem
                    icon="external"
                    onClick={pick(() =>
                      openExternal(
                        PLATFORM_INFO[platform].gameUrl({
                          name: campaign.game,
                          ...(campaign.gameSlug ? { slug: campaign.gameSlug } : {})
                        })
                      )
                    )}
                  >
                    {t.openOn(name)}
                  </MenuItem>
                  <MenuRule />
                  <LookUpButtons game={campaign.game} look="menu" onPick={close} />
                </>
              )
            }}
          </Popover>
        </div>
        {warned && props.justAbove === undefined && (
          <div className={styles['warnLine']}>
            <Icon name="warn" size={15} />
            <span className={`${styles['grow']} ${styles['cut']}`} title={warningText}>
              {warningText}
            </span>
            {hopeless ? (
              <Button style={{ height: 24 }} onClick={() => actions.skip(row)}>
                {t.skipCampaign}
              </Button>
            ) : (
              above && (
                <Button
                  variant="fix"
                  style={{ height: 24 }}
                  onClick={() => actions.moveAbove(row, above)}
                >
                  <Icon name="up" size={13} />
                  {strings.notices.moveAbove(above.game)}
                </Button>
              )
            )}
          </div>
        )}
        {props.justAbove !== undefined && (
          <div className={styles['just']} role="status">
            <Icon name="check" size={15} style={{ color: 'var(--success)' }} />
            <span className={`${styles['grow']} ${styles['cut']}`}>
              {t.movedAbove(
                props.justAbove,
                clockTime(now + (entry.finishesInMinutes ?? entry.needMinutes) * 60_000, now)
              )}
            </span>
            <Button style={{ height: 24 }} onClick={() => actions.putBack(row)}>
              {t.undo}
            </Button>
          </div>
        )}
        {open && unlinked && !campaign.linkUnknown && (
          <div className={styles['linkLine']}>
            <Icon name="unlink" size={15} style={{ color: 'var(--text-muted)' }} />
            <span className={styles['grow']}>
              {ready
                ? t.readyBy(
                    ready,
                    campaign.game,
                    linkByText(
                      campaign.claimUntil
                        ? Date.parse(campaign.claimUntil)
                        : Date.parse(campaign.endsAt) + 86_400_000,
                      now
                    )
                  )
                : t.claimAfter(campaign.game)}
            </span>
            <Button
              {...(ready && ends < 1440 ? { variant: 'fix' as const } : {})}
              title={t.linkTip}
              onClick={() => link(campaign.game, platform, campaign.linkUrl)}
            >
              {t.linkAccount}
              <Icon name="external" size={13} />
            </Button>
          </div>
        )}
        {open && (
          <div id={cardId} className={styles['opened']}>
            {row.drops.map((d) => (
              <div key={d.drop.id} className={styles['dropCard']}>
                <span className={styles['stage']}>
                  <span>
                    <DropArt url={d.drop.imageUrl} size="card" />
                  </span>
                </span>
                <div className={`${styles['cut']} ${styles['dropCardName']}`} title={d.drop.name}>
                  {d.drop.name}
                </div>
                <div className={styles['dropCardMeta']}>
                  <span className={styles['grow']}>{progressText(d.watched, d.needed)}</span>
                  <span
                    style={isOwed(campaign, d.drop) ? { color: 'var(--warning-text)' } : undefined}
                  >
                    {statusOf(d).card}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </article>
    </div>
  )
}

export const UpNextRow = memo(QueueRow)
