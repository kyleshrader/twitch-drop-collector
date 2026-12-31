// The tray icon: status badge, tooltip and menu, refreshed from the miner view.
import type { Menu as MenuType, NativeImage, nativeImage as NativeImageModule } from 'electron'
import type { Tray as TrayType } from 'electron'
import {
  paintBadge,
  trayContent,
  type TrayAction,
  type TrayContent,
  type TrayState
} from './tray-model'

export interface AppTray {
  /** Re-renders from the current state; nothing happens when the content is the same. */
  refresh(): void
  destroy(): void
}

/** Tray icon size in DIPs; drawn at twice that for high-DPI screens. */
const ICON_SIZE: Partial<Record<NodeJS.Platform, number>> = { win32: 16, darwin: 18 }

export function createAppTray(deps: {
  Tray: typeof TrayType
  Menu: typeof MenuType
  nativeImage: typeof NativeImageModule
  icon: NativeImage
  platform: NodeJS.Platform
  state: () => TrayState
  onAction: (action: TrayAction) => void
}): AppTray {
  const { Tray, Menu, nativeImage, platform } = deps
  const px = (ICON_SIZE[platform] ?? 22) * 2
  const base = deps.icon.resize({ width: px, height: px, quality: 'best' })

  const icons = new Map<string, NativeImage>()
  const iconFor = (badge: TrayContent['badge']): NativeImage => {
    if (!badge) return base
    const key = badge.join(',')
    let image = icons.get(key)
    if (!image) {
      const bitmap = new Uint8Array(base.toBitmap())
      paintBadge(bitmap, px, badge)
      image = nativeImage.createFromBitmap(Buffer.from(bitmap), {
        width: px,
        height: px,
        scaleFactor: 2
      })
      icons.set(key, image)
    }
    return image
  }

  const tray = new Tray(base)
  let lastKey = ''

  const refresh = (): void => {
    const content = trayContent(deps.state())
    const key = JSON.stringify(content)
    if (key === lastKey) return
    lastKey = key
    tray.setImage(iconFor(content.badge))
    tray.setToolTip(content.tooltip)
    // Linux needs the menu set again after any change; doing it every time is simplest.
    tray.setContextMenu(
      Menu.buildFromTemplate(
        content.menu.map((item) =>
          item.kind === 'separator'
            ? { type: 'separator' as const }
            : {
                label: item.label,
                ...(item.checked !== undefined
                  ? { type: 'checkbox' as const, checked: item.checked }
                  : {}),
                click: () => {
                  // A click flips a checkbox by itself; rebuild from the real state next time.
                  lastKey = ''
                  deps.onAction(item.action)
                }
              }
        )
      )
    )
  }

  // Linux desktops don't report it; there the menu's first item is the way in.
  tray.on('double-click', () => deps.onAction({ type: 'open' }))
  refresh()

  return { refresh, destroy: () => tray.destroy() }
}
