// How Up next is sorted, and the two preferences that shape the sorts: for one platform's queue,
// or for both at once.
import type { SettingsPatchInput, SettingsView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { queueOf, queuePatch, useSettingsPatch } from '../data'
import { icons } from '../icons'
import { Popover, Segmented } from '../parts'
import type { Platform } from '../platform'
import { strings } from '../strings'
import ui from '../ui.module.css'
import styles from './Drops.module.css'

const t = strings.upNext
const Icon = icons
const { sortOption, sortText, sortDesc, sortStatic, sortSetting } = styles
const { btn, menuItem, check, popHeading, separator } = ui

const AUTO_SORTS = ['priority', 'ending', 'spare'] as const
const NEW_IN_CUSTOM = ['byTimeRemaining', 'end'] as const

function SortChoice(props: {
  checked: boolean
  name: string
  note: string
  onPick?: () => void
}): ReactNode {
  const body = (
    <>
      <span className={check}>{props.checked && <Icon.check />}</span>
      <span className={sortText}>
        <span>{props.name}</span>
        <span className={sortDesc}>{props.note}</span>
      </span>
    </>
  )
  // Custom can't be picked: it starts when the user moves something.
  return props.onPick ? (
    <button
      type="button"
      role="radio"
      aria-checked={props.checked}
      className={`${menuItem} ${sortOption}`}
      onClick={props.onPick}
    >
      {body}
    </button>
  ) : (
    <div
      role="radio"
      aria-checked={props.checked}
      aria-disabled
      className={`${menuItem} ${sortOption} ${sortStatic}`}
    >
      {body}
    </div>
  )
}

export function SortMenu(props: {
  settings: SettingsView
  platforms: readonly Platform[]
}): ReactNode {
  const { settings, platforms } = props
  const { save } = useSettingsPatch()
  const queues = platforms.map((p) => queueOf(settings, p))
  const first = queues[0]
  if (!first) return null
  const { baseSort, linkedFirst, newInCustom } = first
  // Undefined when the two platforms are sorted differently.
  const sort = queues.every((q) => q.sort === first.sort) ? first.sort : undefined
  const set = (queue: Partial<SettingsView['queue']>): void =>
    save(
      platforms.reduce<SettingsPatchInput>((all, p) => ({ ...all, ...queuePatch(p, queue) }), {})
    )
  return (
    <Popover
      label={t.sortLabel}
      buttonClass={btn}
      button={
        <>
          <Icon.sort />
          {t.sortButton(sort ? t.sorts[sort] : t.sortMixed)}
          <Icon.down />
        </>
      }
      align="end"
      width={340}
    >
      {(close) => (
        <>
          <div className={popHeading}>{t.sortLabel}</div>
          <div role="radiogroup" aria-label={t.sortLabel}>
            {AUTO_SORTS.map((value) => (
              <SortChoice
                key={value}
                checked={sort === value}
                name={t.sorts[value]}
                note={t.sortNotes[value]}
                onPick={() => {
                  set({ sort: value, baseSort: value, focus: '' })
                  close()
                }}
              />
            ))}
            <SortChoice
              checked={sort === 'custom'}
              name={t.sorts.custom}
              note={
                sort === 'custom'
                  ? t.customFrom(t.sorts[baseSort])
                  : platforms.length > 1
                    ? t.customHowBoth
                    : t.customHow
              }
            />
          </div>
          {sort === 'custom' && (
            <button
              type="button"
              className={menuItem}
              onClick={() => {
                set({ sort: baseSort })
                close()
              }}
            >
              <span className={check}>
                <Icon.undo />
              </span>
              {t.reset(t.sorts[baseSort])}
            </button>
          )}
          <hr className={separator} />
          <div className={popHeading}>{t.sortOptions}</div>
          <button
            type="button"
            role="checkbox"
            aria-checked={linkedFirst}
            className={`${menuItem} ${sortOption}`}
            onClick={() => set({ linkedFirst: !linkedFirst })}
          >
            <span className={check}>{linkedFirst && <Icon.check />}</span>
            <span className={sortText}>
              <span>{t.linkedFirst}</span>
              <span className={sortDesc}>{t.linkedFirstNote}</span>
            </span>
          </button>
          <div className={sortSetting}>
            <span>{t.newInCustom}</span>
            <Segmented
              label={t.newInCustom}
              options={NEW_IN_CUSTOM.map((value) => ({
                value,
                label: t.newInCustomOptions[value]
              }))}
              value={newInCustom}
              onChange={(value) => set({ newInCustom: value })}
            />
          </div>
        </>
      )}
    </Popover>
  )
}
