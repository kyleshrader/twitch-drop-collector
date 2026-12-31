// How Up next is sorted, for the platforms shown: the automatic sorts, the custom order and its
// settings, and the way to the priority groups.
import type { SettingsPatchInput, SettingsView } from '@tdc/ipc-contract'
import type { ReactNode } from 'react'
import { queueOf, queuePatch, useSettingsPatch } from '../data'
import type { Platform } from '../platform'
import { navigate } from '../router'
import { strings } from '../strings'
import { buttonClass } from '../ui/button-class'
import { Icon } from '../ui/Icon'
import { MenuItem, MenuLabel, MenuRule } from '../ui/menu'
import { Popover } from '../ui/Popover'

const t = strings.drops

const AUTO = ['priority', 'ending', 'spare'] as const
const NEW_IN_CUSTOM = ['byTimeRemaining', 'end'] as const

export function SortMenu(props: {
  settings: SettingsView
  platforms: readonly Platform[]
  compact: boolean
}): ReactNode {
  const { settings, platforms } = props
  const { save } = useSettingsPatch()
  const queues = platforms.map((p) => queueOf(settings, p))
  const first = queues[0]
  if (!first) return null
  // Undefined when the two platforms are sorted differently.
  const sort = queues.every((q) => q.sort === first.sort) ? first.sort : undefined
  const set = (queue: Partial<SettingsView['queue']>): void =>
    save(
      platforms.reduce<SettingsPatchInput>((all, p) => ({ ...all, ...queuePatch(p, queue) }), {})
    )
  const custom = queues.some((q) => q.sort === 'custom')
  return (
    <Popover
      label={t.sortLabel}
      align="end"
      width={220}
      buttonClass={buttonClass()}
      button={
        <>
          <Icon name="sort" size={13} />
          {props.compact ? t.sort : t.sortBy(sort ? t.sorts[sort] : t.sortMixed)}
          <Icon name="down" size={13} />
        </>
      }
    >
      {(close) => (
        <>
          {AUTO.map((value) => (
            <MenuItem
              key={value}
              checked={sort === value}
              onClick={() => {
                set({ sort: value, baseSort: value, focus: '' })
                close()
              }}
            >
              {t.sorts[value]}
            </MenuItem>
          ))}
          {/* Custom starts when something is moved; it can't be picked. */}
          <MenuItem checked={sort === 'custom'} disabled={sort !== 'custom'}>
            {t.sorts.custom}
          </MenuItem>
          {custom && (
            <MenuItem
              icon="back"
              onClick={() => {
                const patch = platforms.reduce<SettingsPatchInput>((all, p) => {
                  const q = queueOf(settings, p)
                  return q.sort === 'custom'
                    ? { ...all, ...queuePatch(p, { sort: q.baseSort }) }
                    : all
                }, {})
                save(patch)
                close()
              }}
            >
              {t.reset(t.sorts[first.baseSort])}
            </MenuItem>
          )}
          <MenuRule />
          <MenuItem
            checked={first.linkedFirst}
            onClick={() => set({ linkedFirst: !first.linkedFirst })}
          >
            {t.linkedFirst}
          </MenuItem>
          <MenuLabel>{t.newInCustom}</MenuLabel>
          {NEW_IN_CUSTOM.map((value) => (
            <MenuItem
              key={value}
              checked={first.newInCustom === value}
              onClick={() => set({ newInCustom: value })}
            >
              {t.newInCustomOptions[value]}
            </MenuItem>
          ))}
          <MenuRule />
          <MenuItem
            icon="groups"
            onClick={() => {
              close()
              navigate({ page: 'priority' })
            }}
          >
            {t.editGroups}
          </MenuItem>
        </>
      )}
    </Popover>
  )
}
