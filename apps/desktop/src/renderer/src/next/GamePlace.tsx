// A game's priority group: the menu that moves it, and the button showing the group it's in.
import type { ReactNode } from 'react'
import { useLists } from './data'
import { icons } from './icons'
import { EXCLUDED, NOT_SET, placeOf, putGame, stepGame } from './lists'
import { placeName } from './place-name'
import { Popover } from './parts'
import { strings } from './strings'
import ui from './ui.module.css'

const t = strings.list
const Icon = icons
const { btn, placeButton, placeLabel, menuItem, check, popHeading } = ui

/** What the menu lists: one place earlier or later, then every group, Not set and Excluded. */
export function PlaceMenu(props: { game: string; close: () => void }): ReactNode {
  const { game, close } = props
  const { lists, setLists } = useLists()
  const place = placeOf(lists, game)
  const step = (direction: -1 | 1, label: string, icon: ReactNode): ReactNode => {
    const next = stepGame(lists, game, direction)
    return (
      <button
        type="button"
        className={menuItem}
        disabled={!next}
        onClick={() => {
          setLists(next)
          close()
        }}
      >
        <span className={check}>{icon}</span>
        {label}
      </button>
    )
  }
  return (
    <>
      {place !== NOT_SET && place !== EXCLUDED && (
        <>
          {step(-1, t.earlier, <Icon.up />)}
          {step(1, t.later, <Icon.dn />)}
        </>
      )}
      <div className={popHeading}>{t.group}</div>
      <div role="radiogroup" aria-label={t.groupOf(game)}>
        {[...lists.groups.map((g) => g.id), NOT_SET, EXCLUDED].map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={place === id}
            className={menuItem}
            onClick={() => {
              if (place !== id) setLists(putGame(lists, game, id))
              close()
            }}
          >
            <span className={check}>{place === id && <Icon.check />}</span>
            {placeName(lists, id)}
          </button>
        ))}
      </div>
    </>
  )
}

export function PlaceButton(props: { game: string }): ReactNode {
  const { lists } = useLists()
  return (
    <Popover
      label={t.groupOf(props.game)}
      buttonClass={`${btn} ${placeButton}`}
      button={
        <>
          <span className={placeLabel}>{placeName(lists, placeOf(lists, props.game))}</span>
          <Icon.down />
        </>
      }
      width={220}
    >
      {(close) => <PlaceMenu game={props.game} close={close} />}
    </Popover>
  )
}
