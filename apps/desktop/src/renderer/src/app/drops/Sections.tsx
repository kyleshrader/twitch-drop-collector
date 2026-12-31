// Under Up next: Upcoming, Not linked and Completed. Each folds.
import { memo, type ReactNode } from 'react'
import { useLocalSet, useOpenExternal, useStoredFlag } from '../data'
import { duration, hoursMinutes, minutesUntil } from '../format'
import { PLATFORM_INFO } from '../platform'
import { strings } from '../strings'
import { Button, IconButton } from '../ui/Button'
import { Cover } from '../ui/Cover'
import { DropPicture } from '../ui/DropPicture'
import { GroupPill } from '../ui/GroupPill'
import { Icon } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { SectionHeading } from '../ui/SectionHeading'
import ui from '../ui/ui.module.css'
import { boxArtOf } from './art'
import styles from './Drops.module.css'
import { endsIn, type Done, type Listed, type Side } from './model'
import { startsIn, whenShort } from './text'

const t = strings.drops

const artOf = (sides: readonly Side[], { platform, campaign }: Listed): string | undefined =>
  boxArtOf(sides.find((s) => s.platform === platform)!.miner, campaign)

const sorted = (campaign: Listed['campaign']) =>
  [...campaign.drops].sort((a, b) => a.requiredMinutes - b.requiredMinutes)

const Mark = (props: Pick<Listed, 'platform'> & { className?: string | undefined }): ReactNode => (
  <span className={`${styles['node']} ${props.className ?? ''}`} style={{ left: 103 }}>
    <PlatformMark platform={props.platform} style={{ display: 'block' }} />
  </span>
)

export const Upcoming = memo(function Upcoming(props: {
  items: readonly Listed[]
  sides: readonly Side[]
  now: number
}): ReactNode {
  const { items, sides, now } = props
  const [folded, setFolded] = useStoredFlag('tdc.next.collapsed.upcoming')
  return (
    <section aria-labelledby="d-up">
      <SectionHeading
        title={t.upcoming}
        id="d-up"
        count={items.length}
        open={!folded}
        onToggle={() => setFolded(!folded)}
      />
      {!folded && (
        <div data-keys="cards">
          {items.map((item) => {
            const { platform, campaign } = item
            const info = t.dropsAndTime(
              campaign.drops.length,
              hoursMinutes(Math.max(0, ...campaign.drops.map((d) => d.requiredMinutes)))
            )
            return (
              <div
                key={`${platform}:${campaign.id}`}
                className={styles['item']}
                data-key-card
                data-target={campaign.id}
              >
                <span className={`${styles['num']} ${styles['wide']}`}>
                  {whenShort(campaign.startsAt, now)}
                </span>
                <Mark platform={platform} />
                <div className={`${styles['card']} ${styles['upcoming']}`}>
                  <Cover game={campaign.game} url={artOf(sides, item)} width={33} height={44} />
                  <div
                    className={`${styles['cut']} ${styles['strong']}`}
                    style={{ flex: '0 1 168px', minWidth: 0, fontWeight: 600 }}
                    title={campaign.game}
                  >
                    {campaign.game}
                  </div>
                  <span
                    className={styles['cut']}
                    style={{ flex: '0 1 180px', minWidth: 0, fontWeight: 500 }}
                    title={campaign.name}
                  >
                    {campaign.name}
                  </span>
                  <div
                    className={`${styles['row']} ${styles['grow']} ${styles['soon']}`}
                    style={{ gap: 4, overflow: 'hidden' }}
                  >
                    {sorted(campaign).map((d) => (
                      <DropPicture
                        key={d.id}
                        name={d.name}
                        imageUrl={d.imageUrl}
                        state="waiting"
                        size={32}
                      />
                    ))}
                    <span
                      className={`${styles['muted']} ${styles['cut']}`}
                      style={{ marginLeft: 5, fontSize: 13 }}
                    >
                      {info}
                    </span>
                  </div>
                  <span
                    className={styles['num']}
                    style={{ width: 124, flex: 'none', fontSize: 13 }}
                  >
                    {t.startsIn(startsIn(Math.max(0, minutesUntil(campaign.startsAt, now))))}
                  </span>
                  <span style={{ width: 134, flex: 'none' }}>
                    <GroupPill game={campaign.game} maxWidth={134} />
                  </span>
                  {/* Nothing in its menu applies before it starts. */}
                  <button
                    type="button"
                    className={ui['iconButton']}
                    aria-label={t.campaignMenu(campaign.name)}
                    title={t.campaignMenu(campaign.name)}
                    disabled
                  >
                    <Icon name="dots" size={16} stroke={3} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
})

export const NotLinked = memo(function NotLinked(props: {
  items: readonly Listed[]
  sides: readonly Side[]
  now: number
  folded: boolean
  onFold: (folded: boolean) => void
  anchor: (el: HTMLElement | null) => void
}): ReactNode {
  const { items, sides, now, folded, anchor } = props
  const openExternal = useOpenExternal()
  return (
    <section aria-labelledby="d-links" ref={anchor}>
      <SectionHeading
        title={t.notLinked}
        id="d-links"
        count={items.length}
        open={!folded}
        onToggle={() => props.onFold(!folded)}
        marginBottom={8}
      />
      {!folded && (
        <div className={styles['grid']} data-keys="cards">
          {items.map((item) => {
            const { platform, campaign } = item
            const url = campaign.linkUrl
            const line = `${campaign.name} · ${t.endsIn(duration(endsIn(campaign, now)))}`
            return (
              <div
                key={`${platform}:${campaign.id}`}
                className={`${styles['card']} ${styles['unlinked']}`}
                data-key-card
                data-target={campaign.id}
              >
                <Cover game={campaign.game} url={artOf(sides, item)} width={42} height={56} />
                <div className={styles['grow']}>
                  <div className={styles['row']} style={{ gap: 7 }}>
                    <PlatformMark platform={platform} />
                    <span
                      className={`${styles['cut']} ${styles['strong']}`}
                      style={{ fontWeight: 600 }}
                      title={campaign.game}
                    >
                      {campaign.game}
                    </span>
                  </div>
                  <div
                    className={`${styles['cut']} ${styles['muted']}`}
                    style={{ fontSize: 12.5, lineHeight: '17px' }}
                    title={line}
                  >
                    {line}
                  </div>
                  <div
                    className={styles['row']}
                    style={{ gap: 3, marginTop: 2, overflow: 'hidden' }}
                  >
                    {sorted(campaign).map((d) => (
                      <DropPicture
                        key={d.id}
                        name={d.name}
                        imageUrl={d.imageUrl}
                        state="waiting"
                        size={20}
                        radius={3}
                      />
                    ))}
                  </div>
                </div>
                <Button
                  disabled={!url}
                  aria-label={t.linkAccountFor(campaign.game, PLATFORM_INFO[platform].name)}
                  onClick={() => openExternal(url!)}
                >
                  <Icon name="link" size={13} />
                  {t.linkAccount}
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
})

const HIDDEN_KEY = 'tdc.next.completedHidden'

export const Completed = memo(function Completed(props: {
  items: readonly Done[]
  now: number
}): ReactNode {
  const { items, now } = props
  const hidden = useLocalSet(HIDDEN_KEY)
  const [folded, setFolded] = useStoredFlag('tdc.next.collapsed.completed')
  const shown = items.filter((d) => !hidden.has(d.key))
  if (shown.length === 0) return null
  return (
    <section aria-labelledby="d-done">
      <SectionHeading
        title={t.completed}
        id="d-done"
        count={shown.length}
        open={!folded}
        onToggle={() => setFolded(!folded)}
      >
        <span className={styles['grow']} />
        <Button variant="ghost" onClick={() => hidden.add(shown.map((d) => d.key))}>
          {t.clearAll}
        </Button>
      </SectionHeading>
      {!folded && (
        <div data-keys="cards">
          {shown.map(({ key, platform, campaign, drop }) => {
            const sub = `${campaign.game}, ${campaign.name}`
            return (
              <div
                key={`${platform}:${key}`}
                className={styles['item']}
                data-key-card
                data-target={drop.id}
              >
                <span
                  className={`${styles['num']} ${styles['wide']}`}
                  style={{ lineHeight: '50px' }}
                >
                  {drop.claimedAt ? whenShort(drop.claimedAt, now) : '–'}
                </span>
                <Mark platform={platform} className={styles['doneNode']} />
                <div className={`${styles['card']} ${styles['done']}`}>
                  <DropPicture
                    name={drop.name}
                    imageUrl={drop.imageUrl}
                    state="waiting"
                    size={38}
                  />
                  <span
                    className={`${styles['cut']} ${styles['strong']}`}
                    style={{ fontWeight: 600 }}
                    title={drop.name}
                  >
                    {drop.name}
                  </span>
                  <span
                    className={`${styles['cut']} ${styles['muted']} ${styles['grow']}`}
                    style={{ fontSize: 13 }}
                    title={sub}
                  >
                    {sub}
                  </span>
                  <span className={styles['tag']}>
                    <Icon name="check" size={13} style={{ color: 'var(--success)' }} />
                    {t.claimed}
                  </span>
                  <IconButton
                    label={t.clear(drop.name)}
                    icon="x"
                    iconSize={13}
                    onClick={() => hidden.add([key])}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
})
