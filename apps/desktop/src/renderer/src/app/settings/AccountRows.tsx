// Settings' accounts: Twitch and Kick in each state of signing in, and Steam.
import { useMutation } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useSteam } from '../../live'
import { signOutOf } from '../accounts'
import { useOpenExternal } from '../data'
import { ago } from '../format'
import { CALLS, PLATFORM_INFO } from '../platform'
import type { PlatformState } from '../sources'
import { useSteamActions } from '../steam/connect'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Face } from '../ui/Face'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { Spinner } from '../ui/Spinner'
import { Row } from './Row'
import styles from './Settings.module.css'
import { text as t } from './text'

export function AccountRow(props: { state: PlatformState; now: number }): ReactNode {
  const { platform, auth, miner, face } = props.state
  const { name, campaignsUrl } = PLATFORM_INFO[platform]
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const cancel = useMutation({ mutationFn: CALLS[platform].cancelSignIn })
  const reload = useMutation({
    mutationFn: () => invoke(platform === 'kick' ? 'kick:reload' : 'miner:reload')
  })
  const show = useMutation({
    mutationFn: () => invoke(platform === 'kick' ? 'kick:showSignIn' : 'auth:showSignIn')
  })
  const openExternal = useOpenExternal()
  const [asking, setAsking] = useState(false)

  const out = auth?.status === 'signedOut' ? auth : undefined
  const expired = out?.reason === 'expired'
  const waiting = auth?.status === 'signingIn'
  const login = auth?.status === 'signedIn' ? auth.user.login : out?.user?.login
  // Signed in, or signed in until just now: the account's own picture. Otherwise a sign-in icon.
  const present = auth?.status === 'signedIn' || expired

  // Three tries in a row failed, or the session couldn't be checked and nothing has loaded since.
  // Offline or paused, the site isn't being asked.
  const notAnswering =
    auth?.status === 'signedIn' &&
    miner?.status !== 'paused' &&
    (miner?.problem !== undefined || (!auth.verified && !miner?.lastSyncAt))

  const note = notAnswering
    ? t.notAnswering(name)
    : present
      ? expired
        ? login === undefined
          ? t.sessionExpired
          : t.expired(login)
        : miner?.lastSyncAt
          ? t.checked(login ?? name, ago(miner.lastSyncAt, props.now))
          : t.notChecked(login ?? name)
      : waiting
        ? t.waiting(name)
        : out?.reason === 'failed'
          ? t.failed(name)
          : out?.reason === 'closed'
            ? t.closed(name)
            : out?.reason === 'unreachable'
              ? t.unreachable(name)
              : out
                ? t.signedOut
                : undefined
  const failed = out?.reason === 'failed' || out?.reason === 'unreachable'
  const amber = expired || notAnswering
  const tone = amber ? styles['warnNote'] : failed ? styles['badNote'] : ''

  const signOutButton = (
    <Button
      variant="ghost"
      aria-label={t.accountAction(t.signOut, name)}
      onClick={() => setAsking(true)}
    >
      {t.signOut}
    </Button>
  )

  return (
    <Row
      title={name}
      mark={<PlatformMark platform={platform} decorative />}
      face={
        <span
          className={[
            styles['face'],
            styles[platform],
            present ? '' : styles['gone'],
            expired ? styles['dim'] : ''
          ].join(' ')}
          aria-hidden="true"
        >
          {present ? (
            <Face login={login ?? name} url={face?.url} className={styles['picture']} />
          ) : (
            <Icon name="logIn" />
          )}
        </span>
      }
      note={
        note && (
          <span className={`${styles['line']} ${tone}`}>
            {waiting && <Spinner size={12} />}
            {amber && <Icon name="warn" size={13} />}
            {failed && <Icon name="circleX" size={13} />}
            <span className={styles['cut']} title={note} role="status">
              {note}
            </span>
          </span>
        )
      }
    >
      <div className={styles['actions']}>
        {waiting ? (
          <>
            <Button aria-label={t.accountAction(t.showWindow, name)} onClick={() => show.mutate()}>
              <Icon name="external" size={13} />
              {t.showWindow}
            </Button>
            <Button
              variant="ghost"
              aria-label={t.accountAction(t.cancel, name)}
              onClick={() => cancel.mutate()}
            >
              {t.cancel}
            </Button>
          </>
        ) : expired ? (
          <>
            <Button
              variant="fix"
              aria-label={t.accountAction(t.signInAgain, name)}
              disabled={signIn.isPending}
              onClick={() => signIn.mutate()}
            >
              {t.signInAgain}
            </Button>
            {signOutButton}
          </>
        ) : notAnswering ? (
          <>
            <Button
              variant="fix"
              aria-label={t.accountAction(t.tryNow, name)}
              disabled={reload.isPending}
              onClick={() => reload.mutate()}
            >
              {t.tryNow}
            </Button>
            {signOutButton}
          </>
        ) : present ? (
          <>
            <Button
              aria-label={t.accountAction(t.dropsPage, name)}
              onClick={() => openExternal(campaignsUrl)}
            >
              <Icon name="external" size={13} />
              {t.dropsPage}
            </Button>
            {signOutButton}
          </>
        ) : (
          out && (
            <Button
              aria-label={t.accountAction(t.signIn, name)}
              disabled={signIn.isPending}
              onClick={() => signIn.mutate()}
            >
              {t.signIn}
            </Button>
          )
        )}
      </div>
      {asking && (
        <Dialog
          title={t.signOutTitle(name)}
          body={t.signOutBody(name)}
          safe={{ label: t.cancel, onClick: () => setAsking(false) }}
          confirm={{
            label: t.signOut,
            onClick: () => {
              setAsking(false)
              signOutOf(platform)
            }
          }}
        />
      )}
    </Row>
  )
}

/** Connecting, and everything that can happen on the way, is the Steam window's. */
export function SteamRow(): ReactNode {
  const account = useSteam()?.account
  const steam = useSteamActions()
  const [asking, setAsking] = useState(false)
  return (
    <Row
      title={t.steam}
      note={
        account ? (
          <span className={styles['cut']} title={account.name}>
            {t.steamAccount(account.name, account.games.length)}
          </span>
        ) : (
          t.notConnected
        )
      }
      face={
        <span className={`${styles['face']} ${styles['steam']}`} aria-hidden="true">
          <Icon name="steam" />
        </span>
      }
    >
      <div className={styles['actions']}>
        {account ? (
          <>
            <Button
              aria-label={t.accountAction(t.importGames, t.steam)}
              onClick={steam.connectToImport}
            >
              <Icon name="steam" size={13} />
              {t.importGames}
            </Button>
            <Button
              variant="ghost"
              aria-label={t.accountAction(t.disconnect, t.steam)}
              onClick={() => setAsking(true)}
            >
              {t.disconnect}
            </Button>
          </>
        ) : (
          <Button aria-label={t.accountAction(t.connect, t.steam)} onClick={steam.connectToImport}>
            {t.connect}
          </Button>
        )}
      </div>
      {asking && (
        <Dialog
          title={t.disconnectTitle}
          body={t.disconnectBody}
          safe={{ label: t.cancel, onClick: () => setAsking(false) }}
          confirm={{
            label: t.disconnect,
            onClick: () => {
              setAsking(false)
              steam.disconnect()
            }
          }}
        />
      )}
    </Row>
  )
}
