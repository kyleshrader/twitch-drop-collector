// What's new, once, the first time the window opens after an update.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { SETTINGS_KEY } from '../../live'
import { navigate } from '../router'
import { strings } from '../strings'
import ui from '../ui.module.css'
import { Notes } from './Notes'
import styles from './Notes.module.css'
import { releaseDay, unseenNotes, type VersionNotes } from './versions'

const t = strings.updateNotes
const { popup, popupScroll, popupActions } = styles
const { btn, primary, ghost } = ui

function Popup(props: { versions: readonly VersionNotes[]; onClose: () => void }): ReactNode {
  const { versions, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const done = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
    done.current?.focus()
  }, [])
  return (
    <dialog ref={dialog} className={popup} aria-labelledby="update-notes-title" onClose={onClose}>
      <div className={popupScroll}>
        {versions.map((notes, i) => (
          <article key={notes.version}>
            <Notes
              notes={notes}
              title={i === 0 ? t.whatsNew(notes.version) : notes.version}
              {...(i === 0 ? { titleId: 'update-notes-title' } : {})}
              note={i > 0 && notes.date ? releaseDay(notes.date) : undefined}
            />
          </article>
        ))}
      </div>
      <div className={popupActions}>
        <button
          type="button"
          className={`${btn} ${ghost}`}
          onClick={() => {
            dialog.current?.close()
            navigate({ page: 'updateNotes' })
          }}
        >
          {t.earlier}
        </button>
        <button
          ref={done}
          type="button"
          className={`${btn} ${primary}`}
          onClick={() => dialog.current?.close()}
        >
          {t.done}
        </button>
      </div>
    </dialog>
  )
}

export function NotesPopup(props: { settings: SettingsView; current: string }): ReactNode {
  const { settings, current } = props
  const queryClient = useQueryClient()
  // Gone at once when closed, even if saving that fails (then it shows again next time).
  const [closed, setClosed] = useState(false)
  const seen = useMutation({
    mutationFn: () => invoke('updates:notesSeen'),
    onSuccess: (saved) => queryClient.setQueryData(SETTINGS_KEY, saved)
  })
  const versions = unseenNotes(settings.internal.notesSeen, current)
  if (closed || versions.length === 0) return null
  return (
    <Popup
      versions={versions}
      onClose={() => {
        setClosed(true)
        seen.mutate()
      }}
    />
  )
}
