// Looking a game up: its Steam page (only when the name matches one game exactly), a search on
// Steam otherwise, and trailers on YouTube. Everything opens in the browser.
import type { ReactNode } from 'react'
import { useOpenExternal } from '../data'
import { buttonClass } from './button-class'
import { Icon, type IconName } from './Icon'
import { lookLinks } from './look-up'
import { MenuItem } from './menu'
import { useSteamMatch } from './steam-match'
import styles from './ui.module.css'

export function LookUpButtons(props: {
  game: string
  /** Buttons over artwork (the game page's banner), rows of a menu, or quiet links. */
  look: 'buttons' | 'menu' | 'links'
  /** Called after one is opened: a menu closes. */
  onPick?: () => void
}): ReactNode {
  const { game, look, onPick } = props
  const match = useSteamMatch(game)
  const open = useOpenExternal()
  const items = lookLinks(game, match).map((link) => ({
    ...link,
    icon: (link.kind === 'trailers' ? 'circlePlay' : 'steam') as IconName,
    go: () => {
      open(link.url)
      onPick?.()
    }
  }))
  if (look === 'menu') {
    return items.map((item) => (
      <MenuItem
        key={item.kind}
        icon={item.icon}
        title={item.tip}
        onClick={item.go}
        end={<Icon name="external" size={13} />}
      >
        {item.label}
      </MenuItem>
    ))
  }
  return items.map((item) => (
    <button
      key={item.kind}
      type="button"
      className={look === 'links' ? styles['lookLink'] : buttonClass('onArtwork')}
      title={item.tip}
      onClick={(event) => {
        event.stopPropagation()
        item.go()
      }}
    >
      {look === 'buttons' && <Icon name={item.icon} size={13} />}
      {item.label}
      <Icon
        name="external"
        size={look === 'links' ? 11 : 13}
        style={look === 'links' ? {} : { opacity: 0.8 }}
      />
    </button>
  ))
}
