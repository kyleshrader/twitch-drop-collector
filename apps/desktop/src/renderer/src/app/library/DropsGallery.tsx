// Every drop received, as pictures (the design's Drops view).
import { memo, useMemo, useState, type ReactNode } from 'react'
import type { PlatformDrop } from '../data'
import { DropArt } from '../ui/DropArt'
import { PlatformMark } from '../ui/PlatformMark'
import ui from '../ui/ui.module.css'
import { DropDialog } from './DropDialog'
import { claimedWhen, galleryOf, type Item } from './gallery'
import { LoadingCovers } from './GamesView'
import { searchItems } from './gallery-items'
import styles from './Library.module.css'
import { strings } from './strings'
import { Windowed } from './Windowed'

const t = strings

const Tile = memo(function Tile(props: {
  item: Item
  at: number
  onOpen: (item: Item) => void
}): ReactNode {
  const { item, at, onOpen } = props
  return (
    <button type="button" className={styles['tile']} data-at={at} onClick={() => onOpen(item)}>
      <span className={styles['stage']}>
        <DropArt url={item.imageUrl} size="card" />
        {item.claims.length > 1 && (
          <span className={styles['times']} aria-label={t.times(item.claims.length)}>
            <span className={ui['caps']}>×{item.claims.length}</span>
          </span>
        )}
      </span>
      <span className={styles['name']} title={item.name}>
        {item.name}
      </span>
      <span className={styles['from']}>
        <PlatformMark platform={item.platform} />
        <span className={ui['cut']} title={item.game}>
          {item.game}
        </span>
      </span>
    </button>
  )
})

export function DropsGallery(props: {
  drops: readonly PlatformDrop[] | undefined
  query: string
  by: 'date' | 'game'
  now: number
}): ReactNode {
  const { drops, query, by, now } = props
  const [open, setOpen] = useState<Item>()
  const headings = useMemo(() => galleryOf(drops ?? [], by, now), [drops, by, now])
  if (!drops) return <LoadingCovers small={false} />
  const shown = query.trim()
    ? headings.flatMap((h) => {
        const items = searchItems(h.items, query) as Item[]
        const count = items.reduce((n, i) => n + i.claims.length, 0)
        return items.length ? [{ ...h, items, count }] : []
      })
    : headings
  return (
    <>
      {shown.length === 0 && (
        <div className={styles['none']}>{drops.length === 0 ? t.noDrops : t.noDropsMatch}</div>
      )}
      {shown.map((h) => (
        <section key={h.label} className={styles['section']} aria-label={h.label}>
          <div className={styles['head']}>
            <h2>{h.label}</h2>
            <span>{t.dropCount(h.count)}</span>
          </div>
          <Windowed items={h.items} className={styles['tiles']} keys="grid">
            {(item, at) => <Tile key={item.key} at={at} item={item} onOpen={setOpen} />}
          </Windowed>
        </section>
      ))}
      {open && (
        <DropDialog
          name={open.name}
          imageUrl={open.imageUrl}
          videoUrl={open.videoUrl}
          onClose={() => setOpen(undefined)}
        >
          <div className={styles['dialogName']}>{open.name}</div>
          <div className={styles['dialogFrom']}>
            <PlatformMark platform={open.platform} />
            <span className={ui['cut']}>{open.game}</span>
            <span className={ui['grow']} />
            {claimedWhen(open.claims[0]?.claimedAt, now)}
          </div>
        </DropDialog>
      )}
    </>
  )
}
