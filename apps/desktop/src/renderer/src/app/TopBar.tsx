// The top bar (the design's App-Bar): the pages, notifications, an avatar per signed-in platform
// and the arrow's menu. One panel is open at a time.
import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'
import { invoke } from '../ipc'
import { useOpenExternal } from './data'
import { ago, count, NONE } from './format'
import { NoticeList } from './Notifications'
import { CALLS, PLATFORM_INFO } from './platform'
import { navigate, routeHref, type Route } from './router'
import type { PlatformState } from './sources'
import { useNotices } from './use-notices'
import { strings } from './strings'
import styles from './TopBar.module.css'
import { TopPanel } from './TopPanel'
import { Face } from './ui/Face'
import { Icon, type IconName } from './ui/Icon'
import { MenuRule } from './ui/menu'
import { PlatformMark } from './ui/PlatformMark'
import { useDismiss } from './ui/popover-hooks'
import ui from './ui/ui.module.css'

const t = strings.menu
const a = strings.account

const TABS = [
  { page: 'library', label: strings.nav.library, keys: 'Alt+2' },
  { page: 'drops', label: strings.nav.drops, keys: 'Alt+1' },
  { page: 'history', label: strings.nav.history, keys: 'Alt+3' }
] as const

type Show = '' | 'bell' | 'menu' | `hover-${string}` | `account-${string}`

function Item(props: {
  icon: IconName
  external?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}): ReactNode {
  return (
    <button type="button" className={ui['item']} disabled={props.disabled} onClick={props.onClick}>
      <Icon name={props.icon} />
      <span className={ui['grow']}>{props.children}</span>
      {props.external && <Icon name="external" size={13} />}
    </button>
  )
}

function AccountItems(props: {
  state: PlatformState
  /** The avatar's menu names the platform in each item. */
  named: boolean
  close: () => void
}): ReactNode {
  const { state, named, close } = props
  const { platform } = state
  const site = PLATFORM_INFO[platform]
  const openExternal = useOpenExternal()
  const signOut = useMutation({ mutationFn: CALLS[platform].signOut })
  const open = (url: string) => () => {
    close()
    openExternal(url)
  }
  return (
    <>
      <Item icon="gift" external onClick={open(site.campaignsUrl)}>
        {named ? t.platformDropsPage(site.name) : t.dropsPage}
      </Item>
      <Item icon="box" external onClick={open(site.inventoryUrl)}>
        {named ? t.platformInventory(site.name) : t.inventory}
      </Item>
      {named && <MenuRule />}
      <Item
        icon="logOut"
        onClick={() => {
          close()
          signOut.mutate()
        }}
      >
        {named ? t.signOutOfPlatform(site.name) : t.signOut}
      </Item>
    </>
  )
}

function Account(props: {
  state: PlatformState
  now: number
  show: Show
  setShow: (show: Show) => void
  byKeyboard: boolean
}): ReactNode {
  const { state, now, show, setShow, byKeyboard } = props
  const { platform, auth, miner } = state
  if (auth?.status !== 'signedIn') return null
  const { name } = PLATFORM_INFO[platform]
  const login = auth.user.login
  const menu = show === `account-${platform}`
  const hover = show === `hover-${platform}`
  const enter = (): void => {
    if (show === '' || show.startsWith('hover')) setShow(`hover-${platform}`)
  }
  const leave = (): void => {
    if (hover) setShow('')
  }
  return (
    <div
      className={`${styles['anchor']} ${platform === 'kick' ? styles['kick'] : ''}`}
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      <button
        type="button"
        className={styles['avatar']}
        aria-label={a.button(name, login)}
        aria-expanded={menu}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && enter()}
        onBlur={leave}
        onClick={() => setShow(menu ? '' : `account-${platform}`)}
      >
        <Face login={login} url={miner?.avatarUrl} className={styles['face']} />
      </button>
      {(menu || hover) && (
        <div className={styles['cardWrap']}>
          <div
            className={`${ui['pop']} ${styles['accountCard']}`}
            role={menu ? 'dialog' : 'tooltip'}
            aria-label={a.button(name, login)}
            {...(menu ? { 'data-keys': 'menu' } : {})}
          >
            <div className={styles['cardHead']}>
              <Face login={login} url={miner?.avatarUrl} className={styles['face']} />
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
                <AccountItems state={state} named close={() => setShow('')} />
              </div>
            ) : (
              <dl className={styles['facts']}>
                <dt>{a.watching}</dt>
                <dd className={ui['cut']}>
                  {miner?.watching?.displayName ?? miner?.watching?.login ?? NONE}
                </dd>
                <dt>{a.session}</dt>
                <dd>{auth.verified ? a.valid : a.unverified}</dd>
                <dt>{a.lastSync}</dt>
                <dd>{miner?.lastSyncAt ? ago(miner.lastSyncAt, now) : NONE}</dd>
                <dt>{a.drops}</dt>
                <dd>{miner?.dropsThisMonth === undefined ? NONE : count(miner.dropsThisMonth)}</dd>
              </dl>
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

function PlatformSection(props: { state: PlatformState; close: () => void }): ReactNode {
  const { state, close } = props
  const { platform, auth } = state
  const { name } = PLATFORM_INFO[platform]
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const signedIn = auth?.status === 'signedIn' ? auth : undefined
  // The engine's reason, when it has one (an expired session), takes "Signed out"'s place.
  const who =
    signedIn?.user.login ??
    (!auth || auth.status === 'restoring'
      ? ''
      : (auth.status === 'signedOut' && auth.message) || t.signedOut)
  return (
    <div className={styles['section']} role="group" aria-label={name}>
      <div className={`${styles['sectionHead']} ${platform === 'kick' ? styles['kickHead'] : ''}`}>
        <PlatformMark platform={platform} large decorative />
        <span className={styles['platformName']}>{name}</span>
        <span className={`${styles['who']} ${ui['cut']}`} title={who} role="status">
          {who}
        </span>
      </div>
      <div className={ui['menu']}>
        {signedIn ? (
          <AccountItems state={state} named={false} close={close} />
        ) : (
          <Item
            icon="plus"
            disabled={auth?.status !== 'signedOut' || signIn.isPending}
            onClick={() => signIn.mutate()}
          >
            {t.signIn(name)}
          </Item>
        )}
      </div>
    </div>
  )
}

function AppItems(props: { close: () => void }): ReactNode {
  const quit = useMutation({ mutationFn: () => invoke('app:quit') })
  const go = (to: Route) => () => {
    props.close()
    navigate(to)
  }
  return (
    <div className={ui['menu']}>
      <Item icon="settings" onClick={go({ page: 'settings' })}>
        {t.settings}
      </Item>
      <Item icon="groups" onClick={go({ page: 'priority' })}>
        {t.groups}
      </Item>
      <Item icon="note" onClick={go({ page: 'updateNotes' })}>
        {t.notes}
      </Item>
      <Item icon="power" onClick={() => quit.mutate()}>
        {t.quit}
      </Item>
    </div>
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
  const right = useRef<HTMLDivElement>(null)
  useDismiss(right, show !== '', () => setShow(''))
  const { notices, clear } = useNotices(sources, now)
  const toggle = (which: Show) => (event: React.MouseEvent) => {
    setByKeyboard(event.detail === 0)
    setShow(show === which ? '' : which)
  }
  return (
    <header className={styles['top']}>
      <div className={styles['brand']}>
        <span className={styles['appMark']} aria-hidden="true">
          <Icon name="brand" size={13} stroke={2.6} />
        </span>
        {strings.brand}
      </div>
      <nav className={styles['nav']} aria-label={strings.nav.label}>
        {TABS.map(({ page, label, keys }) => (
          <a
            key={page}
            className={styles['tab']}
            href={routeHref({ page })}
            aria-current={route.page === page ? 'page' : undefined}
            aria-keyshortcuts={keys}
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
            aria-label={strings.notices.button(notices.length)}
            title={strings.notices.title}
            aria-expanded={show === 'bell'}
            onClick={toggle('bell')}
          >
            <Icon name="bell" size={18} />
            {notices.length > 0 && (
              <span className={styles['bellCount']} aria-hidden="true">
                <span className={ui['caps']}>{notices.length}</span>
              </span>
            )}
          </button>
          {show === 'bell' && (
            <TopPanel
              label={strings.notices.title}
              className={styles['notices']}
              focus={byKeyboard}
            >
              <NoticeList notices={notices} now={now} onClear={clear} />
            </TopPanel>
          )}
        </div>
        {sources.map((state) => (
          <div
            key={state.platform}
            // Signed out, it takes no room.
            style={{ display: state.signedIn ? 'block' : 'none' }}
            onClickCapture={(e) => setByKeyboard(e.detail === 0)}
          >
            <Account
              state={state}
              now={now}
              show={show}
              setShow={setShow}
              byKeyboard={byKeyboard}
            />
          </div>
        ))}
        <div className={styles['anchor']}>
          <button
            type="button"
            className={`${ui['iconButton']} ${styles['arrow']}`}
            aria-label={t.open}
            title={t.open}
            aria-expanded={show === 'menu'}
            aria-keyshortcuts="F1"
            onClick={toggle('menu')}
          >
            <Icon name="down" size={15} />
          </button>
          {show === 'menu' && (
            <TopPanel label={t.open} className={styles['appMenu']} focus={byKeyboard}>
              {sources.map((state) => (
                <PlatformSection key={state.platform} state={state} close={() => setShow('')} />
              ))}
              <AppItems close={() => setShow('')} />
            </TopPanel>
          )}
        </div>
      </div>
    </header>
  )
}
