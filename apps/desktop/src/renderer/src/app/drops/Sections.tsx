// Under Up next: Upcoming and Completed. Each folds.
import { memo, type ReactNode } from 'react'
import { useLocalSet, useStoredFlag } from '../data'
import { hoursMinutes, minutesUntil } from '../format'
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
import styles from './Lists.module.css'
import { listStrings } from './lists-strings'
import type { Done, Listed, Side } from './model'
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
                <span className={styles['wideStart']}>{whenShort(campaign.startsAt, now)}</span>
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
                  <div className={`${styles['grow']} ${styles['soon']}`}>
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

const HIDDEN_KEY = 'tdc.next.completedHidden'
/** What was cleared since the app started, which Undo brings back. */
const cleared = new Set<string>()

export const Completed = memo(function Completed(props: {
  items: readonly Done[]
  now: number
}): ReactNode {
  const { items, now } = props
  const hidden = useLocalSet(HIDDEN_KEY)
  const [folded, setFolded] = useStoredFlag('tdc.next.collapsed.completed')
  const shown = items.filter((d) => !hidden.has(d.key))
  const undoable = items.filter((d) => hidden.has(d.key) && cleared.has(d.key))
  if (shown.length === 0 && undoable.length === 0) return null
  const hide = (keys: readonly string[]): void => {
    keys.forEach((key) => cleared.add(key))
    hidden.add(keys)
  }
  return (
    <section aria-labelledby="d-done">
      <SectionHeading
        title={t.completed}
        id="d-done"
        {...(shown.length ? { count: shown.length } : {})}
        open={!folded}
        onToggle={() => setFolded(!folded)}
      >
        <span className={styles['grow']} />
        {undoable.length > 0 && (
          <>
            <span className={styles['muted']} style={{ fontSize: 13 }}>
              {listStrings.hidden(undoable.length)}
            </span>
            <Button
              variant="ghost"
              onClick={() => {
                hidden.remove(undoable.map((d) => d.key))
                cleared.clear()
              }}
            >
              <Icon name="undo" size={13} />
              {listStrings.undo}
            </Button>
          </>
        )}
        {shown.length > 0 && (
          <Button variant="ghost" onClick={() => hide(shown.map((d) => d.key))}>
            {t.clearAll}
          </Button>
        )}
      </SectionHeading>
      {!folded && shown.length > 0 && (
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
                <span className={styles['wideStart']} style={{ lineHeight: '50px' }}>
                  {drop.claimedAt ? whenShort(drop.claimedAt, now) : listStrings.unknown}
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
                    onClick={() => hide([key])}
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
