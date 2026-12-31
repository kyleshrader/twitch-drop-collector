// How Up next is sorted, for both platforms or one: the automatic sorts, the custom order and where
// new campaigns go in it, taking back what was moved by hand, and the way to the priority groups.
import type { MinerView, SettingsPatchInput, SettingsView } from '@tdc/ipc-contract'
import { useState, type ReactNode } from 'react'
import { customOrderPatch, queueOf, queuePatch, useSettingsPatch } from '../data'
import { PLATFORM_INFO, type Platform, type PlatformChoice } from '../platform'
import { navigate } from '../router'
import { strings } from '../strings'
import { Button } from '../ui/Button'
import { buttonClass } from '../ui/button-class'
import { Icon } from '../ui/Icon'
import { MenuItem, MenuLabel, MenuRule } from '../ui/menu'
import { PlatformMark } from '../ui/PlatformMark'
import { Popover } from '../ui/Popover'
import ui from '../ui/ui.module.css'
import styles from './Lists.module.css'
import { listStrings as t } from './lists-strings'

const words = strings.drops

const SORTS = ['priority', 'ending', 'spare', 'custom'] as const
type Sort = (typeof SORTS)[number]
const NEW_IN_CUSTOM = [
  ['byTimeRemaining', t.byEnd],
  ['end', t.atEnd]
] as const

export function SortMenu(props: {
  settings: SettingsView
  /** The signed-in platforms, whatever the filter shows. */
  platforms: readonly Platform[]
  miners: ReadonlyMap<Platform, MinerView>
  compact: boolean
}): ReactNode {
  const { settings, platforms, compact } = props
  const { save } = useSettingsPatch()
  const [chosen, setChosen] = useState<PlatformChoice>()
  const first = platforms[0]
  if (!first) return null
  const sortOf = (p: Platform): Sort => queueOf(settings, p).sort
  const same = platforms.every((p) => sortOf(p) === sortOf(first))
  const custom = platforms.filter((p) => sortOf(p) === 'custom')
  // Both when they agree, the custom one when they don't.
  const target = chosen ?? (custom.length === 1 && platforms.length > 1 ? custom[0]! : 'both')
  const picked = target === 'both' || !platforms.includes(target) ? platforms : [target]
  const merge = (patch: (p: Platform) => SettingsPatchInput, of = platforms): void =>
    save(of.reduce<SettingsPatchInput>((all, p) => ({ ...all, ...patch(p) }), {}))

  const choose = (sort: Sort): void =>
    merge((p) => {
      if (sort !== 'custom') return queuePatch(p, { sort, baseSort: sort })
      // Custom starts from the order shown now.
      const order = props.miners.get(p)?.queue?.order ?? queueOf(settings, p).order
      return sortOf(p) === 'custom' ? {} : customOrderPatch(settings, p, order)
    }, picked)
  const reset = (): void => merge((p) => queuePatch(p, { sort: 'priority' }), custom)
  const resetLabel =
    custom.length > 0
      ? t.resetTo(
          custom.length === 1 && platforms.length > 1 ? PLATFORM_INFO[custom[0]!].name : undefined
        )
      : undefined
  const moved = platforms.reduce(
    (n, p) => n + (sortOf(p) === 'custom' ? 0 : queueOf(settings, p).moves.length),
    0
  )
  const twitch = words.sorts[sortOf('twitch')]
  const kick = words.sorts[sortOf('kick')]
  const newIn = queueOf(settings, custom[0] ?? first).newInCustom

  return (
    <>
      {resetLabel && !compact && (
        <Button variant="ghost" onClick={reset}>
          <Icon name="undo" size={13} />
          {resetLabel}
        </Button>
      )}
      <Popover
        label={same ? words.sortBy(words.sorts[sortOf(first)]) : t.sortNames(twitch, kick)}
        align="end"
        width={300}
        buttonClass={buttonClass()}
        button={
          <>
            <Icon name="sort" size={13} />
            {compact ? (
              <span>{words.sort}</span>
            ) : same ? (
              <span>{words.sortBy(words.sorts[sortOf(first)])}</span>
            ) : (
              <span className={styles['sortTwo']}>
                {t.sortPrefix} <PlatformMark platform="twitch" decorative />
                {twitch}
                <PlatformMark platform="kick" decorative style={{ marginLeft: 3 }} />
                {kick}
              </span>
            )}
            <Icon name="down" size={13} />
          </>
        }
      >
        {(close) => (
          <>
            <div className={styles['sortHead']}>
              <span className={styles['grow']}>{t.sortHeading}</span>
              {platforms.length > 1 && (
                <div
                  className={`${ui['seg']} ${styles['sortFor']}`}
                  role="group"
                  aria-label={t.sortFor}
                  data-keys="row"
                >
                  {(['both', ...platforms] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={target === value}
                      aria-label={value === 'both' ? words.both : PLATFORM_INFO[value].name}
                      onClick={() => setChosen(value)}
                    >
                      {value === 'both' ? words.both : <PlatformMark platform={value} decorative />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {SORTS.map((value) => (
              <MenuItem
                key={value}
                checked={picked.every((p) => sortOf(p) === value)}
                end={
                  !same &&
                  platforms
                    .filter((p) => sortOf(p) === value)
                    .map((p) => <PlatformMark key={p} platform={p} />)
                }
                onClick={() => choose(value)}
              >
                {value === 'custom' ? t.custom : words.sorts[value]}
              </MenuItem>
            ))}
            {custom.length > 0 && (
              <>
                <MenuRule />
                <MenuLabel>{t.newInCustom}</MenuLabel>
                <div className={styles['newIn']}>
                  <div className={ui['seg']} role="group" aria-label={t.newInCustom}>
                    {NEW_IN_CUSTOM.map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={newIn === value}
                        onClick={() => merge((p) => queuePatch(p, { newInCustom: value }))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            <MenuRule />
            {resetLabel && (
              <MenuItem
                icon="undo"
                onClick={() => {
                  close()
                  reset()
                }}
              >
                {resetLabel}
              </MenuItem>
            )}
            {moved > 0 && (
              <MenuItem
                icon="undo"
                onClick={() => {
                  close()
                  merge((p) => (sortOf(p) === 'custom' ? {} : queuePatch(p, { moves: [] })))
                }}
              >
                {t.putBackMoved(moved)}
              </MenuItem>
            )}
            <MenuItem
              icon="groups"
              onClick={() => {
                close()
                navigate({ page: 'priority' })
              }}
            >
              {words.editGroups}
            </MenuItem>
          </>
        )}
      </Popover>
    </>
  )
}
