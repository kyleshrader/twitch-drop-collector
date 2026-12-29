// One version's notes, drawn the same in the popup after an update and on the Update notes page.
import type { ReactNode } from 'react'
import { icons } from '../icons'
import { strings } from '../strings'
import styles from './Notes.module.css'
import type { VersionNotes } from './versions'

const t = strings.updateNotes
const Icon = icons
const {
  banner,
  bannerSide,
  bannerTwitch,
  bannerKick,
  bannerDrop,
  bannerBar,
  bannerName,
  bannerMark,
  content,
  heading,
  intro,
  highlights,
  highlightList,
  picture,
  pictureRow,
  pictureMoved,
  pictureMakesRoom,
  changes
} = styles

function NameBanner(): ReactNode {
  const side = (className: string | undefined, drop: string, left: string): ReactNode => (
    <div className={`${bannerSide} ${className}`}>
      <div className={bannerDrop}>
        <b>{drop}</b>
        <span>{left}</span>
      </div>
      <div className={bannerBar}>
        <i />
      </div>
    </div>
  )
  return (
    <div className={banner} role="img" aria-label={strings.title}>
      {side(bannerTwitch, t.art.twitch, t.art.minutes(18))}
      {side(bannerKick, t.art.kick, t.art.minutes(41))}
      <div className={bannerName}>
        <span className={bannerMark}>
          <Icon.brand />
        </span>
        {strings.title}
      </div>
    </div>
  )
}

/** A game being dragged up in its group. */
function GroupsPicture(): ReactNode {
  return (
    <div className={picture} aria-hidden="true">
      <b>{t.art.group}</b>
      <span className={pictureRow}>Rust</span>
      <span className={`${pictureRow} ${pictureMakesRoom}`}>Path of Exile 2</span>
      <span className={`${pictureRow} ${pictureMoved}`}>Marvel Rivals</span>
      <b>{t.art.otherGroup}</b>
      <span className={pictureRow}>Warframe</span>
    </div>
  )
}

export function Notes(props: {
  notes: VersionNotes
  /** Its heading: the version alone on the page, a sentence in the popup. */
  title: string
  titleId?: string
  /** Beside the title. */
  note?: string | undefined
}): ReactNode {
  const { notes, title, titleId, note } = props
  return (
    <>
      {notes.banner === 'name' && <NameBanner />}
      <div className={content}>
        <header>
          <div className={heading}>
            <h2 id={titleId}>{title}</h2>
            {note && <span>{note}</span>}
          </div>
          <p className={intro}>{notes.intro}</p>
        </header>
        {notes.highlights && (
          <div className={highlights}>
            {notes.picture === 'groups' && <GroupsPicture />}
            <div className={highlightList}>
              {notes.highlights.map((h) => (
                <section key={h.title}>
                  <h3>{h.title}</h3>
                  <p>{h.text}</p>
                </section>
              ))}
            </div>
          </div>
        )}
        <section className={changes}>
          {notes.highlights && <h3>{t.also}</h3>}
          <ul>
            {notes.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
