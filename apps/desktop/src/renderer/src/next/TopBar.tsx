// The top bar: brand, page links, and on the right app updates, notifications and the accounts.
import { useMutation } from '@tanstack/react-query'
import { imageSrc, type ApiIssuesView, type UpdateView } from '@tdc/ipc-contract'
import { Fragment, useState, type ReactNode } from 'react'
import { useOpenExternal } from './data'
import { minutesUntil } from './format'
import { icons } from './icons'
import { PlatformName, Popover } from './parts'
import { CALLS, PLATFORM_INFO, type Platform } from './platform'
import { navigate, routeHref, type Route } from './router'
import type { PlatformState } from './sources'
import { strings } from './strings'
import ui from './ui.module.css'

const t = strings.header
const Icon = icons
const {
  top,
  brand,
  mark,
  nav,
  navLink,
  topRight,
  iconButton,
  count,
  pip,
  account,
  accountRow,
  accountName,
  avatar,
  menuItem,
  menuItemEnd,
  popHeading,
  separator,
  note,
  btn,
  btnSmall,
  ghost,
  muted
} = ui

interface Notice {
  key: string
  icon: ReactNode
  title: string
  detail?: string
  to: Route
}

function noticesOf(
  sources: readonly PlatformState[],
  apiIssues: ApiIssuesView | undefined,
  now: number
): Notice[] {
  const notices: Notice[] = []
  // All API issues as one notice; its key changes with the counts, so new ones show as unread.
  if (apiIssues && apiIssues.issues.length > 0) {
    const { errors, warnings } = apiIssues
    notices.push({
      key: `api:${errors}:${warnings}`,
      icon: <Icon.twitchApi style={{ color: errors > 0 ? 'var(--bad)' : 'var(--warn)' }} />,
      title: strings.twitchApi.notice(errors, warnings),
      detail: strings.twitchApi.noticeDetail,
      to: { page: 'twitchApi' }
    })
  }
  for (const source of sources) {
    if (source.signedIn) notices.push(...platformNotices(source, now))
  }
  return notices
}

function platformNotices({ platform, miner }: PlatformState, now: number): Notice[] {
  const notices: Notice[] = []
  if (!miner) return notices
  const byId = new Map(miner.campaigns.map((c) => [c.id, c]))
  for (const piece of miner.queue?.pieces ?? []) {
    for (const entry of piece.entries) {
      const c = byId.get(entry.campaignId)
      if (!entry.warning || !c) continue
      notices.push({
        key: `warn:${c.id}`,
        icon: <Icon.warning style={{ color: 'var(--warn)' }} />,
        title: t.wontFinish(c.name),
        detail: t.wontFinishDetail(c.game, entry.needMinutes, minutesUntil(c.endsAt, now)),
        to: { page: 'drops', target: c.id }
      })
    }
  }
  for (const c of miner.campaigns) {
    for (const d of c.drops) {
      if (!d.awaitsConnection) continue
      notices.push({
        key: `link:${d.id}`,
        icon: <Icon.link />,
        title: t.linkToClaim(d.name),
        detail: t.linkToClaimDetail(c.game),
        to: { page: 'drops', target: d.id }
      })
    }
  }
  if (miner.status === 'error') {
    notices.push({
      key: `error:${platform}:${miner.message ?? ''}`,
      icon: <Icon.error style={{ color: 'var(--bad)' }} />,
      title: t.minerError(PLATFORM_INFO[platform].name),
      ...(miner.message ? { detail: miner.message } : {}),
      to: { page: 'drops' }
    })
  }
  return notices
}

function Notifications(props: {
  sources: readonly PlatformState[]
  apiIssues: ApiIssuesView | undefined
  now: number
}): ReactNode {
  const notices = noticesOf(props.sources, props.apiIssues, props.now)
  // Read marks last while the app runs.
  const [read, setRead] = useState<ReadonlySet<string>>(new Set())
  const unread = notices.filter((n) => !read.has(n.key)).length
  return (
    <Popover
      label={t.notifications}
      buttonClass={iconButton}
      button={
        <>
          <Icon.bell />
          {unread > 0 && <span className={count}>{unread}</span>}
        </>
      }
      align="end"
      width={360}
    >
      {(close) => (
        <>
          <div className={popHeading}>
            {t.notifications}
            {unread > 0 && (
              <button
                type="button"
                className={`${btn} ${btnSmall} ${ghost}`}
                onClick={() => setRead(new Set(notices.map((n) => n.key)))}
              >
                {t.markRead}
              </button>
            )}
          </div>
          {notices.length === 0 && <div className={note}>{t.noNotifications}</div>}
          {notices.map((n) => (
            <button
              key={n.key}
              type="button"
              className={menuItem}
              style={{ alignItems: 'flex-start', fontWeight: read.has(n.key) ? 400 : 600 }}
              onClick={() => {
                close()
                navigate(n.to)
              }}
            >
              {n.icon}
              <span>
                {n.title}
                {n.detail && (
                  <span
                    className={muted}
                    style={{ display: 'block', fontSize: 12, fontWeight: 400 }}
                  >
                    {n.detail}
                  </span>
                )}
              </span>
            </button>
          ))}
        </>
      )}
    </Popover>
  )
}

function Account(props: { state: PlatformState; close: () => void }): ReactNode {
  const { state, close } = props
  const { platform, auth, miner } = state
  const site = PLATFORM_INFO[platform]
  const [avatarFailed, setAvatarFailed] = useState(false)
  const openExternal = useOpenExternal()
  const signOut = useMutation({ mutationFn: CALLS[platform].signOut })
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const signedIn = auth?.status === 'signedIn' ? auth : undefined
  const pageLink = (icon: ReactNode, label: string, url: string): ReactNode => (
    <button type="button" className={menuItem} onClick={() => openExternal(url)}>
      {icon}
      {label}
      <span className={menuItemEnd}>
        <Icon.external />
      </span>
    </button>
  )
  return (
    <div role="group" aria-label={site.name}>
      <div className={accountRow}>
        {signedIn && (
          <span className={avatar} aria-hidden="true">
            {signedIn.user.login.slice(0, 2)}
            {miner?.avatarUrl && !avatarFailed && (
              <img src={imageSrc(miner.avatarUrl)} alt="" onError={() => setAvatarFailed(true)} />
            )}
          </span>
        )}
        <div className={accountName}>
          <PlatformName platform={platform} />
          <span>
            {signedIn
              ? `${signedIn.user.login}${signedIn.verified ? '' : ` · ${t.unverified}`}`
              : strings.signedOut.status}
          </span>
        </div>
      </div>
      {signedIn ? (
        <>
          {pageLink(<Icon.inventory />, t.inventory, site.inventoryUrl)}
          {pageLink(<Icon.reward />, t.dropsPage, site.campaignsUrl)}
          <button
            type="button"
            className={menuItem}
            aria-label={t.signOutOf(site.name)}
            onClick={() => {
              close()
              signOut.mutate()
            }}
          >
            <Icon.signOut />
            {t.signOut}
          </button>
        </>
      ) : (
        <button
          type="button"
          className={menuItem}
          disabled={auth?.status !== 'signedOut'}
          onClick={() => {
            close()
            signIn.mutate()
          }}
        >
          <Icon.signIn />
          {strings.signedOut.signIn(site.name)}
        </button>
      )}
    </div>
  )
}

function Accounts(props: { sources: readonly PlatformState[] }): ReactNode {
  const on: readonly Platform[] = props.sources.filter((s) => s.signedIn).map((s) => s.platform)
  return (
    <Popover
      label={t.accounts}
      buttonClass={account}
      button={
        <>
          {on.map((platform) => (
            <PlatformName key={platform} platform={platform} />
          ))}
          {t.accounts}
          <Icon.down />
        </>
      }
      align="end"
      width={260}
      shortcut="F1"
      tip={`${t.accounts} (F1)`}
    >
      {(close) => (
        <>
          {props.sources.map((state) => (
            <Fragment key={state.platform}>
              <Account state={state} close={close} />
              <hr className={separator} />
            </Fragment>
          ))}
          <button
            type="button"
            className={menuItem}
            onClick={() => {
              close()
              navigate({ page: 'settings' })
            }}
          >
            <Icon.settings />
            {t.settings}
          </button>
        </>
      )}
    </Popover>
  )
}

const UPDATE_SHOWN: ReadonlySet<UpdateView['status']> = new Set([
  'available',
  'downloading',
  'ready'
])

export function TopBar(props: {
  route: Route
  sources: readonly PlatformState[]
  updates: UpdateView | undefined
  apiIssues: ApiIssuesView | undefined
  now: number
}): ReactNode {
  const { route, sources, updates, apiIssues, now } = props
  // Priority belongs to the Library, like a game's page.
  const here = route.page === 'priority' ? 'library' : route.page
  const link = (to: Route, label: string, shortcut: string): ReactNode => (
    <a
      className={navLink}
      href={routeHref(to)}
      aria-current={here === to.page ? 'page' : undefined}
      aria-keyshortcuts={shortcut}
      data-tip={`${label} (${shortcut})`}
    >
      {label}
    </a>
  )
  const update =
    updates && UPDATE_SHOWN.has(updates.status) && !updates.dismissed
      ? updates.status === 'ready'
        ? t.updateReady
        : t.updates
      : undefined
  return (
    <header className={top}>
      <div className={brand}>
        <span className={mark}>
          <Icon.brand />
        </span>
        {strings.brand}
      </div>
      <nav className={nav} aria-label={strings.nav.label}>
        {link({ page: 'drops' }, strings.nav.drops, 'Alt+1')}
        {link({ page: 'library' }, strings.nav.library, 'Alt+2')}
        {link({ page: 'history' }, strings.nav.history, 'Alt+3')}
      </nav>
      <div className={topRight}>
        {update && (
          <a
            className={iconButton}
            href={routeHref({ page: 'updates' })}
            aria-label={update}
            data-tip={update}
          >
            <Icon.update />
            <span className={pip} />
          </a>
        )}
        <Notifications sources={sources} apiIssues={apiIssues} now={now} />
        <Accounts sources={sources} />
      </div>
    </header>
  )
}
