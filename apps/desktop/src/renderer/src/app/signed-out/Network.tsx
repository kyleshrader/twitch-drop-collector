// The design's App-Network: the network settings from Settings, reachable before signing in, with
// a test of both sites. A native modal dialog keeps the focus inside and closes on Esc.
import { useMutation } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useSettingsPatch } from '../data'
import { PLATFORM_INFO, PLATFORMS } from '../platform'
import { validProxy } from '../settings/proxy'
import { Button, IconButton } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { Spinner } from '../ui/Spinner'
import styles from './Network.module.css'
import { text } from './text'

const t = text.network
const QUALITY = [1, 2, 3, 4, 5, 6] as const

export function Network(props: {
  network: SettingsView['network']
  onClose: () => void
}): ReactNode {
  const { network, onClose } = props
  const [proxy, setProxy] = useState(network.proxy)
  const [quality, setQuality] = useState(network.connectionQuality)
  const [wrong, setWrong] = useState(false)
  const { save } = useSettingsPatch()
  const test = useMutation({
    mutationFn: (input: { proxy: string; connectionQuality: number }) =>
      invoke('network:test', input)
  })
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    field.current?.focus()
    return () => el.close()
  }, [])

  const address = proxy.trim()
  const check = (): boolean => {
    const good = validProxy(address)
    setWrong(!good)
    return good
  }
  const done = (): void => {
    // A wrong address can't be saved, so the dialog stays to say which it is.
    if (!check()) return
    save({ network: { proxy: address, connectionQuality: quality } })
    onClose()
  }

  return (
    <dialog
      ref={dialog}
      className={styles['dialog']}
      aria-labelledby="network-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className={styles['head']}>
        <h2 id="network-title">{t.title}</h2>
        <IconButton label={t.close} icon="x" onClick={onClose} />
      </div>
      <div className={styles['body']}>
        <label className={styles['label']} htmlFor="network-proxy">
          {t.proxy}
        </label>
        <div className={styles['note']}>{t.proxyNote}</div>
        <input
          ref={field}
          id="network-proxy"
          className={styles['input']}
          type="text"
          spellCheck={false}
          placeholder={t.proxyPlaceholder}
          aria-invalid={wrong}
          value={proxy}
          onChange={(event) => {
            setProxy(event.target.value)
            setWrong(false)
            test.reset()
          }}
          onBlur={() => {
            check()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') done()
          }}
        />
        {wrong && (
          <div className={styles['wrong']} role="alert">
            <Icon name="circleX" size={13} />
            {t.proxyInvalid}
          </div>
        )}
        <div className={styles['quality']}>
          <div className={styles['grow']}>
            <div className={styles['label']}>{t.quality}</div>
            <div className={styles['note']}>{t.qualityNote}</div>
          </div>
          <select
            className={styles['select']}
            aria-label={t.quality}
            value={quality}
            onChange={(event) => {
              setQuality(Number(event.target.value))
              test.reset()
            }}
          >
            {QUALITY.map((q) => (
              <option key={q} value={q}>
                {t.level(q)}
              </option>
            ))}
          </select>
        </div>
        {!test.isIdle && (
          <div className={styles['results']} role="status">
            {PLATFORMS.map((p) => {
              const answer = test.data?.[p]
              const state = test.isPending ? 'trying' : answer?.ok ? 'ok' : 'bad'
              return (
                <div key={p} className={styles['result']}>
                  <PlatformMark platform={p} decorative />
                  <span className={styles['site']}>{PLATFORM_INFO[p].name}</span>
                  <span className={`${styles['answer']} ${styles[state]}`}>
                    {state === 'trying' ? (
                      <Spinner size={12} />
                    ) : (
                      <Icon name={state === 'ok' ? 'check' : 'circleX'} size={13} />
                    )}
                    {state === 'trying' ? t.trying : state === 'ok' ? t.ok(answer?.ms) : t.noAnswer}
                  </span>
                </div>
              )
            })}
          </div>
        )}
      </div>
      <div className={styles['foot']}>
        <Button
          className={styles['footButton']}
          onClick={() => {
            if (check()) test.mutate({ proxy: address, connectionQuality: quality })
          }}
        >
          {t.test}
        </Button>
        <span className={styles['grow']} />
        <Button variant="go" className={`${styles['footButton']} ${styles['done']}`} onClick={done}>
          {t.done}
        </Button>
      </div>
    </dialog>
  )
}
