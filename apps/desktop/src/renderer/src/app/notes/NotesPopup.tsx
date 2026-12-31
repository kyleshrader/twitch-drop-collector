// What's new, once after an update, over Drops.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { SettingsView } from '@tdc/ipc-contract'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { SETTINGS_KEY } from '../../live'
import { navigate } from '../router'
import type { PlatformState } from '../sources'
import { Button, IconButton } from '../ui/Button'
import { groupCovers } from './covers'
import { longDay, shortVersion } from './format'
import styles from './Notes.module.css'
import { NotesBody, NoteList } from './NotesBody'
import { text as t } from './text'
import { popupNotes, type VersionNotes } from './versions'

/** A skipped version in short: its highlights and changes as one list. */
const shortList = (n: VersionNotes): string[] => [
  ...(n.highlights ?? []).map((h) => `${h.title}. ${h.text}`),
  ...n.changes,
  ...(n.fixed ?? [])
]

function Popup(props: {
  popup: NonNullable<ReturnType<typeof popupNotes>>
  covers: readonly { game: string; url: string }[]
  onClose: () => void
}): ReactNode {
  const { popup, covers, onClose } = props
  const { notes: newest, since, also } = popup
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
        {also.length > 0 && (
          <>
            <div className={styles['since']}>{t.alsoSince(since)}</div>
            {also.map((notes) => (
              <section key={notes.version} className={styles['older']}>
                <h3>
                  <span>{notes.version}</span>
                  {notes.date && <span className={styles['date']}>{longDay(notes.date)}</span>}
                </h3>
                <NoteList items={shortList(notes)} />
              </section>
            ))}
          </>
        )}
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
  const popup = popupNotes(settings.internal.notesSeen, current)
  if (closed || !popup) return null
  return (
    <Popup
      popup={popup}
      covers={groupCovers(settings, sources)}
      onClose={() => {
        setClosed(true)
        seen.mutate()
      }}
    />
  )
}
