// What each platform is collecting now: the campaign, and every item in it with its progress.
import type { ReactNode } from 'react'
import { fullDate, minutesUntil } from '../format'
import { Cover, PlatformName, Truncated } from '../parts'
import { strings } from '../strings'
import ui from '../ui.module.css'
import styles from './Drops.module.css'
import { ChannelList, GameLink } from './GameRow'
import { Items } from './Items'
import type { Source } from './shelves'

const t = strings.upNext

export function CollectingNow(props: { sources: readonly Source[]; now: number }): ReactNode {
  const { sources, now } = props
  const active = sources.flatMap(({ platform, miner, signedIn }) => {
    const campaign = miner.campaigns.find((c) => c.id === miner.active?.campaignId)
    return signedIn && !miner.userPaused && campaign ? [{ platform, miner, campaign }] : []
  })
  if (active.length === 0) return null
  return (
    <section className={styles['nowGrid']} aria-label={t.now}>
      {active.map(({ platform, miner, campaign: c }) => (
        <article
          key={platform}
          className={`${styles['nowCard']} ${platform === 'kick' ? styles['nowKick'] : ''}`}
          aria-label={c.game}
          data-testid="collecting-now"
          data-target={c.id}
        >
          <Cover game={c.game} url={c.boxArtUrl} size={styles['nowCover']} />
          <div className={styles['nowBody']}>
            <div className={styles['nowTop']}>
              <PlatformName platform={platform} />
              <span>{t.collecting}</span>
              <span data-tip={fullDate(c.endsAt)}>{t.ends(minutesUntil(c.endsAt, now))}</span>
            </div>
            <h2>
              <GameLink game={c.game} />
            </h2>
            <Truncated text={c.name} className={ui['muted']} selectable />
            <ChannelList platform={platform} campaign={c} />
            <Items campaign={c} now={now} current={miner.active?.drop?.id} />
          </div>
        </article>
      ))}
    </section>
  )
}
