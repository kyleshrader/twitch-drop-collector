// A game's page (the design's App-Game): its banner, its group and numbers, then its campaigns as a
// list or as cards with the past ones under "Earlier", or the drops received from it.
import { gameKey, imageSrc } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { useSettings } from '../../live'
import {
  miningOf,
  queueOf,
  queuePatch,
  useLists,
  usePastCampaigns,
  usePutGame,
  useSettingsPatch,
  type PlatformDrop
} from '../data'
import { listStrings } from '../drops/lists-strings'
import { stoppedOf } from '../drops/model'
import { includePatch } from '../drops/queue-actions'
import { dateRange, NONE, hoursMinutes, timeWatched } from '../format'
import { claimedWhen } from '../library/gallery'
import type { LibraryGame } from '../library/library'
import { timesKey, type CampaignTimes } from '../library/queue'
import type { LibraryData } from '../library/use-rows'
import { linkOf, owed, useLinkAccount, useNeverLink } from '../linking'
import {
  addGroup,
  EXCLUDED,
  isCollectedOn,
  NOT_SET,
  placeOf,
  putGame,
  setCollectedOn
} from '../lists'
import {
  PLATFORM_INFO,
  PLATFORMS,
  type Platform,
  type PlatformCampaign,
  type PlatformChoice
} from '../platform'
import { navigate } from '../router'
import type { PlatformState } from '../sources'
import { buttonClass } from '../ui/button-class'
import { Cover } from '../ui/Cover'
import { letterCover } from '../ui/cover-art'
import { DropArt } from '../ui/DropArt'
import { DropPicture } from '../ui/DropPicture'
import { groupOptions } from '../ui/group-options'
import { Icon, type IconName } from '../ui/Icon'
import { LookUpButtons } from '../ui/LookUp'
import { MenuItem, MenuLabel, MenuRule } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import { Segmented } from '../ui/Segmented'
import { Spinner } from '../ui/Spinner'
import { Switch } from '../ui/Switch'
import ui from '../ui/ui.module.css'
import { CampaignHead } from './Campaign'
import { DropCard, type Big } from './DropCard'
import styles from './GamePage.module.css'
import {
  dropLines,
  leftOut,
  earlierCampaigns,
  liveCampaigns,
  rowOf,
  type DropLine,
  type Row,
  type RowFix
} from './model'
import { strings } from './strings'
import { Viewer } from './Viewer'

const t = strings
type CampaignsView = 'list' | 'cards'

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

const toneClass = (tone: DropLine['tone']): string => styles[`tone-${tone}`] ?? ''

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
            <Viewer
              key={shown.drop.id}
              url={shown.drop.imageUrl}
              className={styles['previewStage']}
            />
            <div className={styles['previewText']}>
              <div className={`${ui['cut']} ${styles['previewName']}`}>{shown.drop.name}</div>
              <div className={styles['previewFoot']}>
                <span className={`${ui['grow']} ${styles['quiet']}`}>{shown.minutes}</span>
                <span className={toneClass(shown.tone)}>{shown.status}</span>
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
  row: Row | undefined
  game: string
  times: CampaignTimes | undefined
  open: boolean
  onToggle: () => void
  onFix: (fix: RowFix) => void
  onCollect: () => void
  view: CampaignsView
  onBig: (big: Big) => void
  now: number
}): ReactNode {
  const { campaign: c, open, view } = props
  const lines = dropLines(c, props.times, props.now)
  return (
    <article className={styles['campaign']} aria-label={c.name}>
      <CampaignHead
        campaign={c}
        row={props.row}
        game={props.game}
        lines={lines}
        open={open}
        onToggle={props.onToggle}
        onFix={props.onFix}
        onCollect={props.onCollect}
      />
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
  const all = claimed.length === c.drops.length && c.drops.length > 0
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
          {/* One that left the list early isn't missed until its last day has passed. */}
          {(all || Date.parse(c.endsAt) <= now) && (
            <span className={`${styles['chip']} ${styles[all ? 'chip-done' : 'chip-missed']}`}>
              {all ? t.completed : t.missed}
            </span>
          )}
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
  const put = usePutGame()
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
                put(game.name, o.id)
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

/** A platform's block in the bar: its switch, and whether the account is linked. */
function PlatformBlock(props: {
  game: LibraryGame
  platform: Platform
  sources: readonly PlatformState[]
  /** Twitch or Kick has had a campaign for the game. */
  has: boolean
}): ReactNode {
  const { game, platform, sources, has } = props
  const { lists, setLists } = useLists()
  const linkAccount = useLinkAccount()
  const { name } = PLATFORM_INFO[platform]
  const on = isCollectedOn(lists, game.name, platform)
  const link = linkOf(sources, lists, game.name, platform)
  const checking = link.check?.state === 'checking' && link.state !== 'linked'
  const linked = has && (link.state === 'linked' || link.check?.state === 'linked')
  // Kick doesn't always say whether an account is linked.
  const unsure = has && !linked && !checking && link.unsure === true
  const offer = has && !linked && !checking && (link.state !== 'unknown' || unsure)
  return (
    <div className={styles['platform']}>
      <div className={styles['platformTop']}>
        <PlatformMark platform={platform} decorative />
        <span className={styles['platformName']}>{name}</span>
        {has && (
          <Switch
            size="sm"
            checked={on}
            label={t.collectLabel(game.name, name)}
            title={t.switchTip(name, on)}
            style={{ marginLeft: 3, ...(on ? { background: SWITCH_ON[platform] } : {}) }}
            onChange={(next) => setLists(setCollectedOn(lists, game.name, platform, next))}
          />
        )}
      </div>
      <div className={styles['platformState']} role="status">
        {checking && (
          <>
            <Spinner size={12} />
            <span>{t.checking}</span>
          </>
        )}
        {linked && !checking && (
          <>
            <Icon name="check" size={12} className={styles['done']} />
            <span>{t.linked}</span>
          </>
        )}
        {!has && <span>{t.noDropsYet}</span>}
        {unsure && (
          <span
            className={styles['unsure']}
            role="img"
            aria-label={listStrings.unsureLink}
            title={listStrings.unsureLink}
          >
            <Icon name="circleHelp" size={13} />
          </span>
        )}
        {offer && (
          <button
            type="button"
            className={styles['link']}
            title={t.linkTip}
            onClick={() => linkAccount(game.name, platform, link.url)}
          >
            {t.linkAccount}
            <Icon name="external" size={12} />
          </button>
        )}
      </div>
    </div>
  )
}

const SWITCH_ON: Record<Platform, string> = {
  twitch: 'var(--twitch-solid)',
  kick: 'var(--kick-switch)'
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
  const { game, data, times, sources, now } = props
  const past = usePastCampaigns()
  const settings = useSettings()
  const { lists, setLists } = useLists()
  const { save } = useSettingsPatch()
  // Collect now words its own failure, by the campaign's name.
  const [starting, setStarting] = useState('')
  const { save: start } = useSettingsPatch({ failText: t.couldntStart(starting) })
  const linkAccount = useLinkAccount()
  const { askAgain } = useNeverLink()
  const [platform, setPlatform] = useState<PlatformChoice>('both')
  const [view, setView] = useState<CampaignsView>(storedView)
  /** Campaigns opened or closed by hand; the first running one is open until then. */
  const [toggled, setToggled] = useState<Readonly<Record<string, boolean>>>({})
  const [big, setBig] = useState<Big>()

  if (!game) {
    return <p className={styles['note']}>{data.loading ? t.loading : t.notFound}</p>
  }

  const on = (p: Platform): boolean => platform === 'both' || p === platform
  const live = liveCampaigns(game.campaigns, times, now)
  const kept = past.filter((c) => gameKey(c.game) === game.key)
  const earlier = earlierCampaigns(game.campaigns, kept, live)
  const received = (data.drops ?? [])
    .filter((d) => gameKey(d.game) === game.key)
    .sort((a, b) => (b.claimedAt ?? '').localeCompare(a.claimedAt ?? ''))
  const seen = Math.max(game.seen, live.length + earlier.length)
  const running = live.filter((c) => c.state === 'active').length
  const fresh = seen === 0
  const shownSources = sources.filter((s) => s.present)
  const platforms = shownSources.length ? shownSources.map((s) => s.platform) : PLATFORMS.slice()
  const hasDrops = (p: Platform): boolean =>
    [...live, ...earlier].some((c) => c.platform === p) || (game.seen > 0 && !!game.on[p]?.id)

  const watched = data.watched.get(game.key) ?? 0
  const place = placeOf(lists, game.name)

  const rowFor = (c: PlatformCampaign): Row | undefined => {
    const source = sources.find((s) => s.platform === c.platform)
    if (!settings) return undefined
    const queue = source?.miner?.queue
    const entry = [...(queue?.pieces ?? []), ...(queue?.excluded ?? [])]
      .flatMap((piece) => piece.entries)
      .find((e) => e.campaignId === c.id)
    const mining = miningOf(settings, c.platform)
    const watching = source?.miner?.watching
    return rowOf({
      campaign: c,
      // With no live channel to watch, nothing in the queue has a start time.
      times:
        source?.expired ||
        (source?.miner &&
          stoppedOf({
            platform: c.platform,
            miner: source.miner,
            expired: false,
            paused: source.miner.userPaused === true
          }) === 'nolive')
          ? undefined
          : times.get(timesKey(c.platform, c.id)),
      expired: source?.expired ?? false,
      notMined: entry?.notMined,
      now,
      channel: watching?.displayName ?? watching?.login,
      game: game.name,
      platformName: PLATFORM_INFO[c.platform].name,
      excluded: place === EXCLUDED,
      notSet: place === NOT_SET,
      platformOff: !isCollectedOn(lists, game.name, c.platform),
      skipped: queueOf(settings, c.platform).skipped?.includes(c.id) ?? false,
      never: linkOf(sources, lists, game.name, c.platform).state === 'never',
      owedUntil: owed(source?.miner, now).find((o) => o.campaign.id === c.id)?.claimUntil,
      inGroup: place !== NOT_SET && place !== EXCLUDED,
      enableUnlinked: mining.enableUnlinked,
      enableBadges: mining.enableBadgesEmotes,
      priorityOnly: mining.priorityMode === 'priorityOnly'
    })
  }
  const timesOf = (c: PlatformCampaign): CampaignTimes | undefined => {
    const state = rowFor(c)?.state
    return state && leftOut(state) ? undefined : times.get(timesKey(c.platform, c.id))
  }
  const collecting = live.map(timesOf).find((x) => x?.state === 'collecting')
  const nextDue = collecting?.current ? collecting.due.get(collecting.current) : undefined

  const fix = (c: PlatformCampaign, kind: RowFix): void => {
    if (kind === 'link' || kind === 'linkOwed') linkAccount(game.name, c.platform, c.linkUrl)
    else if (kind === 'include') setLists(putGame(lists, game.name, NOT_SET))
    else if (kind === 'turnOn') setLists(setCollectedOn(lists, game.name, c.platform, true))
    else if (kind === 'askAgain') askAgain(game.name, c.platform)
    else if (kind === 'settings') navigate({ page: 'settings' })
    else if (settings) save(includePatch(settings, c.platform, c.id))
  }

  const isOpen = (key: string, first: boolean): boolean => toggled[key] ?? first
  const toggle = (key: string, open: boolean): void => setToggled({ ...toggled, [key]: !open })
  const shownLive = live.filter((c) => on(c.platform))
  const shownEarlier = earlier.filter((c) => on(c.platform))
  const shownReceived = received.filter((d) => on(d.platform))
  const gallery = props.view === 'drops'
  const art = letterCover(game.name)

  return (
    <>
      <div className={styles['banner']}>
        <div
          className={styles['art']}
          style={game.boxArtUrl ? undefined : { background: art.background }}
        >
          {game.boxArtUrl && <img src={imageSrc(game.boxArtUrl)} alt="" />}
        </div>
        <div className={styles['bannerInner']}>
          <Cover
            game={game.name}
            url={game.boxArtUrl}
            width={78}
            height={104}
            radius={4}
            letterSize={38}
            letterPadding="8px 10px"
            alt={game.name}
            className={styles['bannerCover']}
          />
          <div className={ui['grow']}>
            <h1 className={ui['cut']} title={game.name}>
              {game.name}
            </h1>
            <div className={styles['seen']}>{fresh ? t.noCampaignsYet : t.seen(seen, running)}</div>
          </div>
          <div className={styles['lookUp']}>
            <LookUpButtons game={game.name} look="buttons" />
          </div>
        </div>
      </div>
      <div className={styles['facts']}>
        <GroupMenu game={game} />
        {platforms.map((p) => (
          <PlatformBlock key={p} game={game} platform={p} sources={sources} has={hasDrops(p)} />
        ))}
        <span className={styles['divider']} aria-hidden="true" />
        <Stat label={t.nextDrop}>{nextDue === undefined ? NONE : hoursMinutes(nextDue)}</Stat>
        <Stat label={t.timeWatched}>{watched ? timeWatched(watched) : NONE}</Stat>
        <Stat label={t.dropsReceived}>{data.drops ? received.length : NONE}</Stat>
        <span className={ui['grow']} />
        <button
          type="button"
          className={`${ui['iconButton']} ${styles['inGroups']}`}
          aria-label={t.showInGroups}
          title={t.showInGroups}
          onClick={() => navigate({ page: 'priority', game: game.name })}
        >
          <Icon name="groups" />
        </button>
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
          {!gallery && !fresh && (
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
            <div className={styles['empty']}>{data.drops ? t.noDrops : t.loading}</div>
          )
        ) : (
          <div className={styles['campaigns']}>
            {fresh && <div className={styles['empty']}>{t.noCampaigns}</div>}
            {shownLive.map((c, i) => {
              const key = timesKey(c.platform, c.id)
              const open = isOpen(key, i === 0)
              return (
                <Live
                  key={key}
                  campaign={c}
                  row={rowFor(c)}
                  game={game.name}
                  times={timesOf(c)}
                  onFix={(kind) => fix(c, kind)}
                  onCollect={() => {
                    setStarting(c.name)
                    start(queuePatch(c.platform, { focus: c.id }))
                  }}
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
      {big && <DropCard big={big} onClose={() => setBig(undefined)} />}
    </>
  )
}
