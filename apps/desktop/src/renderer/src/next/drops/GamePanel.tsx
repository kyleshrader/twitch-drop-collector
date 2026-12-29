// The selected game beside Up next: its group, and its campaigns on each platform.
import type { CampaignView, SettingsView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { useOpenExternal } from '../data'
import { DropList } from '../DropList'
import { fullDate, minutesUntil, relativeStart } from '../format'
import { PlaceButton } from '../GamePlace'
import games from '../Games.module.css'
import { icons } from '../icons'
import { ChannelLink, Cover, PlatformName, Popover, Truncated } from '../parts'
import { PLATFORM_INFO, PLATFORMS, type Platform } from '../platform'
import { routeHref } from '../router'
import { strings } from '../strings'
import ui from '../ui.module.css'
import styles from './Drops.module.css'
import { useQueueMoves } from './queue-moves'
import type { ShelfCampaign, ShelfGame, Source } from './shelves'

const t = strings.upNext
const Icon = icons
const { panel } = games
const {
  panelHead,
  panelCover,
  panelTitle,
  panelOn,
  campaign: campaignClass,
  campaignTop,
  campaignName,
  campaignFoot,
  channels: channelsClass
} = styles
const { btn, iconButton, small, chip, chipNew, menuItem, alert, muted, selectable, grow } = ui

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

function Campaign(props: {
  item: ShelfCampaign
  signedIn: boolean
  names: (ids: readonly string[]) => string[]
  moves: ReturnType<typeof useQueueMoves>
  now: number
}): ReactNode {
  const { item, signedIn, names, moves, now } = props
  const { platform, campaign: c, entry, current } = item
  const openExternal = useOpenExternal()
  const endsIn = minutesUntil(c.endsAt, now)
  const upcoming = c.state === 'upcoming'
  const queued = signedIn && entry?.mined === true
  const earlier = queued ? moves.move(item, -1) : undefined
  const later = queued ? moves.move(item, 1) : undefined
  return (
    <div className={campaignClass} data-testid="queue-campaign" data-target={c.id}>
      <div className={campaignTop}>
        <PlatformName platform={platform} />
        <span className={muted} data-tip={fullDate(upcoming ? c.startsAt : c.endsAt)}>
          {upcoming ? strings.library.tile.starts(relativeStart(c.startsAt, now)) : t.ends(endsIn)}
        </span>
      </div>
      <div className={campaignName}>
        <Truncated text={c.name} selectable />
        {entry?.isNew && <span className={`${chip} ${chipNew}`}>{t.newTag}</span>}
      </div>
      <ChannelList platform={platform} campaign={c} />
      <DropList campaign={c} now={now} />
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
      {(current || (signedIn && entry)) && (
        <div className={campaignFoot}>
          <span className={`${muted} ${grow}`}>
            {current
              ? t.collecting
              : entry?.mined
                ? entry.startsInMinutes !== undefined && t.starts(entry.startsInMinutes)
                : t.notMined[entry?.notMined ?? 'notLinked']}
          </span>
          {queued && (
            <button type="button" className={btn} onClick={() => moves.collect(platform, c.id)}>
              {t.collect}
            </button>
          )}
          {signedIn && entry?.notMined === 'notLinked' && c.linkUrl && (
            <button type="button" className={btn} onClick={() => openExternal(c.linkUrl!)}>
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
      )}
    </div>
  )
}

export function GamePanel(props: {
  game: ShelfGame
  sources: readonly Source[]
  settings: SettingsView
  signedIn: (platform: Platform) => boolean
  now: number
}): ReactNode {
  const { game, sources, settings, signedIn, now } = props
  const moves = useQueueMoves(settings, sources)
  const byId = new Map(sources.flatMap((s) => s.miner.campaigns).map((c) => [c.id, c.name]))
  const on = PLATFORMS.filter((p) => game.campaigns.some((c) => c.platform === p))
  return (
    <aside className={panel} aria-label={game.name}>
      <div className={panelHead}>
        <Cover game={game.name} url={game.boxArtUrl} size={panelCover} />
        <div>
          <h2 className={panelTitle}>
            <a
              href={routeHref({ page: 'library', gameId: `name:${game.name}` })}
              data-tip={t.openGame(game.name)}
            >
              {game.name}
            </a>
          </h2>
          <span className={panelOn}>
            {strings.platforms.on(on.map((p) => PLATFORM_INFO[p].name))}
          </span>
          <PlaceButton game={game.name} />
        </div>
      </div>
      {on.flatMap((platform) =>
        game.campaigns
          .filter((c) => c.platform === platform)
          .map((item) => (
            <Campaign
              key={item.campaign.id}
              item={item}
              signedIn={signedIn(platform)}
              names={(ids) => ids.map((id) => byId.get(id) ?? id)}
              moves={moves}
              now={now}
            />
          ))
      )}
    </aside>
  )
}
