// The design's App-SignedOut: sign in to Twitch, Kick or both, then Start. The network settings are
// reachable from here, for when a site can't be reached.
import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useSettings } from '../../live'
import { signOutOf } from '../accounts'
import { CALLS, PLATFORM_INFO, type Platform } from '../platform'
import type { PlatformState } from '../sources'
import { Button } from '../ui/Button'
import { Face } from '../ui/Face'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { Spinner } from '../ui/Spinner'
import ui from '../ui/ui.module.css'
import { Network } from './Network'
import styles from './SignedOut.module.css'
import { text as t } from './text'

const showWindow = (platform: Platform): Promise<unknown> =>
  invoke(platform === 'kick' ? 'kick:showSignIn' : 'auth:showSignIn')

function Account(props: { state: PlatformState; onNetwork: () => void }): ReactNode {
  const { platform, auth, face } = props.state
  const { name } = PLATFORM_INFO[platform]
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const cancel = useMutation({ mutationFn: CALLS[platform].cancelSignIn })
  const show = useMutation({ mutationFn: () => showWindow(platform) })

  if (auth?.status === 'signedIn') {
    const { login } = auth.user
    return (
      <div className={`${styles['account']} ${styles['signedIn']}`}>
        <Face login={login} url={face?.url} className={`${styles['face']} ${styles[platform]}`} />
        <div className={styles['grow']}>
          <div className={styles['login']} title={login}>
            {login}
          </div>
          <div className={styles['platform']}>
            <PlatformMark platform={platform} decorative />
            <span className={ui['caps']}>{name}</span>
          </div>
        </div>
        <Button variant="ghost" aria-label={t.signOutOf(name)} onClick={() => signOutOf(platform)}>
          {t.signOut}
        </Button>
      </div>
    )
  }

  if (auth?.status === 'signingIn') {
    return (
      <div className={`${styles['waiting']} ${styles[platform]}`} role="status">
        <span className={styles['spinner']}>
          <Spinner />
        </span>
        <span className={styles['waitingText']}>{t.waiting(name)}</span>
        <button
          type="button"
          className={styles['show']}
          aria-label={t.showWindow(name)}
          title={t.showWindow(name)}
          onClick={() => show.mutate()}
        >
          <Icon name="external" size={13} />
        </button>
        <Button variant="ghost" aria-label={t.cancelSignIn(name)} onClick={() => cancel.mutate()}>
          {t.cancel}
        </Button>
      </div>
    )
  }

  // A message without a reason is a sign-in that failed.
  const reason =
    auth?.status === 'signedOut'
      ? (auth.reason ?? (auth.message ? 'failed' : undefined))
      : undefined
  const message =
    reason === 'closed'
      ? t.closed(name)
      : reason === 'failed'
        ? t.failed(name)
        : reason === 'unreachable'
          ? t.unreachable(name)
          : undefined
  return (
    <div className={styles['slot']}>
      <button
        type="button"
        className={`${styles['signIn']} ${styles[platform]}`}
        disabled={auth?.status !== 'signedOut' || signIn.isPending}
        onClick={() => signIn.mutate()}
      >
        <PlatformMark platform={platform} size={14} decorative style={{ color: 'inherit' }} />
        <span>{t.signInWith(name)}</span>
      </button>
      {message && (
        <div
          className={`${styles['message']} ${reason === 'closed' ? '' : styles['bad']}`}
          role="alert"
        >
          <Icon name={reason === 'closed' ? 'info' : 'circleX'} size={13} />
          <span>{message}</span>
          {reason === 'unreachable' && (
            <button type="button" className={styles['link']} onClick={props.onNetwork}>
              {t.checkNetwork}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function SignedOut(props: {
  sources: readonly PlatformState[]
  onStart: () => void
}): ReactNode {
  const { sources, onStart } = props
  const settings = useSettings()
  const [network, setNetwork] = useState(false)
  // The button that opened the dialog gets the focus back.
  const opener = useRef<HTMLElement | null>(null)
  const openNetwork = (): void => {
    opener.current = document.activeElement as HTMLElement | null
    setNetwork(true)
  }
  const closeNetwork = (): void => {
    setNetwork(false)
    const back = opener.current
    requestAnimationFrame(() => back?.focus())
  }
  return (
    <div className={styles['page']} data-testid="signed-out">
      <header className={styles['top']}>
        <span className={styles['appMark']} aria-hidden="true">
          <Icon name="brand" size={13} stroke={2.6} />
        </span>
        {t.brand}
      </header>
      <main className={styles['main']}>
        <div className={styles['stack']}>
          <div className={styles['card']}>
            <div className={styles['head']}>
              <span className={styles['bigMark']} aria-hidden="true">
                <Icon name="brand" size={26} stroke={2.4} />
              </span>
              <div>
                <h1>{t.heading}</h1>
                <div className={styles['lead']}>{t.lead}</div>
              </div>
            </div>
            <div className={styles['accounts']}>
              {sources.map((state) => (
                <Account key={state.platform} state={state} onNetwork={openNetwork} />
              ))}
            </div>
            <button
              type="button"
              className={styles['start']}
              disabled={!sources.some((s) => s.present)}
              onClick={onStart}
            >
              {t.start}
            </button>
          </div>
          <Button variant="ghost" className={styles['networkButton']} onClick={openNetwork}>
            <Icon name="globe" size={13} />
            {t.network.title}
          </Button>
        </div>
      </main>
      {network && settings && <Network network={settings.network} onClose={closeNetwork} />}
    </div>
  )
}
