// Collecting now, along the bottom (the design's App-Now): half the bar per signed-in platform.
import { useMutation } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { invoke } from '../ipc'
import { barStrings } from './bar-strings'
import { queueOf, useNow, useOpenExternal, usePause } from './data'
import { boxArtOf } from './drops/art'
import { count, hoursMinutes, progressText } from './format'
import { halfOf, haltWord, type Half as HalfView, type Owed } from './mini/model'
import styles from './NowBar.module.css'
import { CALLS, PLATFORM_INFO, type Platform } from './platform'
import { routeHref } from './router'
import type { PlatformState } from './sources'
import { Button } from './ui/Button'
import { ChannelPicker } from './ui/ChannelPicker'
import { Cover } from './ui/Cover'
import { DropPicture } from './ui/DropPicture'
import { Icon, type IconName } from './ui/Icon'
import { Placeholder } from './ui/Placeholder'
import { PlatformMark } from './ui/PlatformMark'
import { Popover } from './ui/Popover'
import { ProgressBar } from './ui/ProgressBar'
import { Spinner } from './ui/Spinner'
import ui from './ui/ui.module.css'
import { buttonClass } from './ui/button-class'

const t = barStrings.bar

function PauseButton(props: { platform: Platform; paused: boolean }): ReactNode {
  const { platform, paused } = props
  const { label, toggle, saving } = usePause(platform, paused)
  return (
    <Button
      variant={paused ? 'go' : 'plain'}
      className={styles['pause']}
      aria-label={label}
      title={label}
      disabled={saving}
      onClick={toggle}
    >
      <Icon name={paused ? 'play' : 'pause'} size={15} />
    </Button>
  )
}

function ChannelName(props: { platform: Platform; login: string; name: string }): ReactNode {
  const openExternal = useOpenExternal()
  const site = PLATFORM_INFO[props.platform]
  const url = site.channelUrl(props.login)
  return (
    <a
      className={styles['channel']}
      href={url}
      title={`Watch on ${site.name}`}
      onClick={(event) => {
        // The window never navigates; main opens it in the browser.
        event.preventDefault()
        openExternal(url)
      }}
    >
      {props.name}
    </a>
  )
}

/** The second line's button, over the state's words. */
function Fix(props: { label: string; run: () => void }): ReactNode {
  return (
    <Button className={styles['fix']} onClick={props.run}>
      {props.label}
    </Button>
  )
}

function Message(props: { icon?: IconName; amber?: boolean; children: ReactNode }): ReactNode {
  return (
    <span className={`${styles['message']} ${props.amber ? styles['amber'] : ''}`} role="status">
      {props.icon && <Icon name={props.icon} size={13} />}
      <span className={ui['cut']}>{props.children}</span>
    </span>
  )
}

function OwedButton(props: { owed: Owed }): ReactNode {
  const { count: n, tip } = props.owed
  return (
    <a
      className={styles['owed']}
      href={routeHref({ page: 'drops', target: 'link-to-claim' })}
      title={tip}
      aria-label={t.owedLabel(n)}
    >
      <Icon name="link" size={12} />
      <span className={ui['caps']}>{n}</span>
      <span className={`${ui['caps']} ${styles['wide']}`}>{t.toClaim}</span>
    </a>
  )
}

/** The session, problem and nothing-live buttons. */
function useFixes(platform: Platform): { signIn: () => void; reload: () => void } {
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const reload = useMutation({
    mutationFn: () => invoke(platform === 'kick' ? 'kick:reload' : 'miner:reload')
  })
  return { signIn: () => signIn.mutate(), reload: () => reload.mutate() }
}

function Lane(props: { half: Extract<HalfView, { kind: 'lane' }> }): ReactNode {
  const { half } = props
  const { platform, campaign, drop, minutes, channel, halt, unlinked, owed } = half
  const miner = half.state.miner!
  const { name } = PLATFORM_INFO[platform]
  const paused = halt === 'paused'
  const running = halt === undefined
  const fixes = useFixes(platform)
  const gamePage = routeHref({ page: 'library', gameId: `name:${campaign.game}` })
  const onDrops = routeHref({ page: 'drops', target: campaign.id })
  const watching = (running || paused) && channel
  const viewers = !paused && channel?.viewers !== undefined ? channel.viewers : undefined
  const art = boxArtOf(miner, campaign)
  return (
    <>
      <div className={styles['pair']} style={running ? undefined : { opacity: 0.6 }}>
        <a
          className={styles['coverLink']}
          href={gamePage}
          title={campaign.game}
          aria-label={t.gamePage(campaign.game)}
        >
          <Cover
            game={campaign.game}
            url={art}
            width={38}
            height={50}
            radius={4}
            letterSize={20}
            letterPadding="5px 6px"
          />
        </a>
        <a
          className={styles['item']}
          href={onDrops}
          title={drop.name}
          aria-label={t.showOnDrops(drop.name)}
        >
          <DropPicture
            name={drop.name}
            imageUrl={drop.imageUrl}
            state={running ? 'current' : 'waiting'}
            size={50}
            style={{ width: '100%', height: '100%' }}
          />
        </a>
      </div>
      <div className={styles['body']}>
        <div className={styles['line']}>
          <PlatformMark platform={platform} />
          <a className={`${styles['game']} ${ui['cut']}`} href={gamePage} title={campaign.game}>
            {campaign.game}
          </a>
          {unlinked && (
            <span
              className={styles['unlinked']}
              role="img"
              aria-label={t.notLinked}
              title={t.notLinkedTip}
            >
              <Icon name="unlink" size={13} />
            </span>
          )}
          <a className={`${styles['drop']} ${ui['cut']}`} href={onDrops} title={drop.name}>
            {drop.name}
          </a>
        </div>
        <div className={styles['sub']}>
          {halt === 'offline' && (
            <Message icon="wifiOff" amber>
              {t.offline}
            </Message>
          )}
          {halt === 'expired' && (
            <>
              <Message icon="warn" amber>
                {t.expired}
              </Message>
              <Fix label={t.signIn} run={fixes.signIn} />
            </>
          )}
          {halt === 'problem' && (
            <>
              <Message icon="warn" amber>
                <span className={styles['wide']}>{t.notAnswering(name)}</span>
                <span className={styles['narrow']}>{t.notAnsweringShort}</span>
              </Message>
              <Fix label={t.tryNow} run={fixes.reload} />
            </>
          )}
          {watching ? (
            <>
              <span className={ui['cut']}>
                <span className={`${ui['muted']} ${styles['wide']}`}>
                  {paused ? t.lastWatched : t.watching}{' '}
                </span>
                <ChannelName platform={platform} login={channel.login} name={channel.name} />
                {viewers !== undefined && (
                  <span className={`${ui['muted']} ${styles['wide']}`}>
                    {' · '}
                    {t.viewers(count(viewers))}
                  </span>
                )}
              </span>
              <Popover
                label={t.changeChannel}
                tooltip
                up
                gap={9}
                menu={false}
                buttonClass={buttonClass('plain', styles['change'])}
                button={
                  <>
                    <Icon name="swap" size={12} />
                    <span className={styles['wide']}>{t.change}</span>
                  </>
                }
              >
                {(close) => <ChannelPicker platform={platform} close={close} />}
              </Popover>
            </>
          ) : (
            running && miner.message && <Message>{miner.message}</Message>
          )}
          {owed && <OwedButton owed={owed} />}
        </div>
      </div>
      <div className={styles['progress']}>
        <div className={styles['times']}>
          <span>{progressText(minutes.watched, minutes.needed)}</span>
          <strong>{halt ? haltWord(halt) : hoursMinutes(minutes.left)}</strong>
        </div>
        <ProgressBar
          label={drop.name}
          value={(minutes.watched / Math.max(1, minutes.needed)) * 100}
          color={running ? undefined : 'var(--text-muted)'}
        />
      </div>
      {halt !== 'expired' && <PauseButton platform={platform} paused={paused} />}
    </>
  )
}

function Waiting(props: { half: Extract<HalfView, { kind: 'wait' }> }): ReactNode {
  const { platform, loading } = props.half
  return (
    <>
      <div className={styles['pair']} aria-hidden="true">
        <Placeholder width={38} height={50} />
        <span className={styles['waitItem']}>
          <Placeholder width={50} height={50} />
        </span>
      </div>
      <div className={styles['body']}>
        <div className={styles['line']}>
          <PlatformMark platform={platform} />
          <span className={`${styles['title']} ${ui['cut']}`} role="status">
            {loading ? t.loading : t.checkingSession}
          </span>
          <span className={styles['spinner']}>
            <Spinner />
          </span>
        </div>
      </div>
    </>
  )
}

function Idle(props: { half: Extract<HalfView, { kind: 'idle' }> }): ReactNode {
  const { platform, why, next, owed } = props.half
  const { name } = PLATFORM_INFO[platform]
  const fixes = useFixes(platform)
  const title = {
    nolive: t.nothingToWatch(name),
    empty: t.nothingToCollect(name),
    expired: t.expiredTitle(name),
    problem: t.notAnswering(name),
    offline: t.offlineTitle
  }[why]
  const second = {
    nolive: <Message>{t.checkEvery(platform)}</Message>,
    empty: next && <Message>{t.next(next)}</Message>,
    expired: <Fix label={t.signIn} run={fixes.signIn} />,
    problem: <Fix label={t.tryNow} run={fixes.reload} />,
    offline: null
  }[why]
  return (
    <>
      <span className={styles['gift']} aria-hidden="true">
        <Icon name="gift" size={23} />
      </span>
      <div className={styles['body']}>
        <div className={styles['line']}>
          <PlatformMark platform={platform} />
          <span className={`${styles['title']} ${ui['cut']}`} title={title}>
            {title}
          </span>
        </div>
        {(second || owed) && (
          <div className={styles['sub']}>
            {second}
            {why === 'nolive' && <Fix label={t.checkNow} run={fixes.reload} />}
            {owed && <OwedButton owed={owed} />}
          </div>
        )}
      </div>
    </>
  )
}

function Half(props: { half: HalfView }): ReactNode {
  const { half } = props
  return (
    <section className={styles['half']} aria-label={PLATFORM_INFO[half.platform].name}>
      {half.kind === 'lane' ? (
        <Lane half={half} />
      ) : half.kind === 'wait' ? (
        <Waiting half={half} />
      ) : (
        <Idle half={half} />
      )}
    </section>
  )
}

export function NowBar(props: {
  sources: readonly PlatformState[]
  settings: SettingsView
  /** Slides in (on Drops, once Current has scrolled away). */
  slide?: boolean
}): ReactNode {
  const { sources, settings } = props
  const now = useNow()
  const halves = sources.flatMap(
    (state) => halfOf(state, queueOf(settings, state.platform).paused, settings.lists, now) ?? []
  )
  if (halves.length === 0) return null
  return (
    <footer
      className={`${styles['bar']} ${props.slide ? styles['slide'] : ''}`}
      aria-label={t.label}
    >
      {halves.map((half) => (
        <Half key={half.platform} half={half} />
      ))}
    </footer>
  )
}
