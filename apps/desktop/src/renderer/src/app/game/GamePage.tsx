// A game's page (the design's App-Game): its banner, its group and numbers, then its campaigns as a
// list or as cards with the past ones under "Earlier", or the drops received from it.
import { gameKey, imageSrc } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { useLists, useOpenExternal, usePastCampaigns, type PlatformDrop } from '../data'
import { dateRange, NONE, hoursMinutes, timeWatched } from '../format'
import { claimedWhen } from '../library/gallery'
import { DropDialog } from '../library/DropDialog'
import { accountOf, platformsOf, type LibraryGame } from '../library/library'
import { timesKey, type CampaignTimes } from '../library/queue'
import type { LibraryData } from '../library/use-rows'
import { addGroup, placeOf, putGame } from '../lists'
import { PLATFORM_INFO, type PlatformCampaign, type PlatformChoice } from '../platform'
import { navigate } from '../router'
import type { PlatformState } from '../sources'
import { buttonClass } from '../ui/button-class'
import { Cover } from '../ui/Cover'
import { DropArt } from '../ui/DropArt'
import { DropPicture } from '../ui/DropPicture'
import { groupOptions } from '../ui/group-options'
import { Icon, type IconName } from '../ui/Icon'
import { MenuItem, MenuLabel, MenuRule } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import { Segmented } from '../ui/Segmented'
import ui from '../ui/ui.module.css'
import styles from './GamePage.module.css'
import {
  chipOf,
  claimedCount,
  dropLines,
  earlierCampaigns,
  liveCampaigns,
  type Chip,
  type DropLine
} from './model'
import { strings } from './strings'

const t = strings
type CampaignsView = 'list' | 'cards'

/** What the large dialog shows. */
interface Big {
  name: string
  imageUrl: string | undefined
  videoUrl?: string | undefined
  when: string
  tone: DropLine['tone']
  platform: PlatformCampaign['platform']
  campaign: string | undefined
}

const toneClass = (tone: DropLine['tone']): string =>
  tone === 'done' ? styles['done']! : tone === 'now' ? styles['now']! : styles['quiet']!

function StateChip(props: { chip: Chip }): ReactNode {
  return (
    <span className={`${styles['chip']} ${styles[`chip-${props.chip.tone}`] ?? ''}`}>
      {props.chip.text}
    </span>
  )
}

function Bar(props: { line: DropLine }): ReactNode {
  const { line } = props
  return (
    <span className={styles['bar']}>
      <b
        style={{
          width: `${line.needed ? (line.watched / line.needed) * 100 : 100}%`,
          background: line.state === 'claimed' ? 'var(--go)' : 'var(--accent)'
        }}
      />
    </span>
  )
}

const bigOf = (c: PlatformCampaign, line: DropLine): Big => ({
  name: line.drop.name,
  imageUrl: line.drop.imageUrl,
  when: line.status,
  tone: line.tone,
  platform: c.platform,
  campaign: c.name
})

/** The drops as rows, with the pointed-at one shown large beside them. */
function ListBody(props: { campaign: PlatformCampaign; lines: DropLine[] }): ReactNode {
  const { campaign: c, lines } = props
  const [picked, setPicked] = useState<string>()
  const shown =
    lines.find((l) => l.drop.id === picked) ??
    lines.find((l) => l.tone === 'now') ??
    lines.find((l) => l.state !== 'claimed') ??
    lines[0]
  return (
    <div className={styles['listBody']}>
      <div className={styles['rows']} data-keys="list">
        {lines.map((line) => (
          <button
            key={line.drop.id}
            type="button"
            className={styles['row']}
            aria-pressed={line === shown}
            onClick={() => setPicked(line.drop.id)}
            onMouseEnter={() => setPicked(line.drop.id)}
            onFocus={() => setPicked(line.drop.id)}
          >
            <span aria-hidden="true">
              <DropPicture
                name={line.drop.name}
                imageUrl={line.drop.imageUrl}
                state={line.state}
                size={38}
                tickRing="var(--section)"
              />
            </span>
            <span
              className={`${ui['grow']} ${ui['cut']} ${styles['dropName']}`}
              title={line.drop.name}
            >
              {line.drop.name}
            </span>
            <Bar line={line} />
            <span className={styles['minutes']}>{line.minutes}</span>
            <span className={`${styles['status']} ${toneClass(line.tone)}`}>{line.status}</span>
          </button>
        ))}
      </div>
      {shown && (
        <div className={styles['side']}>
          <div className={styles['preview']} aria-label={`${c.name}, ${shown.drop.name}`}>
            <span className={styles['previewStage']}>
              <span className={styles['fill']}>
                <DropArt url={shown.drop.imageUrl} size="large" turnable />
              </span>
            </span>
            <div className={styles['previewText']}>
              <div className={`${ui['cut']} ${styles['previewName']}`}>{shown.drop.name}</div>
              <div className={`${styles['previewStatus']} ${toneClass(shown.tone)}`}>
                {shown.status || shown.minutes}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function CardsBody(props: {
  campaign: PlatformCampaign
  lines: DropLine[]
  onBig: (big: Big) => void
}): ReactNode {
  const { campaign: c, lines, onBig } = props
  return (
    <div className={styles['cards']} data-keys="grid">
      {lines.map((line) => (
        <button
          key={line.drop.id}
          type="button"
          className={styles['dropCard']}
          onClick={() => onBig(bigOf(c, line))}
        >
          <span className={styles['cardStage']}>
            <span className={styles['fill']}>
              <DropArt url={line.drop.imageUrl} size="card" />
            </span>
          </span>
          <span className={styles['cardText']}>
            <span className={`${ui['cut']} ${styles['cardName']}`} title={line.drop.name}>
              {line.drop.name}
            </span>
            <Bar line={line} />
            <span className={styles['cardFoot']}>
              <span className={`${ui['grow']} ${styles['quiet']}`}>{line.minutes}</span>
              <span className={toneClass(line.tone)}>{line.status}</span>
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}

function Live(props: {
  campaign: PlatformCampaign
  times: CampaignTimes | undefined
  open: boolean
  onToggle: () => void
  view: CampaignsView
  onBig: (big: Big) => void
  now: number
}): ReactNode {
  const { campaign: c, times, open, view, now } = props
  const chip = chipOf(c, times, now)
  const lines = dropLines(c, times, now)
  return (
    <article className={styles['campaign']} aria-label={c.name}>
      <button
        type="button"
        className={styles['head']}
        aria-expanded={open}
        onClick={props.onToggle}
      >
        <Icon name="right" size={13} className={styles['chevron']} />
        <PlatformMark platform={c.platform} />
        <span className={`${ui['cut']} ${styles['campaignName']}`} title={c.name}>
          {c.name}
        </span>
        {chip && <StateChip chip={chip} />}
        <span className={ui['grow']} />
        {!open && (
          <span className={styles['pictures']}>
            {lines.map((line) => (
              <DropPicture
                key={line.drop.id}
                name={line.drop.name}
                imageUrl={line.drop.imageUrl}
                state={line.state}
                size={28}
                tick={false}
              />
            ))}
          </span>
        )}
        <span className={styles['dates']}>{dateRange(c.startsAt, c.endsAt)}</span>
        <span className={styles['got']}>{t.dropCount(claimedCount(c), c.drops.length)}</span>
      </button>
      {open &&
        (view === 'list' ? (
          <ListBody campaign={c} lines={lines} />
        ) : (
          <CardsBody campaign={c} lines={lines} onBig={props.onBig} />
        ))}
    </article>
  )
}

function Earlier(props: {
  campaign: PlatformCampaign
  open: boolean
  onToggle: () => void
  onBig: (big: Big) => void
  now: number
}): ReactNode {
  const { campaign: c, open, now } = props
  const claimed = c.drops.filter((d) => d.claimed)
  const chip: Chip =
    claimed.length === c.drops.length && c.drops.length > 0
      ? { text: t.completed, tone: 'done' }
      : { text: t.missed, tone: 'missed' }
  return (
    <div className={styles['past']}>
      <button
        type="button"
        className={styles['pastHead']}
        aria-expanded={open}
        onClick={props.onToggle}
      >
        <Icon name="right" size={13} className={styles['chevron']} />
        <PlatformMark platform={c.platform} />
        <span className={`${ui['cut']} ${styles['pastName']}`} title={c.name}>
          {c.name}
        </span>
        <span className={styles['pastState']}>
          <StateChip chip={chip} />
        </span>
        <span className={styles['pastPictures']}>
          {claimed.map((d) => (
            <DropPicture key={d.id} name={d.name} imageUrl={d.imageUrl} state="waiting" size={28} />
          ))}
        </span>
        <span className={styles['dates']}>{dateRange(c.startsAt, c.endsAt)}</span>
        <span className={styles['got']}>{t.dropCount(claimed.length, c.drops.length)}</span>
      </button>
      {open && claimed.length > 0 && (
        <div className={styles['pastCards']} data-keys="grid">
          {claimed.map((d) => (
            <button
              key={d.id}
              type="button"
              className={styles['dropCard']}
              onClick={() =>
                props.onBig({
                  name: d.name,
                  imageUrl: d.imageUrl,
                  when: d.claimedAt ? claimedWhen(d.claimedAt, now) : t.claimed,
                  tone: 'plain',
                  platform: c.platform,
                  campaign: c.name
                })
              }
            >
              <span className={styles['pastStage']}>
                <span className={styles['fill']}>
                  <DropArt url={d.imageUrl} size="card" />
                </span>
              </span>
              <span className={styles['pastText']}>
                <span className={`${ui['cut']} ${styles['cardName']}`} title={d.name}>
                  {d.name}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Received(props: {
  drops: readonly PlatformDrop[]
  onBig: (big: Big) => void
  now: number
}): ReactNode {
  const { drops, now } = props
  return (
    <div className={styles['received']} data-keys="grid">
      {drops.map((d) => (
        <button
          key={`${d.platform}:${d.id}`}
          type="button"
          className={`${styles['dropCard']} ${styles['receivedCard']}`}
          onClick={() =>
            props.onBig({
              name: d.name,
              imageUrl: d.imageUrl,
              videoUrl: d.videoUrl,
              when: claimedWhen(d.claimedAt, now),
              tone: 'plain',
              platform: d.platform,
              campaign: d.campaign
            })
          }
        >
          <span className={styles['receivedStage']}>
            <span className={styles['square']}>
              <DropArt url={d.imageUrl} size="card" />
            </span>
          </span>
          <span className={styles['receivedText']}>
            <span className={`${ui['cut']} ${styles['cardName']}`} title={d.name}>
              {d.name}
            </span>
            <span className={styles['receivedFrom']}>
              <PlatformMark platform={d.platform} />
              <span className={ui['cut']}>{claimedWhen(d.claimedAt, now)}</span>
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}

function Stat(props: { label: string; children: ReactNode }): ReactNode {
  return (
    <div>
      <div className={styles['statLabel']}>{props.label}</div>
      <div className={styles['statValue']}>{props.children}</div>
    </div>
  )
}

function GroupMenu(props: { game: LibraryGame }): ReactNode {
  const { game } = props
  const { lists, setLists } = useLists()
  const place = placeOf(lists, game.name)
  const options = groupOptions(lists)
  const name = options.find((o) => o.id === place)?.name ?? ''
  return (
    <Popover
      label={t.groupLabel(name)}
      buttonClass={buttonClass('primary', styles['group'])}
      width={236}
      button={
        <>
          <Icon name="groups" />
          <span className={`${ui['cut']} ${styles['groupName']}`}>{name}</span>
          <Icon name="down" size={13} />
        </>
      }
    >
      {(close) => (
        <>
          <MenuLabel>{t.priorityGroup}</MenuLabel>
          {options.map((o) => (
            <MenuItem
              key={o.id}
              checked={o.id === place}
              onClick={() => {
                close()
                if (o.id !== place) setLists(putGame(lists, game.name, o.id))
              }}
            >
              {o.name}
            </MenuItem>
          ))}
          <MenuRule />
          <MenuItem
            icon="plus"
            onClick={() => {
              close()
              const taken = new Set(lists.groups.map((g) => g.name))
              let group = t.newGroup
              for (let n = 2; taken.has(group); n++) group = t.numberedGroup(n)
              const id = crypto.randomUUID()
              setLists(putGame(addGroup(lists, id, group), game.name, id))
            }}
          >
            {t.newGroup}
          </MenuItem>
          <MenuItem
            icon="groups"
            onClick={() => {
              close()
              navigate({ page: 'priority', game: game.name })
            }}
          >
            {t.showInGroups}
          </MenuItem>
        </>
      )}
    </Popover>
  )
}

const iconViews: readonly { id: CampaignsView; icon: IconName; label: string }[] = [
  { id: 'list', icon: 'menu', label: t.list },
  { id: 'cards', icon: 'layout', label: t.cards }
]

const VIEW_KEY = 'tdc.game.view'
const storedView = (): CampaignsView => {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'list'
  } catch {
    return 'list'
  }
}

export function GamePage(props: {
  game: LibraryGame | undefined
  /** 'drops': the drops received. */
  view: 'drops' | undefined
  data: LibraryData
  times: ReadonlyMap<string, CampaignTimes>
  sources: readonly PlatformState[]
  now: number
}): ReactNode {
  const { game, data, times, now } = props
  const openExternal = useOpenExternal()
  const past = usePastCampaigns()
  const [platform, setPlatform] = useState<PlatformChoice>('both')
  const [view, setView] = useState<CampaignsView>(storedView)
  /** Campaigns opened or closed by hand; the first running one is open until then. */
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({})
  const [big, setBig] = useState<Big>()

  if (!game) {
    return <p className={styles['note']}>{data.loading ? t.loading : t.notFound}</p>
  }

  const on = (p: PlatformCampaign['platform']): boolean => platform === 'both' || p === platform
  const live = liveCampaigns(game.campaigns, times, now)
  const kept = past.filter((c) => gameKey(c.game) === game.key)
  const earlier = earlierCampaigns(game.campaigns, kept, live)
  const received = (data.drops ?? [])
    .filter((d) => gameKey(d.game) === game.key)
    .sort((a, b) => (b.claimedAt ?? '').localeCompare(a.claimedAt ?? ''))
  const platforms = platformsOf(game)
  const seen = Math.max(game.seen, live.length + earlier.length)
  const running = live.filter((c) => c.state === 'active').length

  const collecting = live
    .map((c) => times.get(timesKey(c.platform, c.id)))
    .find((x) => x?.state === 'collecting')
  const nextDue = collecting?.current ? collecting.due.get(collecting.current) : undefined
  const watched = data.watched.get(game.key) ?? 0
  const pagePlatform =
    platform !== 'both' ? platform : (live[0]?.platform ?? platforms[0] ?? 'twitch')
  const slug = game.on[pagePlatform]?.slug

  const isOpen = (key: string, first: boolean): boolean => toggled[key] ?? first
  const toggle = (key: string, open: boolean): void => setToggled({ ...toggled, [key]: !open })
  const shownLive = live.filter((c) => on(c.platform))
  const shownEarlier = earlier.filter((c) => on(c.platform))
  const shownReceived = received.filter((d) => on(d.platform))
  const gallery = props.view === 'drops'

  return (
    <>
      <div className={styles['banner']}>
        <div className={styles['art']}>
          {game.boxArtUrl && <img src={imageSrc(game.boxArtUrl)} alt="" />}
        </div>
        <div className={styles['bannerInner']}>
          <Cover
            game={game.name}
            url={game.boxArtUrl}
            width={78}
            height={104}
            radius={4}
            alt={game.name}
            className={styles['bannerCover']}
          />
          <div className={ui['grow']}>
            <h1 className={ui['cut']} title={game.name}>
              {game.name}
            </h1>
            <div className={styles['seen']}>{t.seen(seen, running)}</div>
          </div>
        </div>
      </div>
      <div className={styles['facts']}>
        <GroupMenu game={game} />
        <Stat label={t.nextDrop}>{nextDue === undefined ? NONE : hoursMinutes(nextDue)}</Stat>
        <Stat label={t.timeWatched}>{watched ? timeWatched(watched) : NONE}</Stat>
        <Stat label={t.dropsReceived}>{data.drops ? received.length : NONE}</Stat>
        <Stat label={t.accounts}>
          <span className={styles['accounts']}>
            {platforms.length === 0 && NONE}
            {platforms.map((p) => {
              const own = game.campaigns.filter((c) => c.platform === p)
              return (
                <span key={p}>
                  <PlatformMark platform={p} />
                  <span className={ui['caps']}>
                    {own.length ? t.account[accountOf({ ...game, campaigns: own })] : NONE}
                  </span>
                </span>
              )
            })}
          </span>
        </Stat>
        <span className={ui['grow']} />
        <div className={styles['actions']}>
          <button
            type="button"
            className={buttonClass()}
            onClick={() => navigate({ page: 'priority', game: game.name })}
          >
            <Icon name="groups" size={13} />
            {t.showInGroups}
          </button>
          <button
            type="button"
            className={`${ui['iconButton']} ${styles['external']}`}
            aria-label={t.dropsPage(game.name)}
            title={t.dropsPage(game.name)}
            onClick={() =>
              openExternal(
                PLATFORM_INFO[pagePlatform].gameUrl({ name: game.name, ...(slug ? { slug } : {}) })
              )
            }
          >
            <Icon name="external" size={13} />
          </button>
        </div>
      </div>
      <div className={styles['body']}>
        <div className={styles['toolbar']}>
          <Segmented
            label={t.show}
            options={[
              { value: 'campaigns', label: t.campaigns },
              { value: 'drops', label: t.received(received.length) }
            ]}
            value={gallery ? 'drops' : 'campaigns'}
            onChange={(value) =>
              navigate({
                page: 'library',
                gameId: game.id,
                ...(value === 'drops' ? { view: value } : {})
              })
            }
          />
          <Segmented<PlatformChoice>
            label={t.platform}
            options={[
              { value: 'both', label: t.both },
              { value: 'twitch', label: 'Twitch', mark: 'twitch' },
              { value: 'kick', label: 'Kick', mark: 'kick' }
            ]}
            value={platform}
            onChange={setPlatform}
          />
          <span className={ui['grow']} />
          {!gallery && (
            <div className={ui['seg']} role="group" aria-label={t.view} data-keys="row">
              {iconViews.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={styles['viewButton']}
                  aria-pressed={view === v.id}
                  aria-label={v.label}
                  title={v.label}
                  onClick={() => {
                    setView(v.id)
                    try {
                      window.localStorage.setItem(VIEW_KEY, v.id)
                    } catch {
                      // Remembered until the window closes.
                    }
                  }}
                >
                  <Icon name={v.icon} size={14} />
                </button>
              ))}
            </div>
          )}
        </div>
        {gallery ? (
          shownReceived.length > 0 ? (
            <Received drops={shownReceived} onBig={setBig} now={now} />
          ) : (
            <p className={styles['empty']}>{data.drops ? t.noDrops : t.loading}</p>
          )
        ) : (
          <div className={styles['campaigns']}>
            {shownLive.length === 0 && <p className={styles['empty']}>{t.noCampaigns}</p>}
            {shownLive.map((c, i) => {
              const key = timesKey(c.platform, c.id)
              const open = isOpen(key, i === 0)
              return (
                <Live
                  key={key}
                  campaign={c}
                  times={times.get(key)}
                  open={open}
                  onToggle={() => toggle(key, open)}
                  view={view}
                  onBig={setBig}
                  now={now}
                />
              )
            })}
            {shownEarlier.length > 0 && (
              <>
                <div className={styles['earlier']}>
                  <h2>{t.earlier}</h2>
                  <span>{t.campaignCount(shownEarlier.length)}</span>
                </div>
                <div className={styles['pastList']}>
                  {shownEarlier.map((c) => {
                    const key = timesKey(c.platform, c.id)
                    const open = isOpen(key, false)
                    return (
                      <Earlier
                        key={key}
                        campaign={c}
                        open={open}
                        onToggle={() => toggle(key, open)}
                        onBig={setBig}
                        now={now}
                      />
                    )
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      {big && (
        <DropDialog
          wide
          name={big.name}
          imageUrl={big.imageUrl}
          videoUrl={big.videoUrl}
          onClose={() => setBig(undefined)}
        >
          <div className={styles['dialogText']}>
            <div className={styles['dialogTop']}>
              <span className={`${ui['cut']} ${ui['grow']} ${styles['dialogName']}`}>
                {big.name}
              </span>
              <span className={`${styles['dialogWhen']} ${toneClass(big.tone)}`}>{big.when}</span>
            </div>
            <div className={styles['dialogFrom']}>
              <span className={ui['grow']} />
              <PlatformMark platform={big.platform} />
              {big.campaign}
            </div>
          </div>
        </DropDialog>
      )}
    </>
  )
}
