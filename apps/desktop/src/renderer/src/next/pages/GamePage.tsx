// A game's page: its group and where it's collected, then its campaigns on each platform (what's
// running or coming up, and the past ones) or its claimed drops.
import { imageSrc, type SettingsView } from '@tdc/ipc-contract'
import { useId, useState, type ReactNode } from 'react'
import { huesOf } from '../art'
import { useLists, useOpenExternal, type PlatformDrop } from '../data'
import { ChannelList } from '../drops/GameRow'
import { useQueueMoves } from '../drops/queue-moves'
import type { Source } from '../drops/shelves'
import { DropList, ExpandButton } from '../DropList'
import { fullDate, minutesUntil, relativeStart, shortDate } from '../format'
import { PlaceButton } from '../GamePlace'
import { icons } from '../icons'
import { isCollectedOn, setCollectedOn } from '../lists'
import { Cover, PlatformName, PlatformPicker, Segmented, Truncated } from '../parts'
import { PLATFORM_INFO, PLATFORMS, type Platform, type PlatformCampaign } from '../platform'
import { navigate } from '../router'
import type { PlatformState } from '../sources'
import { strings } from '../strings'
import ui from '../ui.module.css'
import { Gallery } from './Gallery'
import styles from './GamePage.module.css'
import { platformsOf, statusOf, type LibraryGame } from './library'

const t = strings.library
const up = strings.upNext
const Icon = icons
const {
  banner,
  art,
  bannerInner,
  head,
  headCover,
  headText,
  claimed: claimedClass,
  control,
  body,
  columns,
  column,
  columnHead,
  card,
  cardHead,
  cardFoot,
  past,
  pastRow,
  pastText,
  pastDrops,
  missed
} = styles
const { btn, chip, empty, muted, grow, selectable } = ui

type View = 'campaigns' | 'drops'

const claimedOf = (c: PlatformCampaign): number => c.drops.filter((d) => d.claimed).length

function Current(props: {
  campaign: PlatformCampaign
  source: Source | undefined
  moves: ReturnType<typeof useQueueMoves>
  now: number
}): ReactNode {
  const { campaign: c, source, moves, now } = props
  const openExternal = useOpenExternal()
  const upcoming = c.state === 'upcoming'
  const queue = source?.signedIn ? source.miner.queue : undefined
  const entry = queue?.pieces.flatMap((p) => p.entries).find((e) => e.campaignId === c.id)
  const collecting = source?.miner.active?.campaignId === c.id
  const status = collecting
    ? up.collecting
    : statusOf(c) === 'completed'
      ? t.status.completed
      : c.archived
        ? t.noLongerListed(PLATFORM_INFO[c.platform].name)
        : entry?.mined && entry.startsInMinutes !== undefined
          ? up.starts(entry.startsInMinutes)
          : entry?.notMined
            ? up.notMined[entry.notMined]
            : ''
  return (
    <section className={card} aria-label={c.name}>
      <div className={cardHead}>
        <h2 className={selectable}>{c.name}</h2>
        <span className={muted} data-tip={fullDate(upcoming ? c.startsAt : c.endsAt)}>
          {upcoming
            ? t.tile.starts(relativeStart(c.startsAt, now))
            : up.ends(minutesUntil(c.endsAt, now))}
        </span>
      </div>
      <ChannelList platform={c.platform} campaign={c} />
      <DropList campaign={c} now={now} />
      {(status !== '' || entry) && (
        <div className={cardFoot}>
          <span className={`${muted} ${grow}`}>{status}</span>
          {entry?.mined && !collecting && (
            <button type="button" className={btn} onClick={() => moves.collect(c.platform, c.id)}>
              {up.collect}
            </button>
          )}
          {entry && !c.linked && !c.badgesEmotes && c.linkUrl && (
            <button type="button" className={btn} onClick={() => openExternal(c.linkUrl!)}>
              <Icon.external />
              {up.linkAccount}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function Past(props: { campaign: PlatformCampaign; now: number }): ReactNode {
  const { campaign: c, now } = props
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const status = statusOf(c)
  return (
    <li data-key-card>
      <div className={pastRow}>
        <ExpandButton
          campaign={c.name}
          expanded={expanded}
          controls={listId}
          onToggle={() => setExpanded((was) => !was)}
        />
        <div className={pastText}>
          <Truncated text={c.name} selectable />
          <span className={muted}>{t.pastEnded(shortDate(c.endsAt))}</span>
        </div>
        <span className={status === 'missed' || status === 'unclaimed' ? missed : claimedClass}>
          {status === 'completed' && <Icon.check />}
          {status === 'missed' || status === 'unclaimed'
            ? t.status[status]
            : t.pastClaimed(claimedOf(c), c.drops.length)}
        </span>
      </div>
      {expanded && (
        <div className={pastDrops}>
          <DropList id={listId} campaign={c} now={now} />
        </div>
      )}
    </li>
  )
}

function Column(props: {
  game: LibraryGame
  platform: Platform
  source: Source | undefined
  moves: ReturnType<typeof useQueueMoves>
  now: number
}): ReactNode {
  const { game, platform, source, moves, now } = props
  const info = PLATFORM_INFO[platform]
  const openExternal = useOpenExternal()
  const own = game.campaigns.filter((c) => c.platform === platform)
  const current = own
    .filter((c) => c.state !== 'expired')
    .sort(
      (a, b) =>
        Number(a.state === 'upcoming') - Number(b.state === 'upcoming') ||
        a.endsAt.localeCompare(b.endsAt)
    )
  const ended = own
    .filter((c) => c.state === 'expired')
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt))
  const linked = own.some((c) => c.linked && !c.linkUnknown && !c.badgesEmotes)
  return (
    <section className={column} aria-label={info.name}>
      <div className={columnHead}>
        <PlatformName platform={platform} />
        {linked && (
          <span className={chip}>
            <Icon.check />
            {t.accountLinked}
          </span>
        )}
        <span className={grow} />
        <button
          type="button"
          className={btn}
          onClick={() =>
            openExternal(info.gameUrl({ name: game.name, ...pickSlug(game.on[platform]) }))
          }
        >
          <Icon.external />
          {t.viewOn(info.name)}
        </button>
      </div>
      {current.length === 0 && <p className={empty}>{t.noneOn}</p>}
      {current.map((c) => (
        <Current key={c.id} campaign={c} source={source} moves={moves} now={now} />
      ))}
      {ended.length > 0 && (
        <div>
          <h3>{t.past}</h3>
          <ul className={past} data-keys="cards">
            {ended.map((c) => (
              <Past key={c.id} campaign={c} now={now} />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
const pickSlug = (on: { slug?: string } | undefined): { slug?: string } =>
  on?.slug ? { slug: on.slug } : {}

export function GamePage(props: {
  game: LibraryGame | undefined
  view: View
  drops: readonly PlatformDrop[] | undefined
  sources: readonly PlatformState[]
  settings: SettingsView
  now: number
}): ReactNode {
  const { game, view, drops, settings, now } = props
  const { lists, setLists } = useLists()
  const collected = PLATFORMS.filter((p) => game && isCollectedOn(lists, game.name, p))
  const sources = props.sources.flatMap((s): Source[] =>
    s.miner ? [{ platform: s.platform, miner: s.miner, signedIn: s.signedIn }] : []
  )
  const moves = useQueueMoves(settings, sources)
  const all = game?.campaigns.flatMap((c) => c.drops) ?? []
  return (
    <>
      <div className={banner} style={huesOf(game?.name ?? '')}>
        <div className={art}>
          {game?.boxArtUrl && <img src={imageSrc(game.boxArtUrl)} alt="" />}
        </div>
        <div className={bannerInner}>
          {game && (
            <div className={head}>
              <Cover game={game.name} url={game.boxArtUrl} size={headCover} />
              <div className={headText}>
                <h1 className={selectable}>{game.name}</h1>
                <span>{t.claimed(all.filter((d) => d.claimed).length, all.length)}</span>
              </div>
              <div className={control}>
                <span>{strings.list.group}</span>
                <PlaceButton game={game.name} />
              </div>
              <div className={control}>
                <span>{strings.list.collectOn}</span>
                <PlatformPicker
                  label={strings.list.collectOn}
                  value={collected.length === 1 ? collected[0]! : 'both'}
                  onChange={(on) =>
                    setLists(
                      PLATFORMS.reduce(
                        (next, p) => setCollectedOn(next, game.name, p, on === 'both' || on === p),
                        lists
                      )
                    )
                  }
                />
              </div>
            </div>
          )}
        </div>
      </div>
      <div className={body}>
        {!game && <p className={empty}>{t.notFound}</p>}
        {game && (
          <div>
            <Segmented
              label={t.viewLabel}
              options={(['campaigns', 'drops'] as const).map((value) => ({
                value,
                label: t.gameViews[value]
              }))}
              value={view}
              onChange={(value) =>
                navigate({
                  page: 'library',
                  gameId: game.id,
                  ...(value === 'drops' ? { view: value } : {})
                })
              }
            />
          </div>
        )}
        {game && view === 'drops' && (
          <Gallery
            drops={drops}
            games={new Set([game.key])}
            oneGame
            gameIdOf={() => undefined}
            now={now}
          />
        )}
        {game && view === 'campaigns' && (
          <>
            {platformsOf(game).length === 0 && <p className={empty}>{t.noCampaigns}</p>}
            <div className={columns}>
              {platformsOf(game).map((platform) => (
                <Column
                  key={platform}
                  game={game}
                  platform={platform}
                  source={sources.find((s) => s.platform === platform)}
                  moves={moves}
                  now={now}
                />
              ))}
            </div>
            {game.seen > game.campaigns.length && (
              <p className={muted}>{t.historyNote(game.seen - game.campaigns.length)}</p>
            )}
          </>
        )}
      </div>
    </>
  )
}
