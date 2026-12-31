// A game in Up next: its campaigns, each with its items, when it starts, and what can be done.
import type { CampaignView, SettingsView } from '@tdc/ipc-contract'
import type { HTMLAttributes, ReactNode } from 'react'
import { useOpenExternal } from '../data'
import { fullDate, minutesUntil, relativeStart } from '../format'
import { PlaceButton } from '../GamePlace'
import { icons } from '../icons'
import { ChannelLink, Cover, PlatformName, Popover, Truncated } from '../parts'
import type { Platform } from '../platform'
import { routeHref } from '../router'
import { strings } from '../strings'
import ui from '../ui.module.css'
import styles from './Drops.module.css'
import { Items } from './Items'
import { useQueueMoves } from './queue-moves'
import type { ShelfCampaign, ShelfGame, Source } from './shelves'

const t = strings.upNext
const Icon = icons
const {
  gameRow,
  handle,
  rowCover,
  rowBody,
  rowHead,
  campaign: campaignClass,
  campaignTop,
  campaignName,
  campaignWhen,
  channels: channelsClass
} = styles
const { btn, iconButton, small, chip, chipNew, menuItem, alert, muted, selectable } = ui

/** "Only on a, b, c and 2 more", each name opening its channel; nothing when any channel counts. */
export function ChannelList(props: { platform: Platform; campaign: CampaignView }): ReactNode {
  const { platform, campaign } = props
  const { allowedChannels: names, allowedLogins: logins = [] } = campaign
  if (names.length === 0) return null
  const shown = names.slice(0, t.onlyOnShown)
  return (
    <span
      className={`${channelsClass} ${selectable}`}
      data-testid="queue-channels"
      data-tip={names.length > shown.length ? t.channelTip(names) : undefined}
    >
      <Icon.channel />
      <span>
        {t.onlyOn}{' '}
        {shown.map((name, i) => (
          <span key={name}>
            {i > 0 && ', '}
            <ChannelLink platform={platform} login={logins[i] ?? name} name={name} />
          </span>
        ))}
        {names.length > shown.length && t.andMore(names.length - shown.length)}
      </span>
    </span>
  )
}

/** The game's name, opening it in the Library. */
export function GameLink(props: { game: string }): ReactNode {
  return (
    <a
      href={routeHref({ page: 'library', gameId: `name:${props.game}` })}
      data-tip={t.openGame(props.game)}
    >
      {props.game}
    </a>
  )
}

function Campaign(props: {
  item: ShelfCampaign
  signedIn: boolean
  names: (ids: readonly string[]) => string[]
  moves: ReturnType<typeof useQueueMoves>
  now: number
}): ReactNode {
  const { item, signedIn, names, moves, now } = props
  const { platform, campaign: c, entry } = item
  const openExternal = useOpenExternal()
  const endsIn = minutesUntil(c.endsAt, now)
  const upcoming = c.state === 'upcoming'
  const queued = signedIn && entry?.mined === true
  const earlier = queued ? moves.move(item, -1) : undefined
  const later = queued ? moves.move(item, 1) : undefined
  const link = signedIn && entry?.notMined === 'notLinked' ? c.linkUrl : undefined
  const starts = !signedIn
    ? undefined
    : entry?.mined
      ? entry.startsInMinutes !== undefined && t.starts(entry.startsInMinutes)
      : entry && !link && t.notMined[entry.notMined ?? 'notLinked']
  return (
    <div className={campaignClass} data-testid="queue-campaign" data-target={c.id}>
      <div className={campaignTop}>
        <PlatformName platform={platform} />
        <div className={campaignName}>
          <Truncated text={c.name} selectable />
          {entry?.isNew && <span className={`${chip} ${chipNew}`}>{t.newTag}</span>}
        </div>
        <div className={campaignWhen}>
          {starts && <span>{starts}</span>}
          <span className={muted} data-tip={fullDate(upcoming ? c.startsAt : c.endsAt)}>
            {upcoming
              ? strings.library.tile.starts(relativeStart(c.startsAt, now))
              : t.ends(endsIn)}
          </span>
        </div>
        {queued && (
          <button type="button" className={btn} onClick={() => moves.collect(platform, c.id)}>
            {t.collect}
          </button>
        )}
        {link && (
          <button type="button" className={btn} onClick={() => openExternal(link)}>
            <Icon.external />
            {t.linkAccount}
          </button>
        )}
        {(earlier ?? later) && (
          <Popover
            label={t.campaignActions(c.name)}
            buttonClass={`${iconButton} ${small}`}
            button={<Icon.more />}
            align="end"
          >
            {(close) =>
              (
                [
                  [earlier, t.moveUp, Icon.up],
                  [later, t.moveDown, Icon.dn]
                ] as const
              ).map(([move, label, Arrow]) => (
                <button
                  key={label}
                  type="button"
                  className={menuItem}
                  disabled={!move}
                  onClick={() => {
                    move?.()
                    close()
                  }}
                >
                  <Arrow />
                  {label}
                </button>
              ))
            }
          </Popover>
        )}
      </div>
      <ChannelList platform={platform} campaign={c} />
      <Items campaign={c} now={now} />
      {signedIn && entry?.warning && (
        <div className={`${alert} ${selectable}`} role="note">
          <Icon.warning />
          <div>
            {t.wontFinish(entry.needMinutes, endsIn)}{' '}
            {entry.warning.savedAtTop ? t.savedAtTop : t.lostAnyway}
          </div>
        </div>
      )}
      {entry && entry.progressesWith.length > 0 && (
        <div className={`${muted} ${selectable}`}>
          {t.progressesWith(names(entry.progressesWith))}
        </div>
      )}
    </div>
  )
}

export function GameRow(props: {
  game: ShelfGame
  /** Its place in the queue. */
  number?: number | undefined
  sources: readonly Source[]
  settings: SettingsView
  signedIn: (platform: Platform) => boolean
  now: number
  /** Dragging it into order: the row's handlers, and a class while it's dragged or a target. */
  drag?: HTMLAttributes<HTMLLIElement> | undefined
}): ReactNode {
  const { game, number, sources, settings, signedIn, now, drag } = props
  const moves = useQueueMoves(settings, sources)
  const byId = new Map(sources.flatMap((s) => s.miner.campaigns).map((c) => [c.id, c.name]))
  return (
    <li
      {...drag}
      className={`${gameRow} ${drag?.className ?? ''}`}
      aria-label={game.name}
      data-testid="queue-game"
      data-key-card
    >
      {number !== undefined && (
        <span className={handle}>
          {drag && <Icon.grip />}
          {number}
        </span>
      )}
      <Cover game={game.name} url={game.boxArtUrl} size={rowCover} />
      <div className={rowBody}>
        <div className={rowHead}>
          <h3>
            <GameLink game={game.name} />
          </h3>
          <PlaceButton game={game.name} />
        </div>
        {game.campaigns
          // The one being collected is in Collecting now.
          .filter((c) => !c.current)
          .map((item) => (
            <Campaign
              key={item.campaign.id}
              item={item}
              signedIn={signedIn(item.platform)}
              names={(ids) => ids.map((id) => byId.get(id) ?? id)}
              moves={moves}
              now={now}
            />
          ))}
      </div>
    </li>
  )
}
