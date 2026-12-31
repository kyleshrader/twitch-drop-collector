// The design's App-SignedOut: sign in to Twitch, Kick or both, then Start.
import { useMutation } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { CALLS, PLATFORM_INFO } from '../platform'
import type { PlatformState } from '../sources'
import { Button } from '../ui/Button'
import { Face } from '../ui/Face'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import ui from '../ui/ui.module.css'
import styles from './SignedOut.module.css'
import { text as t } from './text'

function Account(props: { state: PlatformState }): ReactNode {
  const { platform, auth, miner } = props.state
  const { name } = PLATFORM_INFO[platform]
  const signIn = useMutation({ mutationFn: CALLS[platform].signIn })
  const cancel = useMutation({ mutationFn: CALLS[platform].cancelSignIn })
  const signOut = useMutation({ mutationFn: CALLS[platform].signOut })

  if (auth?.status === 'signedIn') {
    const { login } = auth.user
    return (
      <div className={`${styles['account']} ${styles['signedIn']}`}>
        <Face
          login={login}
          url={miner?.avatarUrl}
          className={`${styles['face']} ${styles[platform]}`}
        />
        <div className={styles['grow']}>
          <div className={styles['login']} title={login}>
            {login}
          </div>
          <div className={styles['platform']}>
            <PlatformMark platform={platform} decorative />
            <span className={ui['caps']}>{name}</span>
          </div>
        </div>
        <Button variant="ghost" aria-label={t.signOutOf(name)} onClick={() => signOut.mutate()}>
          {t.signOut}
        </Button>
      </div>
    )
  }

  const waiting = auth?.status === 'signingIn'
  const message = auth?.status === 'signedOut' ? auth.message : undefined
  return (
    <div className={styles['account']}>
      <div className={styles['signRow']}>
        <button
          type="button"
          className={`${styles['signIn']} ${styles[platform]}`}
          disabled={auth?.status !== 'signedOut' || signIn.isPending}
          onClick={() => signIn.mutate()}
        >
          <span className={styles['dot']} aria-hidden="true" />
          {waiting ? t.signingIn : t.signInWith(name)}
        </button>
        {waiting && (
          <Button variant="ghost" aria-label={t.cancelSignIn(name)} onClick={() => cancel.mutate()}>
            {t.cancel}
          </Button>
        )}
      </div>
      {message && (
        <p className={styles['message']} role="alert">
          {message}
        </p>
      )}
    </div>
  )
}

export function SignedOut(props: {
  sources: readonly PlatformState[]
  onStart: () => void
}): ReactNode {
  const { sources, onStart } = props
  return (
    <div className={styles['page']} data-testid="signed-out">
      <header className={styles['top']}>
        <span className={styles['appMark']} aria-hidden="true">
          <Icon name="brand" size={13} stroke={2.6} />
        </span>
        {t.brand}
      </header>
      <main className={styles['main']}>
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
          {sources.map((state) => (
            <Account key={state.platform} state={state} />
          ))}
          <button
            type="button"
            className={styles['start']}
            disabled={!sources.some((s) => s.signedIn)}
            onClick={onStart}
          >
            {t.start}
          </button>
        </div>
      </main>
    </div>
  )
}
