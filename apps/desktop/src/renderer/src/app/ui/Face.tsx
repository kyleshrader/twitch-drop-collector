// An account's own picture; its initials when there is none, or it doesn't load.
import { imageSrc } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { initials } from '../initials'
import ui from './ui.module.css'

export function Face(props: {
  login: string
  url: string | undefined
  /** The frame: size, shape and color. Its picture fills it (`img` in the same stylesheet). */
  className: string | undefined
}): ReactNode {
  const [failed, setFailed] = useState<string>()
  const { login, url, className } = props
  return (
    <span className={className}>
      {url && failed !== url ? (
        <img src={imageSrc(url)} alt="" onError={() => setFailed(url)} />
      ) : (
        <span className={ui['caps']}>{initials(login)}</span>
      )}
    </span>
  )
}
