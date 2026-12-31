// A game's menu (the design's App-GameMenu): its page, its priority group, linking, and looking it
// up. Opened by right-click, the menu key or Shift+F10 (the browser's context menu event) and by
// "…"; drawn once, by App.
import { useLayoutEffect, useRef, useSyncExternalStore, useEffect, type ReactNode } from 'react'
import { useLists, usePutGame } from '../data'
import { linkOf, useLinkAccount } from '../linking'
import { placeOf as placeIn } from '../lists'
import { PLATFORM_INFO, PLATFORMS } from '../platform'
import { navigate } from '../router'
import { useSources } from '../sources'
import { strings } from '../strings'
import { currentMenu, show, subscribe, type Open } from './game-menu'
import { groupOptions } from './group-options'
import { Icon } from './Icon'
import { LookUpButtons } from './LookUp'
import { MenuItem, MenuLabel, MenuRule } from './menu'
import styles from './ui.module.css'

/** Space kept between the menu and the window's edge. */
const EDGE = 8

export function GameMenuHost(): ReactNode {
  const open = useSyncExternalStore(subscribe, currentMenu)
  if (!open) return null
  return <Menu key={open.id} {...open} />
}

function Menu(props: Open): ReactNode {
  const { game, x, y, opener, onOwnPage } = props
  const panel = useRef<HTMLDivElement>(null)
  const sources = useSources()
  const { lists } = useLists()
  const put = usePutGame()
  const link = useLinkAccount()

  const close = (): void => {
    if (panel.current?.contains(document.activeElement)) opener?.focus()
    show(undefined)
  }

  useLayoutEffect(() => {
    const el = panel.current!
    const { width, height } = el.getBoundingClientRect()
    el.style.left = `${Math.max(EDGE, Math.min(x, window.innerWidth - width - EDGE))}px`
    el.style.top = `${Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE))}px`
    el.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
  }, [x, y])

  useEffect(() => {
    const outside = (event: Event): void => {
      if (!panel.current?.contains(event.target as Node)) show(undefined)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' && event.key !== 'Tab') return
      event.preventDefault()
      opener?.focus()
      show(undefined)
    }
    const gone = (): void => show(undefined)
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', onKey)
    window.addEventListener('hashchange', gone)
    window.addEventListener('resize', gone)
    window.addEventListener('wheel', outside, { passive: true })
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', gone)
      window.removeEventListener('resize', gone)
      window.removeEventListener('wheel', outside)
    }
  }, [opener])

  const options = groupOptions(lists)
  const place = options.find((o) => o.id === placeIn(lists, game))?.id
  const unlinked = PLATFORMS.filter(
    (p) =>
      sources.some((s) => s.platform === p && s.present) &&
      linkOf(sources, lists, game, p).state === 'not-linked'
  )
  return (
    <div
      ref={panel}
      className={`${styles['pop']} ${styles['menu']} ${styles['gameMenu']}`}
      role="dialog"
      aria-label={strings.gameMenu.label(game)}
      data-keys="menu"
      onContextMenu={(event) => event.preventDefault()}
    >
      {!onOwnPage && (
        <>
          <MenuItem
            icon="gift"
            onClick={() => {
              show(undefined)
              navigate({ page: 'library', gameId: `name:${game}` })
            }}
          >
            {strings.gameMenu.openPage}
          </MenuItem>
          <MenuRule />
        </>
      )}
      <MenuLabel>{strings.gameMenu.group}</MenuLabel>
      {options.map((o) => (
        <MenuItem
          key={o.id}
          checked={o.id === place}
          onClick={() => {
            close()
            put(game, o.id)
          }}
        >
          {o.name}
        </MenuItem>
      ))}
      <MenuRule />
      {unlinked.map((p) => (
        <MenuItem
          key={p}
          icon="link"
          title={strings.link.menuTip}
          end={<Icon name="external" size={13} />}
          onClick={() => {
            close()
            link(game, p)
          }}
        >
          {strings.link.menu(PLATFORM_INFO[p].name)}
        </MenuItem>
      ))}
      <LookUpButtons game={game} look="menu" onPick={close} />
    </div>
  )
}
