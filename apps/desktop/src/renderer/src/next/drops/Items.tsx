// A campaign's items side by side: each one's picture, name and progress.
import { imageSrc, type CampaignView } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { huesOf } from '../art'
import { DropState } from '../DropList'
import { icons } from '../icons'
import { Truncated } from '../parts'
import { strings } from '../strings'
import ui from '../ui.module.css'
import styles from './Drops.module.css'

const t = strings.dropList
const Icon = icons
/** More than this many fold into "Show all"; one more is shown instead of folded. */
const SHOWN = 6

export function Items(props: {
  campaign: CampaignView
  now: number
  /** The drop being collected now. */
  current?: string | undefined
}): ReactNode {
  const { campaign, now, current } = props
  const [all, setAll] = useState(false)
  const drops = [...campaign.drops].sort((a, b) => a.requiredMinutes - b.requiredMinutes)
  const folds = drops.length > SHOWN + 1
  // Folded, claimed ones give way to what's still to come.
  const shown =
    folds && !all
      ? [...drops]
          .sort((a, b) => Number(a.claimed) - Number(b.claimed))
          .slice(0, SHOWN)
          .sort((a, b) => drops.indexOf(a) - drops.indexOf(b))
      : drops
  if (drops.length === 0) return <div className={ui['muted']}>{t.empty}</div>
  return (
    <div className={styles['itemsWrap']}>
      <ul className={styles['items']} aria-label={t.label(campaign.name)}>
        {shown.map((d) => (
          <li
            key={d.id}
            className={`${styles['item']} ${d.claimed ? styles['itemDone'] : ''}`}
            aria-current={d.id === current || undefined}
          >
            <span className={ui['dropArt']} style={huesOf(d.name)} aria-hidden="true">
              {d.imageUrl ? <img src={imageSrc(d.imageUrl)} alt="" /> : <Icon.reward />}
            </span>
            <div className={styles['itemText']}>
              <Truncated text={d.name} className={ui['dropName']} selectable />
              <DropState drop={d} now={now} />
              {!d.claimed && d.minutes > 0 && (
                <div
                  className={ui['dropBar']}
                  role="progressbar"
                  aria-label={d.name}
                  aria-valuemin={0}
                  aria-valuemax={d.requiredMinutes}
                  aria-valuenow={Math.floor(d.minutes)}
                >
                  <i
                    style={{ width: `${Math.min(100, (d.minutes / d.requiredMinutes) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {folds && (
        <button
          type="button"
          className={styles['showAll']}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? t.showFewer : t.showAll(drops.length)}
        </button>
      )}
    </div>
  )
}
