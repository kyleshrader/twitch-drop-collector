// Small shared pieces of the new UI: box art, popovers, the list control.
import { imageSrc } from '@tdc/ipc-contract'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode
} from 'react'
import { huesOf } from './art'
import { MAX_HEIGHT, placePopover, type Placement } from './placement'
import { icons } from './icons'
import { useOpenExternal } from './data'
import { PLATFORM_INFO, PLATFORMS, type Platform, type PlatformChoice } from './platform'
import { strings as t } from './strings'
import ui from './ui.module.css'

const {
  cover,
  coverLetter,
  popWrap,
  pop,
  popStart,
  popEnd,
  popUp,
  popSide,
  popSideLeft,
  popWrapFill,
  segmented,
  platformName,
  select,
  platformTwitch,
  platformKick,
  sectionToggle,
  truncated,
  truncatedText,
  selectable: selectableClass,
  channelLink
} = ui

/** A game's box art (portrait), over a placeholder in the game's colours. */
export function Cover(props: {
  game: string
  url?: string | undefined
  size: string | undefined
}): ReactNode {
  const { game, url, size } = props
  const [failed, setFailed] = useState(false)
  return (
    <div className={`${cover} ${size ?? ''}`} style={huesOf(game)} aria-hidden="true">
      <span className={coverLetter}>{game.slice(0, 1)}</span>
      {url && !failed && (
        <img src={imageSrc(url)} alt="" loading="lazy" onError={() => setFailed(true)} />
      )}
    </div>
  )
}

/** Between a button and a popover beside it. */
const SIDE_GAP = 12

/**
 * A button that opens a panel below it (or above, with `up`), moved and sized to stay inside
 * the window. Closes on Escape, on a click outside, on resize, or when the panel calls `close`.
 */
export function Popover(props: {
  label: string
  buttonClass: string | undefined
  button: ReactNode
  align?: 'start' | 'end'
  up?: boolean
  /** Beside the button instead (a game's cover): on its right, or its left without room. */
  side?: boolean
  width?: number
  tip?: string
  /** A key that opens it from anywhere (aria-keyshortcuts spelling, as "F1"). */
  shortcut?: string
  children: (close: () => void) => ReactNode
}): ReactNode {
  const {
    label,
    buttonClass,
    button,
    align = 'start',
    up = false,
    side = false,
    width,
    tip,
    shortcut,
    children
  } = props
  const [open, setOpen] = useState(false)
  // Opened from the keyboard: the first item gets focus, so arrows work straight away.
  const [byKeyboard, setByKeyboard] = useState(false)
  const [placement, setPlacement] = useState<Placement>({ up, align })
  const [beside, setBeside] = useState({ left: false, shift: 0 })
  const wrap = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()

  // Measured before the panel is painted, so it never shows in the wrong place.
  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return
    const box = panel.current.getBoundingClientRect()
    // A page's popover ends above the players, not under them.
    const page = trigger.current.closest('main')?.getBoundingClientRect()
    const area = { width: window.innerWidth, height: page?.bottom ?? window.innerHeight }
    if (side) {
      const button = trigger.current.getBoundingClientRect()
      setBeside({
        left: button.right + SIDE_GAP + box.width > area.width,
        shift: Math.min(0, Math.max(8 - button.top, area.height - 8 - box.height - button.top))
      })
    }
    setPlacement(
      placePopover({
        button: trigger.current.getBoundingClientRect(),
        panel: { width: box.width, height: Math.min(panel.current.scrollHeight, MAX_HEIGHT) },
        window: area,
        prefer: { up, align }
      })
    )
    if (byKeyboard) {
      panel.current
        .querySelector<HTMLElement>('button:not(:disabled), a[href], input, select')
        ?.focus()
    }
  }, [open, up, align, side, byKeyboard])

  /** Closes it; focus goes back to the button when it was inside the panel. */
  const close = (): void => {
    // By id, not ref: the panel's children call this, and render code mustn't read refs.
    if (document.getElementById(id)?.contains(document.activeElement)) {
      document.getElementById(`${id}-button`)?.focus()
    }
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent): void => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    const onResize = (): void => setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  return (
    <div className={`${popWrap} ${side ? popWrapFill : ''}`} ref={wrap}>
      <button
        ref={trigger}
        id={`${id}-button`}
        type="button"
        className={buttonClass}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-tip={open ? undefined : tip}
        aria-keyshortcuts={shortcut}
        onClick={(event) => {
          setPlacement({ up, align })
          // detail is 0 for Enter, Space and clicks from code (a shortcut).
          setByKeyboard(event.detail === 0)
          setOpen((was) => !was)
        }}
      >
        {button}
      </button>
      {open && (
        <div
          id={id}
          role="dialog"
          aria-label={label}
          ref={panel}
          data-keys="menu"
          className={`${pop} ${
            side
              ? `${popSide} ${beside.left ? popSideLeft : ''}`
              : `${placement.align === 'end' ? popEnd : popStart} ${placement.up ? popUp : ''}`
          }`}
          style={{
            ...(width ? { minWidth: width } : {}),
            ...(side ? { top: beside.shift } : {}),
            ...(!side && placement.maxHeight !== undefined
              ? { maxHeight: placement.maxHeight }
              : {})
          }}
        >
          {children(close)}
        </div>
      )}
    </div>
  )
}

/** Twitch or Kick, always with its own mark beside the name. */
export function PlatformName(props: { platform: Platform }): ReactNode {
  const { platform } = props
  return (
    <span className={`${platformName} ${platform === 'kick' ? platformKick : platformTwitch}`}>
      <i aria-hidden="true" />
      {PLATFORM_INFO[platform].name}
    </span>
  )
}

/** Just the marks of some platforms, for a compact row. */
export function PlatformMarks(props: { platforms: readonly Platform[] }): ReactNode {
  return props.platforms.map((p) => (
    <span
      key={p}
      role="img"
      aria-label={PLATFORM_INFO[p].name}
      className={`${platformName} ${p === 'kick' ? platformKick : platformTwitch}`}
    >
      <i />
    </span>
  ))
}

/** A dropdown of plain choices, with the app's own arrow. */
export function Select(props: ComponentProps<'select'>): ReactNode {
  const Arrow = icons.down
  return (
    <span className={select}>
      <select {...props} />
      <Arrow aria-hidden="true" />
    </span>
  )
}

/** A few choices side by side, one of them on. */
export function Segmented<T extends string>(props: {
  label: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}): ReactNode {
  return (
    <div className={segmented} role="group" aria-label={props.label} data-keys="row">
      {props.options.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

const PLATFORM_OPTIONS: readonly { value: PlatformChoice; label: string }[] = [
  { value: 'both', label: t.platforms.both },
  ...PLATFORMS.map((value) => ({ value, label: PLATFORM_INFO[value].name }))
]

/** Both, Twitch or Kick: what a page shows, or where a game is collected. */
export function PlatformPicker(props: {
  label?: string
  value: PlatformChoice
  onChange: (value: PlatformChoice) => void
}): ReactNode {
  return (
    <Segmented
      label={props.label ?? t.platforms.label}
      options={PLATFORM_OPTIONS}
      value={props.value}
      onChange={props.onChange}
    />
  )
}

/** A section's heading that collapses it; the section keeps its count and header. */
export function SectionTitle(props: {
  label: string
  collapsed: boolean
  controls: string
  onToggle: () => void
}): ReactNode {
  const { label, collapsed, controls, onToggle } = props
  const Chevron = icons.down
  return (
    <h2>
      <button
        type="button"
        className={sectionToggle}
        aria-expanded={!collapsed}
        aria-controls={controls}
        onClick={onToggle}
      >
        <Chevron />
        {label}
      </button>
    </h2>
  )
}

/**
 * Text that ends in "…" when it doesn't fit; hovering it then shows the whole text in a
 * tooltip. Screen readers get the whole text either way.
 */
export function Truncated(props: {
  text: string
  className?: string | undefined
  /** Worth copying (a campaign or drop name): it can be selected. */
  selectable?: boolean
}): ReactNode {
  const { text, className, selectable = false } = props
  const [tip, setTip] = useState<string>()
  return (
    <span
      className={`${truncated} ${className ?? ''} ${selectable ? selectableClass : ''}`}
      data-tip={tip}
      onMouseEnter={(event) => {
        const inner = event.currentTarget.firstElementChild
        const cut = inner instanceof HTMLElement && inner.scrollWidth > inner.clientWidth
        setTip(cut ? text : undefined)
      }}
    >
      <span className={truncatedText}>{text}</span>
    </span>
  )
}

/** A channel's name that opens the channel on its platform, in the browser, to watch it there. */
export function ChannelLink(props: {
  platform: Platform
  login: string
  name?: string | undefined
}): ReactNode {
  const { login, name } = props
  const openExternal = useOpenExternal()
  const platform = PLATFORM_INFO[props.platform]
  const url = platform.channelUrl(login)
  return (
    <a
      className={channelLink}
      href={url}
      data-tip={t.watchOn(platform.name)}
      onClick={(event) => {
        // The window never navigates; main opens it in the browser.
        event.preventDefault()
        openExternal(url)
      }}
    >
      {name ?? login}
    </a>
  )
}
