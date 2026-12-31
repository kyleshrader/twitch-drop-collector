// A game's priority group, with a menu of all the groups. The first group has the accent fill,
// the other groups the control fill, Not set and Excluded are muted.
import type { ReactNode } from 'react'
import { useLists } from '../data'
import { EXCLUDED, NOT_SET, placeOf, putGame } from '../lists'
import { strings } from '../strings'
import { groupOptions } from './group-options'
import { Icon } from './Icon'
import { MenuItem } from './menu'
import { Popover } from './Popover'
import styles from './ui.module.css'

export function GroupPill(props: {
  game: string
  height?: number
  maxWidth?: number
  align?: 'start' | 'end'
}): ReactNode {
  const { game, height, maxWidth, align } = props
  const { lists, setLists } = useLists()
  const place = placeOf(lists, game)
  const options = groupOptions(lists)
  const name = options.find((o) => o.id === place)?.name ?? strings.groups.notSet
  const tone =
    place === NOT_SET || place === EXCLUDED
      ? styles['unranked']
      : lists.groups[0]?.id === place
        ? ''
        : styles['later']
  return (
    <Popover
      label={strings.groups.of(game, name)}
      buttonClass={`${styles['pill']} ${tone}`}
      buttonStyle={{ height, maxWidth }}
      {...(align ? { align } : {})}
      button={
        <>
          <span className={styles['cut']}>{name}</span>
          <Icon name="down" size={11} />
        </>
      }
    >
      {(close) =>
        options.map((o) => (
          <MenuItem
            key={o.id}
            checked={o.id === place}
            onClick={() => {
              close()
              if (o.id !== place) setLists(putGame(lists, game, o.id))
            }}
          >
            {o.name}
          </MenuItem>
        ))
      }
    </Popover>
  )
}
