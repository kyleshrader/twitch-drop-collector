// The large card of one drop (the design's App-Game): opened from a card.
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { buttonClass } from '../ui/button-class'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import ui from '../ui/ui.module.css'
import type { PlatformCampaign } from '../platform'
import styles from './GamePage.module.css'
import type { DropLine } from './model'
import { strings } from './strings'
import { Viewer } from './Viewer'

export interface Big {
  name: string
  imageUrl: string | undefined
  videoUrl?: string | undefined
  when: string
  tone: DropLine['tone']
  platform: PlatformCampaign['platform']
  campaign: string | undefined
}

export function DropCard(props: { big: Big; onClose: () => void }): ReactNode {
  const { big, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  // A layout effect: the dialog must close while still on the page, or focus isn’t handed back.
  useLayoutEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={styles['dialog']}
      aria-label={big.name}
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
        <Viewer
          url={big.imageUrl}
          video={big.videoUrl}
          label={strings.videoOf(big.name)}
          className={styles['dialogStage']}
        />
        <button
          type="button"
          className={`${buttonClass('onArtwork')} ${styles['close']}`}
          aria-label={strings.close}
          onClick={onClose}
        >
          <Icon name="x" />
        </button>
        <div className={styles['dialogText']}>
          <div className={styles['dialogTop']}>
            <span className={`${ui['cut']} ${ui['grow']} ${styles['dialogName']}`}>{big.name}</span>
            <span className={`${styles['dialogWhen']} ${styles[`tone-${big.tone}`]}`}>
              {big.when}
            </span>
          </div>
          <div className={styles['dialogFrom']}>
            <PlatformMark platform={big.platform} />
            <span className={ui['cut']}>{big.campaign}</span>
          </div>
        </div>
      </div>
    </dialog>
  )
}
