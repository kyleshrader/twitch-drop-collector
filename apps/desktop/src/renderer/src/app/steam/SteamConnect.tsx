// Connecting Steam, before there is a list to import (the design's App-Steam). Signing in happens
// in the user's own browser.
import type { SteamView } from '@tdc/ipc-contract'
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useNow, useOpenExternal } from '../data'
import { Button, IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { Placeholder } from '../ui/Placeholder'
import { Spinner } from '../ui/Spinner'
import { useSteamActions } from './connect'
import { STEAM_SETTINGS_URL, steamRow, type ImportStage } from './connection'
import styles from './SteamImport.module.css'
import { strings } from './strings'

const t = strings

/** The widths of the names' placeholders while the games are read. */
const BONES = [46, 58, 38, 52]

export function SteamConnect(props: {
  stage: Exclude<ImportStage, 'list'>
  view: SteamView | undefined
  onAnother: () => void
  onClose: () => void
}): ReactNode {
  const { stage, view, onClose } = props
  const steam = useSteamActions()
  const openExternal = useOpenExternal()
  const dialog = useRef<HTMLDialogElement>(null)
  const signIn = useRef<HTMLDivElement>(null)
  // Each second, so "Try again in N min" ends on time.
  const row = steamRow(view, useNow(1000))
  // A layout effect: the dialog must close while still on the page, or focus isn’t handed back.
  useLayoutEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
    return () => el?.close()
  }, [])
  // The main button, not the close button, has focus as each step comes.
  useEffect(() => {
    signIn.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [stage])

  const problem =
    row.kind === 'refused'
      ? t.refused
      : row.kind === 'failed'
        ? t.failed
        : row.kind === 'busy'
          ? t.busy(row.minutes)
          : undefined

  return (
    <dialog
      ref={dialog}
      className={`${styles['dialog']} ${styles['connect']}`}
      aria-label={t.title}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className={`${styles['head']} ${styles['connectHead']}`}>
        <h2 className={styles['grow']}>{t.title}</h2>
        <IconButton label={t.close} icon="x" onClick={onClose} />
      </div>
      <div className={styles['body']} ref={signIn}>
        {stage === 'connect' && (
          <>
            <Button
              className={styles['signIn']}
              disabled={row.kind === 'busy'}
              onClick={steam.connect}
            >
              <Icon name="steam" />
              {t.signIn}
            </Button>
            {problem && (
              <div className={styles['problem']} role="alert">
                <Icon name="circleX" size={13} />
                {problem}
              </div>
            )}
          </>
        )}
        {stage === 'waiting' && (
          <div className={styles['waiting']} role="status">
            <Spinner />
            <span className={styles['waitingText']}>{t.waiting}</span>
            <Button variant="ghost" onClick={steam.cancel}>
              {t.cancel}
            </Button>
          </div>
        )}
        {stage === 'reading' && (
          <>
            <div className={styles['reading']} role="status">
              <Spinner />
              {t.reading}
            </div>
            {BONES.map((width) => (
              <div key={width} className={styles['boneRow']}>
                <Placeholder width={16} height={16} />
                <Placeholder width={25} height={33} radius={2} />
                <Placeholder width={`${width}%`} height={11} />
              </div>
            ))}
          </>
        )}
        {stage === 'private' && (
          <>
            <div className={styles['private']}>
              <Icon name="lock" size={22} className={styles['lock']} />
              <div className={styles['grow']}>
                <div className={styles['title']}>{t.privateTitle}</div>
                <p>{t.privateText}</p>
              </div>
            </div>
            <div className={styles['buttons']}>
              <Button variant="ghost" onClick={props.onAnother}>
                {t.another}
              </Button>
              <Button onClick={() => openExternal(STEAM_SETTINGS_URL)}>
                <Icon name="external" size={13} />
                {t.openSettings}
              </Button>
              <Button onClick={steam.checkAgain}>{t.tryAgain}</Button>
            </div>
          </>
        )}
        {stage === 'nothing' && (
          <>
            <div className={styles['title']}>{t.noneTitle}</div>
            <p className={styles['noneText']}>{t.noneText(view?.account?.name ?? '')}</p>
            <div className={`${styles['buttons']} ${styles['tight']}`}>
              <Button onClick={props.onAnother}>{t.another}</Button>
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
