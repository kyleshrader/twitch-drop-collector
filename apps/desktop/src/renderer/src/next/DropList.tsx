// A campaign's drops: each one's picture, reward and progress, or that it's claimed.
import { imageSrc, type CampaignView, type DropView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { huesOf } from './art'
import { minutesUntil, shortDate } from './format'
import { icons } from './icons'
import { Truncated } from './parts'
import { strings } from './strings'
import ui from './ui.module.css'

const t = strings.dropList
const Icon = icons
const {
  expandButton,
  dropList,
  dropRow,
  dropArt,
  dropText,
  dropName,
  dropBar,
  dropState,
  dropWarn,
  muted
} = ui

/** The chevron that expands a campaign; `controls` is the ID of the list it shows. */
export function ExpandButton(props: {
  campaign: string
  expanded: boolean
  controls: string
  onToggle: () => void
}): ReactNode {
  const { campaign, expanded, controls, onToggle } = props
  return (
    <button
      type="button"
      className={expandButton}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={expanded ? t.hide(campaign) : t.show(campaign)}
      onClick={onToggle}
    >
      <Icon.down />
    </button>
  )
}

export function DropState(props: { drop: DropView; now: number }): ReactNode {
  const { drop: d, now } = props
  if (d.claimed) {
    return (
      <span className={dropState}>
        <Icon.check />
        {t.status.claimed}
      </span>
    )
  }
  if (d.awaitsConnection) {
    return <span className={`${dropState} ${dropWarn}`}>{t.status.awaitsLink}</span>
  }
  if (d.minutes >= d.requiredMinutes) return <span className={dropState}>{t.status.finished}</span>
  if (minutesUntil(d.endsAt, now) <= 0) return <span className={dropState}>{t.status.ended}</span>
  return (
    <span className={dropState}>
      {d.minutes > 0
        ? t.minutes(Math.floor(d.minutes), d.requiredMinutes)
        : t.needs(d.requiredMinutes)}
    </span>
  )
}

export function DropList(props: { id?: string; campaign: CampaignView; now: number }): ReactNode {
  const { id, campaign, now } = props
  const drops = [...campaign.drops].sort((a, b) => a.requiredMinutes - b.requiredMinutes)
  if (drops.length === 0) {
    return (
      <div id={id} className={muted}>
        {t.empty}
      </div>
    )
  }
  return (
    <ul id={id} className={dropList} aria-label={t.label(campaign.name)}>
      {drops.map((d) => {
        // Drops with their own dates inside the campaign's say so (the same days don't count).
        const ownWindow =
          shortDate(d.startsAt) !== shortDate(campaign.startsAt) ||
          shortDate(d.endsAt) !== shortDate(campaign.endsAt)
        const rewards = d.rewards.join(', ')
        const started = !d.claimed && d.minutes > 0 && d.minutes < d.requiredMinutes
        return (
          <li key={d.id} className={dropRow}>
            <span className={dropArt} style={huesOf(d.name)} aria-hidden="true">
              {d.imageUrl ? <img src={imageSrc(d.imageUrl)} alt="" /> : <Icon.reward />}
            </span>
            <div className={dropText}>
              <Truncated text={d.name} className={dropName} selectable />
              {rewards && rewards !== d.name && <Truncated text={rewards} selectable />}
              {ownWindow && <span>{t.window(shortDate(d.startsAt), shortDate(d.endsAt))}</span>}
              {started && (
                <div
                  className={dropBar}
                  role="progressbar"
                  aria-label={d.name}
                  aria-valuemin={0}
                  aria-valuemax={d.requiredMinutes}
                  aria-valuenow={Math.floor(d.minutes)}
                >
                  <i style={{ width: `${(d.minutes / d.requiredMinutes) * 100}%` }} />
                </div>
              )}
            </div>
            <DropState drop={d} now={now} />
          </li>
        )
      })}
    </ul>
  )
}
