// "Change": the channels for what a platform is collecting, and "Let the app choose" once the
// user picked one.
import { useMutation } from '@tanstack/react-query'
import type { CampaignView, MinerView } from '@tdc/ipc-contract'
import type { CSSProperties, ReactNode } from 'react'
import { count } from '../format'
import { CALLS, PLATFORM_INFO, type Platform } from '../platform'
import { strings } from '../strings'
import { buttonClass } from './button-class'
import { channelOptions } from './channel-options'
import { Icon } from './Icon'
import { MenuItem, MenuLabel, MenuRule } from './menu'
import { Popover } from './Popover'
import styles from './ui.module.css'

const t = strings.channel

export function ChannelPicker(props: {
  platform: Platform
  miner: MinerView
  campaign: CampaignView
  /** Over artwork (Current) or on a surface (the bottom bar). */
  variant: 'plain' | 'onArtwork'
  up?: boolean
  height?: number
  /** Only the icon below 1100 wide. */
  compactIcon?: boolean
  buttonStyle?: CSSProperties
}): ReactNode {
  const { platform, miner, campaign, variant, up = false, height = 23 } = props
  const select = useMutation({ mutationFn: CALLS[platform].selectChannel })
  const options = channelOptions(campaign, miner.channels, miner.watching?.id)
  const label = t.changeFor(PLATFORM_INFO[platform].name)
  return (
    <Popover
      label={label}
      tooltip
      buttonClass={buttonClass(variant, styles['change'])}
      buttonStyle={{ height, ...props.buttonStyle }}
      up={up}
      gap={up ? 9 : 6}
      panelClass={styles['channelMenu']}
      button={
        <>
          <Icon name="swap" size={up ? 12 : 13} />
          <span className={props.compactIcon ? styles['compactHide'] : undefined}>{t.change}</span>
        </>
      }
    >
      {(close) => {
        const pick = (id: string | undefined): void => {
          select.mutate(id)
          close()
        }
        return (
          <>
            <MenuLabel>{t.heading}</MenuLabel>
            {options.map((c) => (
              <MenuItem
                key={c.id}
                checked={miner.watching?.id === c.id}
                disabled={!c.counts}
                onClick={() => pick(c.id)}
                end={
                  <span className={`${styles['num']} ${styles['muted']}`}>
                    {c.viewers === undefined ? '' : count(c.viewers)}
                  </span>
                }
              >
                {c.name}
              </MenuItem>
            ))}
            {miner.selected && (
              <>
                <MenuRule />
                <MenuItem icon="swap" onClick={() => pick(undefined)}>
                  {t.letAppChoose}
                </MenuItem>
              </>
            )}
          </>
        )
      }}
    </Popover>
  )
}
