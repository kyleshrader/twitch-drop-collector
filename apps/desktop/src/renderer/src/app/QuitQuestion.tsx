// Quit was asked for while something is being collected (from the tray or a menu).
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { invoke } from '../ipc'
import { strings } from './strings'
import { Dialog } from './ui/Dialog'
import ui from './ui/ui.module.css'

export function QuitQuestion(): ReactNode {
  const [games, setGames] = useState<readonly string[]>()
  const [dontAskAgain, setDontAskAgain] = useState(false)
  useEffect(
    () =>
      window.api.on('app:askQuit', (question) => {
        setDontAskAgain(false)
        setGames(question.games)
      }),
    []
  )
  if (!games) return null
  const t = strings.quit
  const answer = (quit: boolean): void => {
    setGames(undefined)
    void invoke('app:quitAnswer', { quit, dontAskAgain })
  }
  return (
    <Dialog
      title={t.title}
      body={t.body(games)}
      safe={{ label: t.keep, onClick: () => answer(false) }}
      confirm={{ label: t.quit, onClick: () => answer(true) }}
      extra={
        <label className={ui['check']}>
          <input
            type="checkbox"
            checked={dontAskAgain}
            onChange={(event) => setDontAskAgain(event.target.checked)}
          />
          {t.dontAsk}
        </label>
      }
    />
  )
}
