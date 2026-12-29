// The Library's Drops view: every claimed drop as a picture, and a closer look at one.
// What's an item and how they're grouped comes from gallery-items.ts; this file only draws them.
import { gameKey, imageSrc, type CollectedDropView } from '@tdc/ipc-contract'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { huesOf } from '../art'
import { fullDate } from '../format'
import { icons } from '../icons'
import { Segmented } from '../parts'
import { routeHref } from '../router'
import { strings } from '../strings'
import ui from '../ui.module.css'
import {
  GALLERY_SORTS,
  groupItems,
  itemsOf,
  searchItems,
  type GalleryItem,
  type GallerySort
} from './gallery-items'
import galleryStyles from './Gallery.module.css'
import games from '../Games.module.css'

const t = strings.library.gallery
const Icon = icons
const { shelf, shelfHead, count: countOf } = games
const {
  bar,
  items: itemsClass,
  item: itemClass,
  picture,
  count,
  hasVideo,
  name,
  sub,
  viewer,
  close,
  facts
} = galleryStyles
const { search, empty, muted, iconButton, grow, selectable } = ui

function Picture(props: { item: GalleryItem }): ReactNode {
  const { item } = props
  return (
    <span className={picture} style={huesOf(item.name)}>
      {item.imageUrl ? (
        <img src={imageSrc(item.imageUrl)} alt="" loading="lazy" decoding="async" />
      ) : (
        <Icon.reward />
      )}
    </span>
  )
}

/** The item's video, turning in place of its picture; the picture if it can't play. */
function Video(props: { item: GalleryItem; url: string }): ReactNode {
  const { item, url } = props
  const [failed, setFailed] = useState(false)
  if (failed) return <Picture item={item} />
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <span className={picture}>
      <video
        src={url}
        {...(item.imageUrl ? { poster: imageSrc(item.imageUrl) } : {})}
        aria-label={t.videoOf(item.name)}
        autoPlay={!still}
        controls={still}
        loop
        muted
        playsInline
        onError={() => setFailed(true)}
      />
    </span>
  )
}

/** One item up close: its picture, and when and where it was claimed. */
function Viewer(props: {
  item: GalleryItem
  gameId: string | undefined
  onClose: () => void
}): ReactNode {
  const { item, gameId, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={viewer}
      aria-label={item.name}
      onClose={onClose}
      // A click on the backdrop lands on the dialog itself.
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current?.close()
      }}
    >
      <div>
        <button
          type="button"
          className={`${iconButton} ${close}`}
          aria-label={t.close}
          onClick={() => dialog.current?.close()}
        >
          <Icon.close />
        </button>
        {item.videoUrl ? <Video item={item} url={item.videoUrl} /> : <Picture item={item} />}
        <h2 className={selectable}>{item.name}</h2>
        {gameId ? (
          <a href={routeHref({ page: 'library', gameId, view: 'drops' })} onClick={onClose}>
            {item.game}
          </a>
        ) : (
          <span className={muted}>{item.game}</span>
        )}
        <ul className={facts} aria-label={t.claims}>
          {item.claims.map((c) => (
            <li key={c.id}>
              <span className={selectable}>{c.campaign ?? c.name}</span>
              <span className={muted}>{c.claimedAt ? fullDate(c.claimedAt) : t.noDate}</span>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  )
}

export function Gallery(props: {
  drops: readonly CollectedDropView[] | undefined
  /** Only these games' drops, by gameKey; every game's when absent. */
  games?: ReadonlySet<string>
  /** On a game's own page, its name needn't repeat. */
  oneGame?: boolean
  gameIdOf: (game: string) => string | undefined
  now: number
}): ReactNode {
  const { drops, games: only, oneGame = false, gameIdOf, now } = props
  const [sort, setSort] = useState<GallerySort>('newest')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<GalleryItem | undefined>()
  const all = useMemo(() => itemsOf(drops ?? []), [drops])
  if (!drops) return null
  const inScope = only ? all.filter((item) => only.has(gameKey(item.game))) : all
  const shown = searchItems(inScope, query)
  if (inScope.length === 0) return <p className={empty}>{t.none}</p>
  return (
    <>
      <div className={bar}>
        <span className={muted} data-testid="gallery-count">
          {t.count(
            shown.length,
            shown.reduce((n, item) => n + item.claims.length, 0)
          )}
        </span>
        <span className={grow} />
        <label className={search}>
          <Icon.search />
          <input
            type="search"
            placeholder={t.search}
            aria-label={t.search}
            aria-keyshortcuts="Control+F"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {!oneGame && (
          <Segmented
            label={t.sortLabel}
            options={GALLERY_SORTS.map((value) => ({ value, label: t.sorts[value] }))}
            value={sort}
            onChange={setSort}
          />
        )}
      </div>
      {shown.length === 0 && <div className={empty}>{t.noMatch}</div>}
      {groupItems(shown, sort, now).map((group) => {
        const heading = group.by === 'game' ? group.game : strings.library.headings[group.bucket]
        return (
          <section key={heading} className={shelf} aria-label={heading}>
            <div className={shelfHead}>
              <h2>{heading}</h2>
              <span className={countOf}>{t.items(group.items.length)}</span>
            </div>
            <div className={itemsClass} data-keys="grid">
              {group.items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={itemClass}
                  onClick={() => setOpen(item)}
                  data-testid="gallery-item"
                >
                  <Picture item={item} />
                  {item.videoUrl && (
                    <span className={hasVideo} role="img" aria-label={t.hasVideo}>
                      <Icon.play />
                    </span>
                  )}
                  {item.claims.length > 1 && (
                    <span className={count} aria-label={t.times(item.claims.length)}>
                      ×{item.claims.length}
                    </span>
                  )}
                  <span className={name} title={item.name}>
                    {item.name}
                  </span>
                  {!oneGame && group.by !== 'game' && <span className={sub}>{item.game}</span>}
                </button>
              ))}
            </div>
          </section>
        )
      })}
      {open && (
        <Viewer item={open} gameId={gameIdOf(open.game)} onClose={() => setOpen(undefined)} />
      )}
    </>
  )
}
