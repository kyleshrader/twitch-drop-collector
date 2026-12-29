// The players along the bottom of every page: what each platform is collecting, its channel, and
// Pause. A platform that isn't signed in has its sign-in here instead.
import { useMutation } from '@tanstack/react-query'
import { gameKey, type CampaignView, type MinerView, type SettingsView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { queueOf, queuePatch, useOpenExternal, useSettingsPatch } from './data'
import { channelsFor } from './drops/channels'
import { icons } from './icons'
import { ChannelLink, Cover, PlatformName, Popover, Truncated } from './parts'
import { CALLS, PLATFORM_INFO, type Platform } from './platform'
import styles from './Players.module.css'
import { routeHref } from './router'
import type { PlatformState } from './sources'
import { strings } from './strings'
import ui from './ui.module.css'

const t = strings.player
const Icon = icons
const {
  players,
  player,
  coverLink,
  playerCover,
  body,
  line,
  dropName,
  left,
  bar,
  barTwitch,
  barKick,
  sub,
  controls,
  round,
  slot,
  slotText,
  signIn: signInClass,
  signInTwitch,
  signInKick,
  code: codeClass
} = styles
const { btn, iconButton, menuItem, menuItemEnd, check, popHeading, note, separator, selectable } =
  ui

function ChannelPicker(props: {
  platform: Platform
  miner: MinerView
  campaign: CampaignView
}): ReactNode {
  const { platform, miner, campaign } = props
  const select = useMutation({ mutationFn: CALLS[platform].selectChannel })
  const relevant = channelsFor(campaign, miner.channels, miner.watching?.id)
  const label = t.change(PLATFORM_INFO[platform].name)
  return (
    <Popover
      label={label}
      buttonClass={iconButton}
      button={<Icon.change />}
      tip={label}
      align="end"
      up
      width={330}
    >
      {(close) => (
        <>
          <div className={popHeading}>{t.channelsFor(campaign.name)}</div>
          {relevant.length === 0 && <div className={note}>{t.noChannels}</div>}
          {relevant.map((c) =>
            c.unwatchable ? (
              <button key={c.id} type="button" className={menuItem} disabled>
                <Icon.channel />
                {c.displayName ?? c.login}
                <span className={menuItemEnd}>{t.unwatchable[c.unwatchable]}</span>
              </button>
            ) : (
              <button
                key={c.id}
                type="button"
                className={menuItem}
                onClick={() => {
                  select.mutate(c.id)
                  close()
                }}
              >
                <span className={check}>{miner.watching?.id === c.id && <Icon.check />}</span>
                {c.displayName ?? c.login}
                <span className={menuItemEnd}>
                  <Icon.viewers />
                  {(c.viewers ?? 0).toLocaleString()}
                </span>
              </button>
            )
          )}
          {miner.selected && (
            <>
              <hr className={separator} />
              <button
                type="button"
                className={menuItem}
                onClick={() => {
                  select.mutate(undefined)
                  close()
                }}
              >
                <Icon.undo />
                {t.letMinerChoose}
              </button>
            </>
          )}
          <div className={note}>{t.channelsNote}</div>
        </>
      )}
    </Popover>
  )
}

function PauseButton(props: { platform: Platform; paused: boolean }): ReactNode {
  const { platform, paused } = props
  const { save, saving } = useSettingsPatch()
  const { name } = PLATFORM_INFO[platform]
  const label = paused ? t.resume(name) : t.pause(name)
  return (
    <button
      type="button"
      className={round}
      aria-label={label}
      data-tip={label}
      disabled={saving}
      onClick={() => save(queuePatch(platform, { paused: !paused }))}
    >
      {paused ? <Icon.play /> : <Icon.pause />}
    </button>
  )
}

function SignInSlot(props: { state: PlatformState }): ReactNode {
  const { platform, auth } = props.state
  const { name } = PLATFORM_INFO[platform]
  const s = strings.signedOut
  const openExternal = useOpenExternal()
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const cancel = useMutation({ mutationFn: CALLS[platform].cancelSignIn })
  const code = auth?.status === 'signingIn' ? auth.deviceCode : undefined
  const status =
    !auth || auth.status === 'restoring'
      ? s.restoring
      : auth.status === 'signingIn'
        ? code
          ? s.waitingForCode
          : s.waiting(name)
        : (auth.status === 'signedOut' && auth.message) || s.status
  return (
    <section className={`${player} ${slot}`} aria-label={name}>
      <div className={slotText}>
        <PlatformName platform={platform} />
        <span role="status" data-testid={`${platform}-auth-status`}>
          {status}
        </span>
      </div>
      {code && (
        <>
          <strong className={`${codeClass} ${selectable}`} data-testid="device-code">
            {code.userCode}
          </strong>
          <button type="button" className={btn} onClick={() => openExternal(code.verificationUri)}>
            <Icon.external />
            {s.openActivate}
          </button>
        </>
      )}
      {auth?.status === 'signingIn' && (
        <button type="button" className={btn} onClick={() => cancel.mutate()}>
          {s.cancel}
        </button>
      )}
      {auth?.status === 'signedOut' && (
        <button
          type="button"
          className={`${signInClass} ${platform === 'kick' ? signInKick : signInTwitch}`}
          disabled={signIn.isPending}
          onClick={() => signIn.mutate()}
        >
          {s.signIn(name)}
        </button>
      )}
    </section>
  )
}

function Player(props: { state: PlatformState; settings: SettingsView }): ReactNode {
  const { platform, miner } = props.state
  const { name } = PLATFORM_INFO[platform]
  const paused = miner?.userPaused ?? queueOf(props.settings, platform).paused
  const campaign = paused
    ? undefined
    : miner?.campaigns.find((c) => c.id === miner.active?.campaignId)

  if (!miner || !campaign) {
    const heading = paused
      ? t.paused
      : !miner || miner.status === 'loading'
        ? t.loading
        : (miner.message ?? t.idle)
    return (
      <section className={player} aria-label={name}>
        <div className={body}>
          <span className={dropName} role="status">
            {heading}
          </span>
          <div className={sub}>
            <PlatformName platform={platform} />
          </div>
        </div>
        {miner && miner.status !== 'stopped' && (
          <div className={controls}>
            <PauseButton platform={platform} paused={paused} />
          </div>
        )}
      </section>
    )
  }

  const drop = campaign.drops.find((d) => d.id === miner.active?.drop?.id) ?? miner.active?.drop
  const channel = miner.watching
  const percent = drop ? Math.min(100, (drop.minutes / Math.max(1, drop.requiredMinutes)) * 100) : 0
  const gameId = `name:${campaign.game}`
  return (
    <section className={player} aria-label={name} data-game={gameKey(campaign.game)}>
      <a
        className={coverLink}
        href={routeHref({ page: 'library', gameId })}
        aria-label={strings.upNext.openGame(campaign.game)}
      >
        <Cover game={campaign.game} url={campaign.boxArtUrl} size={playerCover} />
      </a>
      <div className={body}>
        <div className={line}>
          <Truncated text={drop?.name ?? campaign.name} className={dropName} selectable />
          {drop && <span className={left}>{t.left(drop.requiredMinutes - drop.minutes)}</span>}
        </div>
        {drop && (
          <div
            className={`${bar} ${platform === 'kick' ? barKick : barTwitch}`}
            role="progressbar"
            aria-label={drop.name}
            aria-valuemin={0}
            aria-valuemax={drop.requiredMinutes}
            aria-valuenow={Math.floor(drop.minutes)}
          >
            <i style={{ width: `${percent}%` }} />
          </div>
        )}
        <div className={sub}>
          <PlatformName platform={platform} />
          <span>
            {channel ? (
              <>
                {t.watching(campaign.game)}{' '}
                <ChannelLink platform={platform} login={channel.login} name={channel.displayName} />
              </>
            ) : (
              campaign.game
            )}
          </span>
        </div>
      </div>
      <div className={controls}>
        {channel && <ChannelPicker platform={platform} miner={miner} campaign={campaign} />}
        <PauseButton platform={platform} paused={false} />
      </div>
    </section>
  )
}

export function Players(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
}): ReactNode {
  return (
    <footer className={players}>
      {props.sources.map((state) =>
        state.signedIn ? (
          <Player key={state.platform} state={state} settings={props.settings} />
        ) : (
          <SignInSlot key={state.platform} state={state} />
        )
      )}
    </footer>
  )
}
