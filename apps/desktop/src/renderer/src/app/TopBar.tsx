// The top bar (the design's App-Bar): the pages, notifications, an avatar per signed-in platform
// and the arrow's menu. One panel is open at a time.
import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'
import { invoke } from '../ipc'
import { useMiniPlayer } from '../live'
import { signOutOf } from './accounts'
import { barStrings } from './bar-strings'
import { useOpenExternal } from './data'
import { ago, count, NONE } from './format'
import { NoticeList } from './Notifications'
import { CALLS, PLATFORM_INFO, type Platform } from './platform'
import { navigate, routeHref, type Route } from './router'
import type { PlatformState } from './sources'
import { strings } from './strings'
import styles from './TopBar.module.css'
import { TopPanel } from './TopPanel'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Face } from './ui/Face'
import { Icon, type IconName } from './ui/Icon'
import { MenuRule } from './ui/menu'
import { PlatformMark } from './ui/PlatformMark'
import { useDismiss } from './ui/popover-hooks'
import { Spinner } from './ui/Spinner'
import ui from './ui/ui.module.css'
import { useNotices } from './use-notices'

const t = barStrings.menu
const a = barStrings.account

/** Alt and the tab's place, as keyboard.ts has them. */
const TABS = [
  { page: 'library', label: strings.nav.library, key: 1 },
  { page: 'drops', label: strings.nav.drops, key: 2 },
  { page: 'history', label: strings.nav.history, key: 3 }
] as const

type Show = '' | 'bell' | 'menu' | `hover-${Platform}` | `account-${Platform}`

/** Signing in again after the session ran out still counts as expired. */
const isExpired = (state: PlatformState): boolean =>
  state.expired || (state.auth?.status === 'signingIn' && !!state.miner?.campaigns.length)

const isRestoring = (state: PlatformState): boolean => state.auth?.status === 'restoring'

const loginOf = ({ face }: PlatformState): string => face?.login ?? ''

function Item(props: {
  icon: IconName
  external?: boolean
  checked?: boolean
  className?: string | undefined
  onClick: () => void
  children: ReactNode
}): ReactNode {
  const { checked } = props
  return (
    <button
      type="button"
      className={`${ui['item']} ${props.className ?? ''}`}
      {...(checked === undefined ? {} : { role: 'menuitemcheckbox', 'aria-checked': checked })}
      onClick={props.onClick}
    >
      <Icon name={props.icon} />
      <span className={ui['grow']}>{props.children}</span>
      {props.external && <Icon name="external" size={13} />}
      {checked && <Icon name="check" size={13} style={{ color: 'var(--accent-text)' }} />}
    </button>
  )
}

function AccountItems(props: {
  state: PlatformState
  /** The avatar's menu names the platform in each item. */
  named: boolean
  close: () => void
  signOut: () => void
}): ReactNode {
  const { state, named, close } = props
  const { platform } = state
  const site = PLATFORM_INFO[platform]
  const openExternal = useOpenExternal()
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const expired = isExpired(state)
  const open = (url: string) => () => {
    close()
    openExternal(url)
  }
  return (
    <>
      {expired && (
        <>
          <Item
            icon="logIn"
            className={styles['signInAgain']}
            onClick={() => {
              close()
              signIn.mutate()
            }}
          >
            {t.signInAgain}
          </Item>
          {named && <MenuRule />}
        </>
      )}
      <Item icon="gift" external onClick={open(site.campaignsUrl)}>
        {named ? t.platformDropsPage(site.name) : t.dropsPage}
      </Item>
      <Item icon="box" external onClick={open(site.inventoryUrl)}>
        {named ? t.platformInventory(site.name) : t.inventory}
      </Item>
      {!isRestoring(state) && (
        <>
          {named && <MenuRule />}
          <Item
            icon="logOut"
            onClick={() => {
              close()
              props.signOut()
            }}
          >
            {named ? t.signOutOf(site.name) : t.signOut}
          </Item>
        </>
      )}
    </>
  )
}

function Account(props: {
  state: PlatformState
  now: number
  show: Show
  setShow: (show: Show) => void
  byKeyboard: boolean
  signOut: () => void
}): ReactNode {
  const { state, now, show, setShow, byKeyboard } = props
  const { platform, auth, miner } = state
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const avatar = useRef<HTMLButtonElement>(null)
  const expired = isExpired(state)
  const { name } = PLATFORM_INFO[platform]
  const login = loginOf(state)
  const menu = show === `account-${platform}`
  const hover = show === `hover-${platform}`
  const enter = (): void => {
    if (show === '' || show.startsWith('hover')) setShow(`hover-${platform}`)
  }
  const leave = (): void => {
    if (hover) setShow('')
  }
  const label = a.button(name, login, expired)
  const watching = expired ? undefined : (miner?.watching?.displayName ?? miner?.watching?.login)
  const unchecked = isRestoring(state) || (auth?.status === 'signedIn' && !auth.verified)
  return (
    <div
      className={[
        styles['anchor'],
        platform === 'kick' ? styles['kick'] : '',
        expired ? styles['expired'] : ''
      ].join(' ')}
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      <button
        ref={avatar}
        type="button"
        className={styles['avatar']}
        aria-label={label}
        aria-expanded={menu}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && enter()}
        onBlur={(e) => {
          // Tabbing into the card's own button keeps it open.
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget)) leave()
        }}
        onClick={() => setShow(menu ? '' : `account-${platform}`)}
      >
        <Face login={login} url={state.face?.url} className={styles['face']} />
        {expired && (
          <span className={styles['expiredBadge']} aria-hidden="true">
            <span className={ui['caps']}>!</span>
          </span>
        )}
      </button>
      {(menu || hover) && (
        <div className={styles['cardWrap']}>
          <div
            className={`${ui['pop']} ${styles['accountCard']}`}
            role={menu ? 'dialog' : 'tooltip'}
            aria-label={label}
            {...(menu ? { 'data-keys': 'menu' } : {})}
          >
            <div className={styles['cardHead']}>
              <Face login={login} url={state.face?.url} className={styles['face']} />
              <div className={ui['grow']}>
                <div className={styles['platformName']}>
                  <PlatformMark platform={platform} decorative />
                  <span className={ui['caps']}>{name}</span>
                </div>
                <div className={`${styles['accountName']} ${ui['cut']}`}>{login}</div>
              </div>
            </div>
            {menu ? (
              <div className={ui['menu']} ref={(el) => void (byKeyboard && focusFirst(el))}>
                <AccountItems
                  state={state}
                  named
                  close={() => setShow('')}
                  signOut={() => {
                    // The question returns focus here: the menu is gone by then.
                    avatar.current?.focus()
                    props.signOut()
                  }}
                />
              </div>
            ) : (
              <>
                <dl className={styles['facts']}>
                  <dt>{a.watching}</dt>
                  <dd className={ui['cut']}>{watching ?? a.nothing}</dd>
                  <dt>{a.session}</dt>
                  <dd className={expired ? styles['amber'] : undefined}>
                    {expired ? a.expired : unchecked ? a.unchecked : a.valid}
                  </dd>
                  <dt>{a.lastSync}</dt>
                  <dd>{miner?.lastSyncAt ? ago(miner.lastSyncAt, now) : NONE}</dd>
                  <dt>{a.drops}</dt>
                  <dd>
                    {miner?.dropsThisMonth === undefined ? NONE : count(miner.dropsThisMonth)}
                  </dd>
                </dl>
                {expired && (
                  <div className={styles['cardSignIn']}>
                    <Button variant="fix" onClick={() => signIn.mutate()}>
                      {t.signInAgain}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

const focusFirst = (el: HTMLElement | null): void => {
  if (el && !el.contains(document.activeElement)) el.querySelector('button')?.focus()
}

function PlatformSection(props: {
  state: PlatformState
  close: () => void
  signOut: () => void
}): ReactNode {
  const { state, close } = props
  const { platform, auth } = state
  const { name } = PLATFORM_INFO[platform]
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const cancel = useMutation({ mutationFn: CALLS[platform].cancelSignIn })
  const waiting = auth?.status === 'signingIn'
  const expired = !waiting && isExpired(state)
  const signedIn = !waiting && (auth?.status === 'signedIn' || expired)
  const who = expired
    ? t.expired
    : waiting
      ? t.signingIn
      : signedIn
        ? loginOf(state)
        : auth?.status === 'signedOut'
          ? t.signedOut
          : ''
  return (
    <div className={styles['section']} role="group" aria-label={name}>
      <div className={`${styles['sectionHead']} ${platform === 'kick' ? styles['kickHead'] : ''}`}>
        <PlatformMark platform={platform} large decorative />
        <span className={styles['platformName']}>
          <span className={ui['caps']}>{name}</span>
        </span>
        <span className={styles['headSpace']} />
        {expired && <Icon name="warn" size={13} className={styles['headWarn']} />}
        <span
          className={[
            styles['who'],
            ui['cut'],
            expired ? styles['whoExpired'] : signedIn ? '' : styles['whoMuted']
          ].join(' ')}
          title={who}
          role="status"
        >
          {who}
        </span>
      </div>
      <div className={ui['menu']}>
        {signedIn && (
          <AccountItems state={state} named={false} close={close} signOut={props.signOut} />
        )}
        {waiting && (
          <>
            <div className={styles['waiting']} role="status">
              <Spinner />
              {t.waiting(name)}
            </div>
            <Item
              icon="external"
              onClick={() =>
                void invoke(platform === 'kick' ? 'kick:showSignIn' : 'auth:showSignIn')
              }
            >
              {t.showWindow}
            </Item>
            <Item icon="x" onClick={() => cancel.mutate()}>
              {t.cancel}
            </Item>
          </>
        )}
        {auth?.status === 'signedOut' && !expired && (
          <Item icon="logIn" onClick={() => signIn.mutate()}>
            {t.signIn(name)}
          </Item>
        )}
      </div>
    </div>
  )
}

function AppItems(props: { close: () => void }): ReactNode {
  const quit = useMutation({ mutationFn: () => invoke('app:quit') })
  const toggle = useMutation({ mutationFn: () => invoke('miniPlayer:toggle') })
  const miniOpen = useMiniPlayer()?.open ?? false
  const go = (to: Route) => () => {
    props.close()
    navigate(to)
  }
  return (
    <div className={ui['menu']}>
      <Item icon="pip" checked={miniOpen} onClick={() => toggle.mutate()}>
        {t.mini}
      </Item>
      <Item icon="settings" onClick={go({ page: 'settings' })}>
        {t.settings}
      </Item>
      <Item icon="groups" onClick={go({ page: 'priority' })}>
        {t.groups}
      </Item>
      <Item icon="note" onClick={go({ page: 'updateNotes' })}>
        {t.notes}
      </Item>
      <Item
        icon="power"
        onClick={() => {
          props.close()
          quit.mutate()
        }}
      >
        {t.quit}
      </Item>
    </div>
  )
}

function SignOutQuestion(props: { platform: Platform; close: () => void }): ReactNode {
  const { platform, close } = props
  const { name } = PLATFORM_INFO[platform]
  const s = barStrings.signOut
  return (
    <Dialog
      title={s.title(name)}
      body={s.body(name)}
      safe={{ label: s.cancel, onClick: close }}
      confirm={{
        label: s.confirm,
        onClick: () => {
          signOutOf(platform)
          close()
        }
      }}
    />
  )
}

export function TopBar(props: {
  route: Route
  sources: readonly PlatformState[]
  now: number
}): ReactNode {
  const { route, sources, now } = props
  const [show, setShow] = useState<Show>('')
  const [byKeyboard, setByKeyboard] = useState(false)
  const [asking, setAsking] = useState<Platform>()
  const right = useRef<HTMLDivElement>(null)
  const arrow = useRef<HTMLButtonElement>(null)
  useDismiss(right, show !== '', () => setShow(''))
  const notices = useNotices(sources, route, now)
  const total = notices.notices.length
  const toggle = (which: Show) => (event: React.MouseEvent) => {
    setByKeyboard(event.detail === 0)
    setShow(show === which ? '' : which)
  }
  // Both open from the Library and belong to it.
  const current = route.page === 'newGames' || route.page === 'priority' ? 'library' : route.page
  return (
    <header className={styles['top']}>
      <div className={styles['brand']}>
        <span className={styles['appMark']} aria-hidden="true">
          <Icon name="brand" size={13} stroke={2.6} />
        </span>
        {strings.brand}
      </div>
      <nav className={styles['nav']} aria-label={strings.nav.label}>
        {TABS.map(({ page, label, key }) => (
          <a
            key={page}
            className={styles['tab']}
            href={routeHref({ page })}
            title={barStrings.nav.tip(label, key)}
            aria-current={current === page ? 'page' : undefined}
            aria-keyshortcuts={`Alt+${key}`}
          >
            {label}
          </a>
        ))}
      </nav>
      <div className={styles['spacer']} />
      <div className={styles['right']} ref={right}>
        <div className={styles['anchor']}>
          <button
            type="button"
            className={`${ui['iconButton']} ${styles['bell']}`}
            aria-label={barStrings.notices.button(total)}
            title={barStrings.notices.title}
            aria-expanded={show === 'bell'}
            onClick={toggle('bell')}
          >
            <Icon name="bell" size={18} />
            {total > 0 && (
              <span className={styles['bellCount']} aria-hidden="true">
                <span className={ui['caps']}>{total}</span>
              </span>
            )}
          </button>
          {show === 'bell' && (
            <TopPanel
              label={barStrings.notices.title}
              className={styles['notices']}
              focus={byKeyboard}
              fitted
            >
              <NoticeList notices={notices} close={() => setShow('')} />
            </TopPanel>
          )}
        </div>
        {sources.map((state) =>
          state.present || isExpired(state) || (isRestoring(state) && state.face) ? (
            <div key={state.platform} onClickCapture={(e) => setByKeyboard(e.detail === 0)}>
              <Account
                state={state}
                now={now}
                show={show}
                setShow={setShow}
                byKeyboard={byKeyboard}
                signOut={() => setAsking(state.platform)}
              />
            </div>
          ) : null
        )}
        <div className={styles['anchor']}>
          <button
            ref={arrow}
            type="button"
            className={`${ui['iconButton']} ${styles['arrow']}`}
            aria-label={t.open}
            title={t.tip}
            aria-expanded={show === 'menu'}
            aria-keyshortcuts="F1"
            onClick={toggle('menu')}
          >
            <Icon name="down" size={15} />
          </button>
          {show === 'menu' && (
            <TopPanel label={t.open} className={styles['appMenu']} focus={byKeyboard}>
              {sources.map((state) => (
                <PlatformSection
                  key={state.platform}
                  state={state}
                  close={() => setShow('')}
                  signOut={() => {
                    arrow.current?.focus()
                    setShow('')
                    setAsking(state.platform)
                  }}
                />
              ))}
              <AppItems close={() => setShow('')} />
            </TopPanel>
          )}
        </div>
      </div>
      {asking && <SignOutQuestion platform={asking} close={() => setAsking(undefined)} />}
    </header>
  )
}
