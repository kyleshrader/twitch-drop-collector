// What's new, once after an update, over Drops.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { SETTINGS_KEY } from '../../live'
import { unseenNotes, type VersionNotes } from '../../next/notes/versions'
import { navigate } from '../router'
import type { PlatformState } from '../sources'
import { Button, IconButton } from '../ui/Button'
import { groupCovers } from './covers'
import { longDay, shortVersion } from './format'
import styles from './Notes.module.css'
import { NotesBody } from './NotesBody'
import { text as t } from './text'

function Popup(props: {
  versions: readonly [VersionNotes, ...VersionNotes[]]
  covers: readonly { game: string; url: string }[]
  onClose: () => void
}): ReactNode {
  const { versions, covers, onClose } = props
  const [newest, ...older] = versions
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    // The dialog itself takes focus, so no button is ringed as it opens; Tab reaches them.
    dialog.current?.showModal()
    dialog.current?.focus()
  }, [])
  const close = (): void => dialog.current?.close()
  return (
    <dialog
      ref={dialog}
      className={styles['dialog']}
      tabIndex={-1}
      aria-labelledby="whats-new-title"
      onClose={onClose}
    >
      <div className={styles['dialogHead']}>
        <h2 id="whats-new-title">{t.whatsNewIn(shortVersion(newest.version))}</h2>
        {newest.date && <span className={styles['date']}>{longDay(newest.date)}</span>}
        <span className={styles['grow']} />
        <IconButton label={t.close} icon="x" className={styles['closeIcon']} onClick={close} />
      </div>
      <div className={styles['dialogBody']}>
        <NotesBody notes={newest} covers={covers} />
        {older.map((notes) => (
          <section key={notes.version} className={styles['older']}>
            <h2>
              {t.version(notes.version)}
              {notes.date && <span className={styles['date']}>{longDay(notes.date)}</span>}
            </h2>
            <NotesBody notes={notes} covers={covers} />
          </section>
        ))}
      </div>
      <div className={styles['dialogFoot']}>
        <Button
          variant="ghost"
          className={styles['allVersions']}
          onClick={() => {
            close()
            navigate({ page: 'updateNotes' })
          }}
        >
          {t.all}
        </Button>
        <span className={styles['grow']} />
        <button type="button" className={styles['done']} onClick={close}>
          {t.close}
        </button>
      </div>
    </dialog>
  )
}

export function NotesPopup(props: {
  settings: SettingsView
  sources: readonly PlatformState[]
  current: string
}): ReactNode {
  const { settings, sources, current } = props
  const queryClient = useQueryClient()
  // Gone at once when closed, even if saving that fails (then it shows again next time).
  const [closed, setClosed] = useState(false)
  const seen = useMutation({
    mutationFn: () => invoke('updates:notesSeen'),
    onSuccess: (saved) => queryClient.setQueryData(SETTINGS_KEY, saved)
  })
  const [newest, ...older] = unseenNotes(settings.internal.notesSeen, current)
  if (closed || !newest) return null
  return (
    <Popup
      versions={[newest, ...older]}
      covers={groupCovers(settings, sources)}
      onClose={() => {
        setClosed(true)
        seen.mutate()
      }}
    />
  )
}
