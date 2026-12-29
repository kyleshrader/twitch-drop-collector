// Claimed drops of the campaigns that are listed now, newest first, and the ones waiting for a
// linked account. Rows can be hidden; the hidden ones are remembered on this computer.
import { imageSrc, type CampaignView, type DropView } from '@tdc/ipc-contract'
import { useId, type ReactNode } from 'react'
import { huesOf } from '../art'
import { useLocalSet, useOpenExternal, useStoredFlag } from '../data'
import { minutesUntil, shortDate, whenLabel } from '../format'
import { icons } from '../icons'
import { PlatformName, SectionTitle, Truncated } from '../parts'
import type { Platform } from '../platform'
import { strings } from '../strings'
import ui from '../ui.module.css'
import styles from './Drops.module.css'
import type { Source } from './shelves'

const t = strings.completed
const Icon = icons
const { completed, completedHead, row, rowTitle, rowSub, when, hiddenNote } = styles
const { btn, btnSmall, ghost, iconButton, small, dropArt, grow, muted } = ui

interface Done {
  key: string
  platform: Platform
  drop: DropView
  campaign: CampaignView
}

export function Completed(props: { sources: readonly Source[]; now: number }): ReactNode {
  const { sources, now } = props
  const openExternal = useOpenExternal()
  const hidden = useLocalSet('tdc.next.completedHidden')
  const [collapsed, setCollapsed] = useStoredFlag('tdc.next.collapsed.completed')
  const bodyId = useId()
  // Newest claims first; drops without a claim time (claimed before the app kept one, or
  // waiting for a linked account) follow, newest campaigns first.
  const all: Done[] = sources
    .flatMap(({ platform, miner }) =>
      miner.campaigns.flatMap((campaign) =>
        campaign.drops
          .filter((d) => d.claimed || d.awaitsConnection)
          .map((drop) => ({ key: `${campaign.id}:${drop.id}`, platform, drop, campaign }))
      )
    )
    .sort(
      (a, b) =>
        (b.drop.claimedAt ?? '').localeCompare(a.drop.claimedAt ?? '') ||
        b.campaign.endsAt.localeCompare(a.campaign.endsAt) ||
        b.drop.requiredMinutes - a.drop.requiredMinutes
    )
  const shown = all.filter((d) => !hidden.has(d.key))
  if (all.length === 0) return null

  return (
    <section className={completed} aria-label={t.label}>
      <div className={completedHead}>
        <SectionTitle
          label={t.label}
          collapsed={collapsed}
          controls={bodyId}
          onToggle={() => setCollapsed(!collapsed)}
        />
        <span className={`${muted} ${grow}`}>{shown.length}</span>
        {!collapsed && shown.length > 0 && (
          <button
            type="button"
            className={`${btn} ${btnSmall} ${ghost}`}
            onClick={() => hidden.add(shown.map((d) => d.key))}
          >
            {t.clearAll}
          </button>
        )}
      </div>
      <div id={bodyId} hidden={collapsed}>
        <div data-keys="cards">
          {shown.length === 0 && <div className={muted}>{t.empty}</div>}
          {shown.map(({ key, platform, drop, campaign }) => {
            const ended = minutesUntil(campaign.endsAt, now) <= 0
            const rewards = drop.rewards.join(', ')
            return (
              <div key={key} className={row} data-key-card data-target={drop.id}>
                <span className={dropArt} style={huesOf(drop.name)} aria-hidden="true">
                  {drop.imageUrl ? <img src={imageSrc(drop.imageUrl)} alt="" /> : <Icon.reward />}
                </span>
                <div className={grow}>
                  <Truncated text={drop.name} className={rowTitle} selectable />
                  <Truncated
                    text={t.detail(
                      rewards === drop.name ? '' : rewards,
                      campaign.game,
                      campaign.name
                    )}
                    className={rowSub}
                    selectable
                  />
                </div>
                <PlatformName platform={platform} />
                <span className={when}>
                  {drop.claimedAt
                    ? whenLabel(drop.claimedAt, now)
                    : ended
                      ? t.ended(shortDate(campaign.endsAt))
                      : t.ends(shortDate(campaign.endsAt))}
                </span>
                {drop.awaitsConnection && campaign.linkUrl && (
                  <button
                    type="button"
                    className={btn}
                    onClick={() => openExternal(campaign.linkUrl!)}
                  >
                    <Icon.link />
                    {t.linkToClaim}
                  </button>
                )}
                <button
                  type="button"
                  className={`${iconButton} ${small}`}
                  aria-label={t.hideLabel(drop.name)}
                  data-tip={t.hide}
                  onClick={() => hidden.add([key])}
                >
                  <Icon.close />
                </button>
              </div>
            )
          })}
        </div>
        {hidden.size > 0 && (
          <div className={hiddenNote}>
            {t.hidden(hidden.size)}
            <button type="button" className={`${btn} ${btnSmall} ${ghost}`} onClick={hidden.clear}>
              <Icon.undo />
              {t.undo}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
