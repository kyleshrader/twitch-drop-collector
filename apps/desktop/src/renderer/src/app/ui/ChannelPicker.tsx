// The design's channel list (App-Channels), the content of the menu behind "Change": "Let the app
// choose", the channels that count, then those that don't, each with why.
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { invoke } from '../../ipc'
import { useMiner } from '../../live'
import { count } from '../format'
import type { Platform } from '../platform'
import { strings } from '../strings'
import { Button } from './Button'
import { channelOptions, type ChannelOption } from './channel-options'
import { MenuItem, MenuLabel, MenuRule } from './menu'
import { messages } from './message-store'
import { Spinner } from './Spinner'
import styles from './ui.module.css'

const t = strings.channel
const VIEWS_MS = 30_000

export function ChannelPicker(props: {
  platform: Platform
  /** Another campaign than the one being collected. */
  campaignId?: string
  close: () => void
  /** "Change channel" unless said. */
  title?: string
}): ReactNode {
  const { platform, close, title = t.heading } = props
  const miner = useMiner(platform)
  const campaignId = props.campaignId ?? miner?.active?.campaignId
  const own = campaignId !== undefined && campaignId === miner?.active?.campaignId
  const campaign = miner?.campaigns.find((c) => c.id === campaignId)
  // Main has the live list for what is being collected; other campaigns are asked for.
  const other = useQuery({
    queryKey: ['campaignChannels', platform, campaignId],
    queryFn: () =>
      invoke(platform === 'kick' ? 'kick:campaignChannels' : 'miner:campaignChannels', {
        campaignId: campaignId!
      }),
    enabled: campaignId !== undefined && !own,
    refetchInterval: VIEWS_MS
  })
  const channels = own ? miner.channels : (other.data ?? [])
  const loading = own ? miner.status === 'loading' : other.isFetching && !other.data
  const watching = own ? miner.watching?.id : undefined
  const picked = own ? miner.selected : undefined
  const { counts, away } = campaign
    ? channelOptions(campaign, channels, watching)
    : { counts: [], away: [] }

  const select = (channel: ChannelOption | undefined): void => {
    const input = {
      ...(channel ? { channelId: channel.id } : {}),
      // Also makes that campaign go first until it's done.
      ...(channel && !own && campaignId ? { campaignId } : {})
    }
    invoke(platform === 'kick' ? 'kick:selectChannel' : 'miner:selectChannel', input).catch(() =>
      messages.failed(t.failed(channel?.name ?? t.letAppChoose), () => select(channel))
    )
  }
  const pick = (channel: ChannelOption | undefined): void => {
    select(channel)
    close()
  }

  return (
    <div className={styles['channels']}>
      <MenuLabel>{title}</MenuLabel>
      {loading ? (
        <div className={styles['looking']}>
          <Spinner />
          {t.looking}
        </div>
      ) : (
        <>
          {counts.length === 0 ? (
            <div className={styles['noChannel']}>
              <p>{t.none}</p>
              <p>{t.checking(platform)}</p>
              <Button
                style={{ height: 25, marginTop: 8 }}
                onClick={() => void invoke(platform === 'kick' ? 'kick:reload' : 'miner:reload')}
              >
                {t.checkNow}
              </Button>
            </div>
          ) : (
            <>
              <MenuItem checked={!picked} onClick={() => pick(undefined)}>
                {t.letAppChoose}
              </MenuItem>
              <MenuRule />
              <div className={styles['channelRows']}>
                {counts.map((c) => (
                  <MenuItem
                    key={c.id}
                    checked={picked ? c.id === picked : c.id === watching}
                    mark={picked ? 'check' : 'play'}
                    strong={c.id === watching}
                    onClick={() => pick(c)}
                    end={
                      <span className={`${styles['num']} ${styles['muted']}`}>
                        {c.viewers === undefined ? '' : count(c.viewers)}
                      </span>
                    }
                  >
                    {c.name}
                  </MenuItem>
                ))}
              </div>
            </>
          )}
          {away.length > 0 && (
            <>
              <MenuRule />
              <MenuLabel>{t.away}</MenuLabel>
              <div className={styles['channelRows']}>
                {away.map((c) => (
                  <MenuItem
                    key={c.id}
                    unavailable
                    title={c.reason}
                    end={<span style={{ fontSize: 12.5 }}>{c.reason}</span>}
                  >
                    <span style={{ paddingLeft: 26 }}>{c.name}</span>
                  </MenuItem>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
