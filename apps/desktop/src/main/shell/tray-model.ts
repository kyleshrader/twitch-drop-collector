// What the tray shows: tooltip, menu and badge colour, in the design's order and words
// (SPEC "Tray menu"). Pure, so they are unit-tested; tray.ts turns it into Electron objects.
import type { MinerView } from '@tdc/ipc-contract'
import { APP_NAME } from '../identity'
import {
  PLATFORM_NAMES,
  platformStatus,
  type PlatformInput,
  type PlatformKey,
  type PlatformStatus
} from './platform-state'

export type TrayAction =
  | { type: 'open' }
  | { type: 'mini' }
  | { type: 'drops' }
  | { type: 'pause'; platform: PlatformKey; paused: boolean }
  | { type: 'signIn'; platform: PlatformKey }
  | { type: 'install' }
  | { type: 'settings' }
  | { type: 'quit' }

export type TrayMenuItem =
  | { kind: 'separator' }
  | {
      kind: 'item'
      label: string
      action: TrayAction
      /** Set for the items with a check mark. */
      checked?: boolean
      enabled?: boolean
    }

export interface TrayState {
  twitch: PlatformInput
  kick: PlatformInput
  miniOpen: boolean
  /** The downloaded version that can be installed now. */
  readyVersion?: string | undefined
}

export interface TrayContent {
  tooltip: string
  menu: TrayMenuItem[]
  /** RGB of the status badge on the icon; undefined shows the plain icon. */
  badge: readonly [number, number, number] | undefined
}

/** Windows cuts tray tooltips at 127 characters, so each game name is cut too. */
const TOOLTIP_MAX = 127
const GAME_MAX = 30

const BADGES: Record<MinerView['status'], TrayContent['badge']> = {
  stopped: undefined,
  loading: [56, 139, 253],
  idle: [139, 148, 158],
  watching: [46, 160, 67],
  error: [248, 81, 73],
  paused: [210, 153, 34]
}

const clip = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`

/** "22 m", "3 h", "10 h 4 m". */
export function timeLeft(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes))
  const hours = Math.floor(whole / 60)
  const rest = whole % 60
  if (!hours) return `${rest} m`
  return rest ? `${hours} h ${rest} m` : `${hours} h`
}

function words(status: Exclude<PlatformStatus, { kind: 'out' }>): string {
  switch (status.kind) {
    case 'collecting': {
      const game = clip(status.game, GAME_MAX)
      return status.minutesLeft === undefined ? game : `${game}, ${timeLeft(status.minutesLeft)}`
    }
    // Not in the design, which has no tray words for starting up.
    case 'checking':
      return 'checking your session'
    case 'loading':
      return 'loading your campaigns'
    case 'paused':
      return 'paused'
    case 'offline':
      return 'offline'
    case 'expired':
      return 'session expired'
    case 'problem':
      return 'trying again'
    case 'nolive':
      return 'nothing to watch'
    case 'empty':
      return 'nothing to collect'
  }
}

/** The line about one platform, as in the menu and the tooltip; none while signed out. */
export function platformLine(platform: PlatformKey, status: PlatformStatus): string | undefined {
  return status.kind === 'out' ? undefined : `${PLATFORM_NAMES[platform]}: ${words(status)}`
}

function platformItems(platform: PlatformKey, status: PlatformStatus): TrayMenuItem[] {
  const name = PLATFORM_NAMES[platform]
  const signIn: TrayMenuItem = {
    kind: 'item',
    label: `Sign in to ${name}`,
    action: { type: 'signIn', platform }
  }
  const line = platformLine(platform, status)
  if (line === undefined) return [signIn]
  const state: TrayMenuItem = { kind: 'item', label: line, action: { type: 'drops' } }
  if (status.kind === 'expired') return [state, signIn]
  if (status.kind === 'empty' || status.kind === 'checking') return [state]
  const paused = status.kind === 'paused'
  return [
    state,
    {
      kind: 'item',
      label: `${paused ? 'Resume' : 'Pause'} ${name}`,
      action: { type: 'pause', platform, paused: !paused }
    }
  ]
}

/** The badge follows whichever platform most needs a look, then whichever is collecting. */
function badgeFor(statuses: readonly PlatformStatus[]): TrayContent['badge'] {
  const has = (...kinds: PlatformStatus['kind'][]): boolean =>
    statuses.some((s) => kinds.includes(s.kind))
  if (has('expired', 'problem')) return BADGES.error
  if (has('collecting')) return BADGES.watching
  if (has('paused', 'offline')) return BADGES.paused
  if (has('checking', 'loading')) return BADGES.loading
  if (has('nolive', 'empty')) return BADGES.idle
  return undefined
}

export function trayContent(state: TrayState): TrayContent {
  const twitch = platformStatus(state.twitch)
  const kick = platformStatus(state.kick)
  const lines = [platformLine('twitch', twitch), platformLine('kick', kick)].filter(
    (line) => line !== undefined
  )
  return {
    tooltip: clip([APP_NAME, ...lines].join('\n'), TOOLTIP_MAX),
    badge: badgeFor([twitch, kick]),
    menu: [
      { kind: 'item', label: `Open ${APP_NAME}`, action: { type: 'open' } },
      { kind: 'item', label: 'Mini player', action: { type: 'mini' }, checked: state.miniOpen },
      { kind: 'separator' },
      ...platformItems('twitch', twitch),
      { kind: 'separator' },
      ...platformItems('kick', kick),
      { kind: 'separator' },
      ...(state.readyVersion
        ? [
            {
              kind: 'item',
              label: `Restart to install ${state.readyVersion}`,
              action: { type: 'install' }
            } as const
          ]
        : []),
      { kind: 'item', label: 'Settings', action: { type: 'settings' } },
      { kind: 'item', label: 'Quit', action: { type: 'quit' } }
    ]
  }
}

/**
 * Paints a round badge with a light ring in the bottom-right quarter of a square BGRA bitmap
 * (Chromium's native pixel order), in place.
 */
export function paintBadge(
  bitmap: Uint8Array,
  size: number,
  [r, g, b]: readonly [number, number, number]
): void {
  const radius = size * 0.24
  const ring = Math.max(1, size / 16)
  const center = size - radius - 0.5
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x + 0.5 - center, y + 0.5 - center)
      if (distance > radius) continue
      const i = (y * size + x) * 4
      const fill = distance > radius - ring ? [255, 255, 255] : [r, g, b]
      bitmap[i] = fill[2]!
      bitmap[i + 1] = fill[1]!
      bitmap[i + 2] = fill[0]!
      bitmap[i + 3] = 255
    }
  }
}
