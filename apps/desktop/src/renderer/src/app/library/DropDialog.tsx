// One drop, large: turning when there's a clip of it, else its picture.
import { useEffect, useRef, type ReactNode } from 'react'
import { DropArt } from '../ui/DropArt'
import { Icon } from '../ui/Icon'
import { buttonClass } from '../ui/button-class'
import styles from './DropDialog.module.css'
import { strings } from './strings'

export function DropDialog(props: {
  name: string
  imageUrl: string | undefined
  videoUrl?: string | undefined
  /** The game page's is wider, with its own lines under the picture. */
  wide?: boolean
  onClose: () => void
  children: ReactNode
}): ReactNode {
  const { name, imageUrl, videoUrl, wide = false, onClose, children } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={`${styles['dialog']} ${wide ? styles['wide'] : ''}`}
      aria-label={name}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A click on the backdrop lands on the dialog itself.
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className={styles['box']}>
        <span className={styles['stage']}>
          <DropArt
            url={imageUrl}
            size="large"
            video={videoUrl}
            label={strings.videoOf(name)}
            turnable={wide}
          />
        </span>
        <button
          type="button"
          className={`${buttonClass('onArtwork')} ${styles['close']}`}
          aria-label={strings.close}
          title={strings.close}
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
        {children}
      </div>
    </dialog>
  )
}
