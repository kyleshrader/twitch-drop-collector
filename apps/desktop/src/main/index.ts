import {
  app,
  BaseWindow,
  BrowserWindow,
  crashReporter,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  net,
  powerMonitor,
  safeStorage,
  screen,
  session,
  Notification,
  shell,
  Tray,
  WebContentsView
} from 'electron'
import electronLog from 'electron-log/main'
import { autoUpdater } from 'electron-updater'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import {
  CLIENT_PROFILES,
  createHttpClient,
  createIdentityClient,
  createKickClient,
  pickUserAgent,
  systemScheduler
} from '@tdc/api'
import { createSettingsService, withTwitchNames } from '@tdc/config'
import { createAuthService, createConnectivity } from '@tdc/core'
import type { EventChannel, EventPayload, ItemView, MinerView, ShowInput } from '@tdc/ipc-contract'
import { systemClock } from '@tdc/kernel'
import { NewerDatabaseError, openStorage } from '@tdc/storage'
import icon from '../../resources/icon.png?asset'
import {
  itemViewUrl,
  resolveEndpoints,
  resolveKickEndpoints,
  resolveSteamService,
  resolveSteamStore
} from './adapters/endpoints'
import { createApiHealth } from './api-issues/api-health'
import { API_LOG_FILE, createApiIssueLog } from './api-issues/api-issues'
import { createKickCalls, monitorKickHttp } from './api-issues/kick-checks'
import { createRedactor } from './api-issues/redact'
import { createLogAppender } from './api-issues/report'
import { createJsonFileStore } from './adapters/json-file-store'
import { createLoginItem } from './adapters/login-item'
import { KICK_LOGIN_PARTITION, kickLoginSite } from './adapters/kick-login'
import {
  browserUserAgent,
  createLoginWindow,
  LOGIN_PARTITION,
  twitchLoginSite
} from './adapters/login-window'
import { applyProxy, createNetFetch, requestTimeoutMs } from './adapters/network'
import { createSafeStorageSessionStore } from './adapters/session-store'
import { runGqlProbe } from './dev/gql-probe'
import { createEventPublisher, throttle } from './ipc/events'
import { createKickRuntime } from './kick/runtime'
import { createMiningRuntime } from './miner/runtime'
import { createInvokeHandlers } from './ipc/handlers'
import { registerInvokeRoute } from './ipc/register'
import { createInvokeRouter } from './ipc/router'
import { createCrashReports, watchProcesses } from './diagnostics'
import { createAppLogger } from './logger'
import {
  APP_ORIGIN,
  invisibleWindowOptions,
  isRefreshKey,
  isSafeExternalUrl,
  isSameOrigin,
  mainWindowOptions
} from './policy'
import { APP_ID, APP_NAME, APP_SLUG, FORMER_ID, FORMER_NAME, FORMER_SLUG } from './identity'
import { migrateDataFolder } from './migration/data-folder'
import { createImageCache } from './images/image-cache'
import { itemDrops, type ItemDrop } from './item-views/drops'
import { createItemViews } from './item-views/item-views'
import { createSteamConnect, MAX_ANSWER_BYTES } from './steam/connect'
import { createGamePlatforms } from './steam/game-platforms'
import { createSteamLibrary } from './steam/steam-library'
import { createSteamLookup, LOOKUP_MAX_BYTES } from './steam/lookup'
import { createNetworkTest } from './shell/network-test'
import { createNotifications, type Note } from './shell/notifications'
import { collectingGames, type PlatformKey } from './shell/platform-state'
import { createQuitGuard } from './shell/quit-guard'
import {
  allowNavigation,
  hardenWebContents,
  registerAppSchemes,
  serveImages,
  serveItemViews,
  serveRenderer
} from './security'
import { createMiniPlayer, type MiniPlayer } from './shell/mini-player'
import { createAppTray, type AppTray } from './shell/tray'
import { createElectronUpdateEngine } from './adapters/update-engine'
import { createUpdater } from './updates/updater'

const devServerUrl = is.dev ? process.env['ELECTRON_RENDERER_URL'] : undefined
// End-to-end tests run windows transparent, unfocusable and off the taskbar, so they never pop
// up on the developer's screen. Honoured in packaged builds too, for the packaged smoke test; it
// changes nothing but how windows are shown.
const invisibleForTests = process.env['TDC_E2E_INVISIBLE'] === '1'
// Set when building a test app that installs beside the real one (electron-builder.test-build.yml).
const testAppId = import.meta.env.MAIN_VITE_TEST_APP_ID
const rendererOrigin = devServerUrl ?? APP_ORIGIN
const logsFolder = (): string => join(app.getPath('userData'), 'logs')
const logger = createAppLogger({
  log: electronLog,
  file: () => join(logsFolder(), 'main.log'),
  level: is.dev ? 'debug' : 'info',
  console: is.dev
})
watchProcesses({
  app,
  process,
  isAppPage: (contents) => isSameOrigin(contents.getURL(), rendererOrigin),
  logger: logger.child('process')
})

let mainWindow: BrowserWindow | null = null
let miniPlayer: MiniPlayer | undefined
/** True once the app is really quitting, so closing the window must not just hide it. */
let quitting = false
/** Set once settings and the tray exist: whether closing the window hides it instead. */
let hideOnClose = (): boolean => false
/** Set with the quit question: true when closing the window would quit and the user is asked. */
let askOnClose = (): boolean => false
/** Set once the miner exists: Ctrl+R and F5 refresh its campaigns. */
let onRefreshKey = (): void => {}

function createWindow(options: { startMinimized?: boolean } = {}): BrowserWindow {
  const window = new BrowserWindow({
    ...mainWindowOptions(join(__dirname, '../preload/index.js')),
    // Linux and Windows take the window icon from here (Windows uses it in dev builds, where the
    // executable is Electron's); macOS uses the app bundle's.
    ...(process.platform !== 'darwin' ? { icon } : {}),
    ...(invisibleForTests ? invisibleWindowOptions(process.platform) : {})
  })

  window.on('ready-to-show', () => {
    // The packaged-build smoke test waits for this line.
    logger.info('Main window ready', { version: app.getVersion() })
    // Starting minimised means staying in the tray; without a tray, minimised to the taskbar.
    if (!options.startMinimized) {
      window.show()
    } else if (!hideOnClose()) {
      window.showInactive()
      window.minimize()
    }
  })
  window.on('close', (event) => {
    // With the mini player open the app keeps running whatever the setting says (SPEC "Mini
    // player"), and keeps this window so it can still ask before quitting.
    if (quitting) return
    if (!hideOnClose() && !miniPlayer?.view().open) {
      // Closing quits here, so the question comes while the window is still there.
      if (process.platform !== 'darwin' && askOnClose()) event.preventDefault()
      return
    }
    event.preventDefault()
    window.hide()
  })
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })
  wireAppWindow(window)

  void window.loadURL(devServerUrl ?? `${APP_ORIGIN}/index.html`)
  return window
}

/** What every window showing the app does: refresh keys and crash recovery. */
function wireAppWindow(window: BrowserWindow): void {
  window.webContents.on('before-input-event', (event, input) => {
    if (!isRefreshKey(input)) return
    event.preventDefault()
    onRefreshKey()
  })
  if (is.dev) {
    // Renderer warnings (CSP violations among them) in the dev terminal; errors are always logged.
    window.webContents.on('console-message', ({ level, message, sourceId, lineNumber }) => {
      if (level === 'warning')
        console.log(`[renderer:warning] ${message} (${sourceId}:${lineNumber})`)
    })
  }
  // A crashed page leaves a blank window: load it again, but not in a crash loop.
  let lastRecovery = 0
  window.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit' || Date.now() - lastRecovery < 60_000) return
    lastRecovery = Date.now()
    if (!window.isDestroyed()) window.webContents.reload()
  })
}

function focusMainWindow(): void {
  if (!mainWindow) {
    mainWindow = createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

/** How long after its page has loaded a new window is surely listening. */
const LISTENING_AFTER_MS = 500

/**
 * Sends an event to the main window only, once it can hear it. False when there's no window that
 * could ever show it.
 */
function sendToMain<E extends EventChannel>(event: E, payload: EventPayload<E>): boolean {
  const window = mainWindow
  if (!window || window.isDestroyed() || window.webContents.isCrashed()) return false
  const publisher = createEventPublisher({
    targets: () => (window.isDestroyed() ? [] : [window.webContents]),
    logger: logger.child('events')
  })
  const send = (): void => publisher.publish(event, payload)
  if (window.webContents.isLoading()) {
    window.webContents.once('did-finish-load', () => setTimeout(send, LISTENING_AFTER_MS))
  } else send()
  return true
}

/**
 * Brings the data over from before the app was renamed. False when the app can't start yet: opening
 * without the user's data would look like it was lost.
 */
let dataMoved = false
function bringOldData(): boolean {
  if (testAppId || (!app.isPackaged && !userDataOverride)) return true
  const to = app.getPath('userData')
  try {
    const result = migrateDataFolder({
      from: join(dirname(to), FORMER_NAME),
      to,
      platform: process.platform
    })
    dataMoved = result.outcome === 'copied'
    if (dataMoved) logger.info('Data moved from the old folder', result)
    if (result.outcome !== 'oldAppRunning') return true
    dialog.showErrorBox(
      `Close ${FORMER_NAME} first`,
      `${FORMER_NAME} is now ${APP_NAME}. Quit the old app from its tray icon, then open ` +
        `${APP_NAME} again to bring your data over.`
    )
  } catch (error) {
    logger.error('Could not move the data from the old folder', { error })
    dialog.showErrorBox(
      'Your data couldn’t be moved',
      `${APP_NAME} couldn’t copy your data from ${FORMER_NAME}. Nothing was changed. Check that ` +
        `there’s free disk space, then open the app again.\n\n${String(error)}`
    )
  }
  app.exit(1)
  return false
}

registerAppSchemes()

// No passkeys (WebAuthn) in any page. Twitch's sign-in page offers them, which on Windows pops up
// a Windows Security dialog; without WebAuthn the page falls back to username and password.
app.commandLine.appendSwitch('disable-blink-features', 'WebAuth')

// Lets end-to-end tests run against an isolated profile. Ignored in packaged builds.
const userDataOverride = process.env['TDC_USER_DATA_DIR']
if (userDataOverride && !app.isPackaged) {
  app.setPath('userData', userDataOverride)
  app.setPath('crashDumps', join(userDataOverride, 'Crashpad'))
}
// Named outright: Electron would use the product name, and another app keeps its data in a folder
// with that name (and empties it when it's removed). A folder given on the command line is used.
else if (!testAppId && !app.commandLine.hasSwitch('user-data-dir')) {
  // Development has its own, so it never touches (or stands in for) the installed app's data.
  const folder = join(app.getPath('appData'), app.isPackaged ? APP_SLUG : `${APP_SLUG}-dev`)
  app.setPath('userData', folder)
  app.setPath('sessionData', folder)
  app.setPath('crashDumps', join(folder, 'Crashpad'))
}
// Playwright's Electron loader adds --password-store=basic (meant for browsers it drives), which
// on Linux makes safeStorage use a hard-coded key, so the app keeps the session in memory only.
// End-to-end tests set TDC_E2E_REAL_KEYRING=1 to restore the normal keyring detection, so they
// cover the real keyring. Ignored in packaged builds.
if (process.env['TDC_E2E_REAL_KEYRING'] === '1' && !app.isPackaged) {
  app.commandLine.removeSwitch('password-store')
}

if (!app.requestSingleInstanceLock()) {
  // Another instance owns the lock; it receives 'second-instance' and focuses its window.
  app.quit()
} else if (bringOldData()) {
  app.on('second-instance', focusMainWindow)

  void (async (): Promise<void> => {
    await app.whenReady()
    electronApp.setAppUserModelId(testAppId ?? APP_ID)

    // F12 toggles DevTools in development; reload shortcuts are ignored in production.
    app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

    serveRenderer(join(__dirname, '../renderer'))
    hardenWebContents(rendererOrigin)

    const settings = await createSettingsService({
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'settings.json'),
        logger: logger.child('settings')
      }),
      logger: logger.child('settings')
    })
    const loginItem = createLoginItem({
      app,
      platform: process.platform,
      argv: process.argv,
      execPath: process.execPath,
      env: process.env,
      homedir: homedir(),
      desktopFileName: `${APP_SLUG}.desktop`,
      former: { id: FORMER_ID, desktopFileName: `${FORMER_SLUG}.desktop` },
      productName: app.getName(),
      fs: { mkdir, writeFile, rm },
      logger: logger.child('login-item')
    })
    const syncLoginItem = (enabled: boolean): void => {
      loginItem.setEnabled(enabled).catch((error: unknown) => {
        logger.error('Could not update launch at login', { error })
      })
    }

    // Updates are on in packaged builds whose format electron-updater can update (not in
    // invisible test runs, which stay off the network, or in test apps, which an update would
    // replace with the real one).
    const updatesEnabled =
      app.isPackaged && !invisibleForTests && !testAppId && autoUpdater.isUpdaterActive()
    const syncProxy = (proxy: string): void => {
      // electron-updater downloads through its own session.
      const sessions = [session.defaultSession, ...(updatesEnabled ? [autoUpdater.netSession] : [])]
      for (const target of sessions) {
        applyProxy(target, proxy).catch((error: unknown) => {
          logger.error('Could not apply the proxy setting', { error })
        })
      }
    }

    const initial = settings.get()
    logger.setLevel(is.dev ? 'debug' : initial.logging.level)
    nativeTheme.themeSource = initial.general.theme
    // The setting is the source of truth; re-apply it in case the OS entry was changed elsewhere.
    syncLoginItem(initial.general.launchAtLogin)
    syncProxy(initial.network.proxy)
    // Before any window exists, so crashes of every page process are covered.
    const crashReports = createCrashReports({
      crashReporter,
      dumpsDir: app.getPath('crashDumps'),
      logger: logger.child('crash')
    })
    if (initial.general.crashReports) crashReports.enable()
    settings.subscribe((next, previous) => {
      if (next.general.crashReports && !previous.general.crashReports) crashReports.enable()
      if (next.network.proxy !== previous.network.proxy) syncProxy(next.network.proxy)
      if (!is.dev && next.logging.level !== previous.logging.level) {
        logger.setLevel(next.logging.level)
      }
      if (next.general.theme !== previous.general.theme) {
        nativeTheme.themeSource = next.general.theme
      }
      if (next.general.launchAtLogin !== previous.general.launchAtLogin) {
        syncLoginItem(next.general.launchAtLogin)
      }
    })

    // A new install has no update to tell about: only later versions open their notes.
    if (!dataMoved && !existsSync(join(app.getPath('userData'), 'tdc.db'))) {
      await settings.remember({ notesSeen: app.getVersion() })
    }

    // Local database: migrated before anything reads it; a database that can't be used is moved
    // aside and recreated (it only holds cache and history).
    const storage = openStorage({
      file: join(app.getPath('userData'), 'tdc.db'),
      clock: systemClock,
      logger: logger.child('storage')
    })
    // The version this run is, for the History page's "Updated to …" (recorded when it changes).
    // Only packaged builds: an unpackaged one reports Electron's own version.
    try {
      const version = app.getVersion()
      if (app.isPackaged && storage.events.latest('version')?.data['version'] !== version) {
        storage.events.record('version', { version }, new Date())
      }
    } catch (error) {
      logger.warn('Recording the app version failed', { error })
    }
    const purgeCache = (): void => {
      const purged = storage.cache.purgeExpired()
      if (purged > 0) logger.child('storage').debug('Purged expired cache entries', { purged })
    }
    // Box art and reward images, fetched by main (the renderer's CSP allows no remote hosts).
    const images = createImageCache({
      index: storage.images,
      dir: join(app.getPath('userData'), 'images'),
      fetch: createNetFetch(net),
      clock: systemClock,
      logger: logger.child('images')
    })
    serveImages(images)
    // Videos of claimed items, from the games' official sites (item-views/sources.ts).
    const fetchItemView = createNetFetch(net)
    const itemViews = createItemViews({
      dir: join(app.getPath('userData'), 'item-views'),
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'item-views', 'index.json'),
        logger: logger.child('item-views')
      }),
      fetch: (url, init) => fetchItemView(itemViewUrl(url, process.env, app.isPackaged), init),
      clock: systemClock,
      logger: logger.child('item-views')
    })
    await itemViews.load()
    serveItemViews(itemViews, rendererOrigin)
    const pruneImages = (): void => {
      images.prune().catch((error: unknown) => {
        logger.child('images').warn('Could not prune cached images', { error })
      })
    }

    purgeCache()
    pruneImages()
    const purgeTimer = setInterval(
      () => {
        purgeCache()
        pruneImages()
      },
      60 * 60 * 1000
    )
    app.on('will-quit', () => {
      clearInterval(purgeTimer)
      storage.close()
    })

    // Signs that Twitch changed its API, from every response (packages/api/src/monitor.ts):
    // saved, written to logs/twitch-api.log with what was expected and what came back, and
    // shown on the Twitch API page. Redacted first: no tokens, and not the user's ID or login.
    const identities = new Set<string>()
    const redactApi = createRedactor(() => [...identities])
    const apiIssues = createApiIssueLog({
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'api-issues.json'),
        logger: logger.child('api')
      }),
      appendLog: createLogAppender(
        join(logsFolder(), API_LOG_FILE),
        join(logsFolder(), 'twitch-api.old.log')
      ),
      redact: redactApi,
      clock: systemClock,
      logger: logger.child('api')
    })
    void apiIssues.load()
    app.on('will-quit', () => void apiIssues.flush())
    // How Twitch's requests go, so an outage isn't mistaken for a change.
    const apiHealth = createApiHealth({
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'api-health.json'),
        logger: logger.child('api')
      }),
      clock: systemClock,
      logger: logger.child('api')
    })
    void apiHealth.load()
    app.on('will-quit', () => void apiHealth.flush())

    // Twitch, over Electron's net stack. A session presents as the Twitch client it signed in
    // with: the Android app (login window), or the Android TV app for a session saved by the
    // old code sign-in. See docs/decisions.md.
    const endpoints = resolveEndpoints(process.env, app.isPackaged)
    const profile = CLIENT_PROFILES.androidApp
    const twitchSignInWindow = createLoginWindow({
      BaseWindow,
      WebContentsView,
      session: session.fromPartition(LOGIN_PARTITION),
      site: twitchLoginSite(endpoints.web, profile),
      userAgent: browserUserAgent(app.userAgentFallback),
      allowNavigation,
      invisible: invisibleForTests,
      logger: logger.child('login')
    })
    const http = createHttpClient({
      fetch: createNetFetch(net),
      userAgent: pickUserAgent(profile),
      timeoutMs: () => requestTimeoutMs(settings.get().network.connectionQuality),
      scheduler: systemScheduler,
      logger: logger.child('http')
    })
    const auth = createAuthService({
      identity: createIdentityClient({ http, url: endpoints.id, monitor: apiIssues }),
      store: await createSafeStorageSessionStore({
        safeStorage,
        platform: process.platform,
        file: join(app.getPath('userData'), 'session.bin'),
        logger: logger.child('auth')
      }),
      loginWindow: twitchSignInWindow,
      profile,
      earlierProfiles: [CLIENT_PROFILES.androidTv],
      logger: logger.child('auth')
    })

    // Main → renderer events go to the app's windows, validated against the contract.
    const events = createEventPublisher({
      targets: () =>
        [mainWindow, miniPlayer?.window()].flatMap((window) =>
          window && !window.isDestroyed() ? [window.webContents] : []
        ),
      logger: logger.child('events')
    })
    settings.subscribe((next) => events.publish('settings:state', next))
    auth.onChange((state) => events.publish('auth:state', state))
    auth.onChange((state) => notifications.auth('twitch', state))
    const rememberIdentity = (state: ReturnType<typeof auth.state>): void => {
      if (state.status === 'signedIn') {
        identities.add(state.user.id)
        identities.add(state.user.login)
      }
    }
    rememberIdentity(auth.state())
    auth.onChange(rememberIdentity)
    apiIssues.onChange(throttle(() => events.publish('apiIssues:state', apiIssues.view()), 250))

    // Online and awake? net.isOnline() is reliable when it says offline; power events cover sleep.
    const connectivity = createConnectivity({
      isOnline: () => net.isOnline(),
      power: {
        // One branch per event: powerMonitor's typings overload on the literal event name.
        on(event, listener) {
          if (event === 'suspend') {
            powerMonitor.on('suspend', listener)
            return () => powerMonitor.off('suspend', listener)
          }
          powerMonitor.on('resume', listener)
          return () => powerMonitor.off('resume', listener)
        }
      },
      scheduler: systemScheduler,
      logger: logger.child('connectivity')
    })
    connectivity.start()
    app.on('will-quit', () => connectivity.stop())

    // The miner runs while signed in. Not in probe mode: the probe promises read-only queries.
    const probeMode = process.env['TDC_DEV_GQL_PROBE'] !== undefined && !app.isPackaged
    // Invisible e2e runs log notifications instead of showing them, so tests don't pop anything
    // up on the developer's desktop; the tests read them from the log.
    const shown = new Set<Notification>()
    const notify = (note: Note): void => {
      if (invisibleForTests) {
        logger.info('Notification', { title: note.title, body: note.body })
        return
      }
      if (!Notification.isSupported()) return
      const { action } = note
      const notification = new Notification({
        title: note.title,
        body: note.body,
        ...(action ? { actions: [{ type: 'button' as const, text: action.label }] } : {})
      })
      // Kept until it's gone, or its clicks could be lost with it.
      shown.add(notification)
      const forget = (): void => void shown.delete(notification)
      notification.on('click', () => {
        forget()
        note.onClick?.()
      })
      if (action) {
        notification.on('action', () => {
          forget()
          action.run()
        })
      }
      notification.on('close', forget)
      notification.show()
    }
    const showMain = (show: ShowInput): void => {
      focusMainWindow()
      sendToMain('app:show', show)
    }
    // Set once the updater, the miners and Kick's session exist.
    let restartToInstall = (): void => {}
    let downloadUpdate = (): void => {}
    let signInTo: (platform: PlatformKey) => void = () => {}
    const notifications = createNotifications({
      show: notify,
      inFront: () => mainWindow?.isFocused() ?? false,
      enabled: () => settings.get().general.trayNotifications,
      never: (platform) =>
        new Set([
          ...settings
            .get()
            .lists.neverLink.filter((n) => n.platform === platform)
            .map((n) => n.game),
          ...settings.get()[platform === 'kick' ? 'kickMining' : 'mining'].exclude
        ]),
      actions: {
        openDrops: () => showMain({ page: 'drops' }),
        openLinkToClaim: () => showMain({ page: 'linkToClaim' }),
        openUpdateNotes: () => showMain({ page: 'updateNotes' }),
        linkAccount: (platform, game, url) => {
          if (!url || !isSafeExternalUrl(url)) return showMain({ page: 'linkToClaim' })
          void shell.openExternal(url)
          if (platform === 'kick') kick.checkLink(game)
          else mining?.checkLink(game)
        },
        signIn: (platform) => signInTo(platform),
        restartToInstall: () => restartToInstall(),
        downloadUpdate: () => downloadUpdate()
      },
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'notifications.json'),
        logger: logger.child('notifications')
      }),
      clock: systemClock,
      logger: logger.child('notifications')
    })
    app.on('will-quit', () => notifications.stop())
    void notifications.load()

    const mining = probeMode
      ? undefined
      : createMiningRuntime({
          http,
          auth,
          settings,
          storage,
          endpoints,
          connect: (url) => new WebSocket(url),
          connectivity,
          monitor: {
            report: apiIssues.report,
            answered: apiHealth.answered,
            failed: apiHealth.failed
          },
          // End-to-end tests count watching every few seconds instead of every minute.
          ...(process.env['TDC_E2E_WATCH_TICK_MS'] && !app.isPackaged
            ? { watchTickMs: Number(process.env['TDC_E2E_WATCH_TICK_MS']) }
            : {}),
          onClaim: (notice) => notifications.claimed('twitch', notice),
          logger: logger.child('mining')
        })
    const stoppedView: MinerView = { status: 'stopped', wanted: [], channels: [], campaigns: [] }
    const minerView = (): MinerView => mining?.view() ?? stoppedView

    // Kick, beside Twitch (kick/runtime.ts): its own session, database and settings sections.
    const kickEndpoints = resolveKickEndpoints(process.env, app.isPackaged)
    const kickStorage = openStorage({
      file: join(app.getPath('userData'), 'kick.db'),
      clock: systemClock,
      logger: logger.child('storage')
    })
    app.on('will-quit', () => kickStorage.close())
    // Signs that Kick changed its API, as for Twitch: its own record, log and 30 days, without
    // the account's name or ID.
    const kickIdentities = new Set<string>()
    const redactKick = createRedactor(() => [...kickIdentities])
    const kickIssues = createApiIssueLog({
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'kick-issues.json'),
        logger: logger.child('api')
      }),
      appendLog: createLogAppender(
        join(logsFolder(), 'kick-api.log'),
        join(logsFolder(), 'kick-api.old.log')
      ),
      redact: redactKick,
      clock: systemClock,
      logger: logger.child('api'),
      logFile: 'kick-api.log',
      site: 'Kick'
    })
    void kickIssues.load()
    app.on('will-quit', () => void kickIssues.flush())
    const kickHealth = createApiHealth({
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'kick-health.json'),
        logger: logger.child('api')
      }),
      clock: systemClock,
      logger: logger.child('api'),
      site: 'Kick'
    })
    void kickHealth.load()
    app.on('will-quit', () => void kickHealth.flush())
    kickIssues.onChange(throttle(() => events.publish('kickIssues:state', kickIssues.view()), 250))
    const kickHttp = monitorKickHttp(
      createHttpClient({
        fetch: createNetFetch(net),
        userAgent: browserUserAgent(app.userAgentFallback),
        timeoutMs: () => requestTimeoutMs(settings.get().network.connectionQuality),
        scheduler: systemScheduler,
        logger: logger.child('http')
      }),
      { report: kickIssues.report, answered: kickHealth.answered, failed: kickHealth.failed }
    )
    let kickSignInWindow: { show(): boolean } | undefined
    const kick = createKickRuntime({
      http: kickHttp,
      endpoints: kickEndpoints,
      connect: (url) => new WebSocket(url),
      store: await createSafeStorageSessionStore({
        safeStorage,
        platform: process.platform,
        file: join(app.getPath('userData'), 'kick-session.bin'),
        logger: logger.child('auth')
      }),
      loginWindow: (client) => {
        const window = createLoginWindow({
          BaseWindow,
          WebContentsView,
          session: session.fromPartition(KICK_LOGIN_PARTITION),
          site: kickLoginSite({
            web: kickEndpoints.web,
            logger: logger.child('login'),
            accepts: (token) =>
              client.user(undefined, token).then(
                () => true,
                (error: unknown) => {
                  logger.child('login').warn('Kick sign-in not confirmed', { error: String(error) })
                  return false
                }
              )
          }),
          userAgent: browserUserAgent(app.userAgentFallback),
          allowNavigation,
          invisible: invisibleForTests,
          logger: logger.child('login')
        })
        kickSignInWindow = window
        return window
      },
      settings,
      storage: kickStorage,
      connectivity,
      onClaim: (notice) => notifications.claimed('kick', notice),
      // End-to-end tests check every second or so instead of every couple of minutes.
      ...(process.env['TDC_E2E_KICK_CHECK_MS'] && !app.isPackaged
        ? {
            timing: {
              checkEveryMs: Number(process.env['TDC_E2E_KICK_CHECK_MS']),
              idleEveryMs: Number(process.env['TDC_E2E_KICK_CHECK_MS'])
            }
          }
        : {}),
      logger: logger.child('kick')
    })
    kick.auth.onChange((state) => events.publish('kick:auth', state))
    kick.auth.onChange((state) => {
      if (state.status === 'signedIn') {
        kickIdentities.add(state.user.id)
        kickIdentities.add(state.user.login)
      }
      notifications.auth('kick', state)
    })
    kick.onChange(throttle(() => notifications.miner('kick', kick.view()), 1000))
    const kickCalls = createKickCalls({
      client: createKickClient({
        http: kickHttp,
        endpoints: kickEndpoints,
        token: () => kick.auth.token()
      }),
      signedIn: () => kick.auth.state().status === 'signedIn'
    })
    kick.onChange(throttle(() => events.publish('kick:state', kick.view()), 250))
    // Coming back to the app after linking an account: look for the link right away.
    app.on('browser-window-focus', () => {
      mining?.windowFocused()
      kick.windowFocused()
    })

    // The user's Steam games, and which platforms have each (steam/).
    const steam = await createSteamLibrary({
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'steam.json'),
        logger: logger.child('steam')
      }),
      logger: logger.child('steam')
    })
    steam.onChange((view) => events.publish('steam:state', view))
    const steamConnect = createSteamConnect({
      service: resolveSteamService(process.env, app.isPackaged),
      appVersion: app.getVersion(),
      library: steam,
      createServer,
      // Electron's net stack, so the proxy setting applies.
      fetch: createNetFetch(net, { maxBytes: MAX_ANSWER_BYTES, redirect: 'error' }),
      openExternal: (url) => shell.openExternal(url),
      focusWindow: focusMainWindow,
      clock: systemClock,
      scheduler: systemScheduler,
      random: randomBytes,
      logger: logger.child('steam')
    })
    app.on('will-quit', () => steamConnect.close())
    const gamePlatforms = await createGamePlatforms({
      twitch: async (names) => {
        if (!mining) throw new Error('Mining is off')
        return mining.hasGames(names)
      },
      kick: (name, signal) => kick.hasGame(name, signal),
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'game-platforms.json'),
        logger: logger.child('steam')
      }),
      clock: systemClock,
      logger: logger.child('steam')
    })
    app.on('will-quit', () => void gamePlatforms.stop())
    const steamLookup = createSteamLookup({
      fetch: createNetFetch(net, { maxBytes: LOOKUP_MAX_BYTES, redirect: 'error' }),
      store: resolveSteamStore(process.env, app.isPackaged),
      cache: createJsonFileStore({
        file: join(app.getPath('userData'), 'steam-lookup.json'),
        logger: logger.child('steam')
      }),
      clock: systemClock,
      logger: logger.child('steam')
    })
    // A session of its own, so trying a proxy changes nothing for the rest of the app.
    const testSession = session.fromPartition('network-test')
    const networkTest = createNetworkTest({
      fetch: createNetFetch(net, { session: testSession }),
      applyProxy: (proxy) => applyProxy(testSession, proxy),
      sites: { twitch: endpoints.web, kick: kickEndpoints.web },
      now: Date.now
    })

    // The tray keeps the app reachable while the window is hidden. Not in invisible e2e runs, so
    // tests don't put an icon on the developer's taskbar; those runs act as if the tray exists.
    const platforms = () => ({
      twitch: { auth: auth.state(), miner: minerView() },
      kick: { auth: kick.auth.state(), miner: kick.view() }
    })
    const setPaused = (platform: PlatformKey, paused: boolean): void => {
      const patch = platform === 'kick' ? { kickQueue: { paused } } : { queue: { paused } }
      void settings
        .update(patch)
        .catch((error: unknown) => logger.warn('Pausing from the tray failed', { error }))
    }
    signInTo = (platform) => {
      if (platform === 'kick') void kick.auth.signIn()
      else void auth.signIn('loginWindow')
    }
    const tray: { current?: AppTray } = {}
    /** The downloaded version the tray can offer to install. */
    let readyVersion: string | undefined
    const refreshTray = throttle(() => tray.current?.refresh(), 250)
    let onMiniChange: (open: boolean) => void = () => {}
    const mini = createMiniPlayer({
      createWindow: (options) => {
        const window = new BrowserWindow({
          ...options,
          ...(process.platform !== 'darwin' ? { icon } : {}),
          ...(invisibleForTests ? invisibleWindowOptions(process.platform) : {}),
          // Behind the page, so a window growing taller shows no other color.
          backgroundColor: nativeTheme.shouldUseDarkColors ? '#13171d' : '#ffffff'
        })
        wireAppWindow(window)
        void window.loadURL(`${devServerUrl ?? `${APP_ORIGIN}/index.html`}?window=mini`)
        return window
      },
      preload: join(__dirname, '../preload/index.js'),
      screen,
      store: createJsonFileStore({
        file: join(app.getPath('userData'), 'mini-player.json'),
        logger: logger.child('mini-player')
      }),
      onChange: (view) => {
        events.publish('miniPlayer:state', view)
        onMiniChange(view.open)
      },
      logger: logger.child('mini-player')
    })
    await mini.load()
    miniPlayer = mini
    onRefreshKey = () => {
      mining?.reload()
      kick.reload()
    }
    hideOnClose = () =>
      settings.get().general.closeToTray && (tray.current !== undefined || invisibleForTests)
    const quitGuard = createQuitGuard({
      collecting: () => {
        const { twitch, kick: onKick } = platforms()
        return collectingGames([twitch, onKick])
      },
      askBeforeQuit: () => settings.get().general.askBeforeQuit,
      stopAsking: () => {
        void settings
          .update({ general: { askBeforeQuit: false } })
          .catch((error: unknown) => logger.warn('Saving the quit setting failed', { error }))
      },
      ask: (question) => {
        focusMainWindow()
        return sendToMain('app:askQuit', question)
      },
      quit: () => app.quit(),
      logger: logger.child('quit')
    })
    askOnClose = () => quitGuard.holds()
    app.on('before-quit', (event) => {
      if (quitGuard.holds()) {
        event.preventDefault()
        return
      }
      quitting = true
      void kick.stop()
      void mining?.stop()
    })
    // Shutting down or logging off is never held up. (Windows doesn't send before-quit then, but
    // the window must still close.)
    powerMonitor.on('shutdown', () => quitGuard.allow())
    app.on('browser-window-created', (_, window) => {
      window.on('session-end', () => {
        quitting = true
        quitGuard.allow()
      })
    })
    // Hiding the mini player quits an app that doesn't stay in the tray and shows no window.
    let miniWasOpen = false
    onMiniChange = (open) => {
      const closed = miniWasOpen && !open
      miniWasOpen = open
      refreshTray()
      if (closed && !quitting && !hideOnClose() && !mainWindow?.isVisible()) app.quit()
    }
    tray.current = invisibleForTests
      ? undefined
      : createAppTray({
          Tray,
          Menu,
          nativeImage,
          icon: nativeImage.createFromPath(icon),
          platform: process.platform,
          state: () => ({ ...platforms(), miniOpen: mini.view().open, readyVersion }),
          onAction: (action) => {
            switch (action.type) {
              case 'open':
                return focusMainWindow()
              case 'mini':
                mini.toggle()
                return refreshTray()
              case 'drops':
                return showMain({ page: 'drops' })
              case 'pause':
                return setPaused(action.platform, action.paused)
              case 'signIn':
                return signInTo(action.platform)
              case 'install':
                return restartToInstall()
              case 'settings':
                return showMain({ page: 'settings' })
              case 'quit':
                return app.quit()
            }
          }
        })
    app.on('will-quit', () => tray.current?.destroy())
    auth.onChange(refreshTray)
    kick.auth.onChange(refreshTray)
    kick.onChange(refreshTray)
    settings.subscribe(refreshTray)

    if (mining) {
      mining.onChange(
        throttle(() => {
          const view = mining.view()
          events.publish('miner:state', view)
          notifications.miner('twitch', view)
          refreshTray()
          // Games put on the lists from Kick get Twitch's spelling once Twitch lists them.
          const lists = withTwitchNames(
            settings.get().lists,
            view.campaigns.map((c) => c.game)
          )
          if (lists) {
            void settings
              .update({ lists })
              .catch((error: unknown) =>
                logger.warn('Saving the game lists with Twitch names failed', { error })
              )
          }
        }, 250)
      )
    }

    // App updates from GitHub Releases, following the updates settings. See docs/decisions.md.
    const updater = createUpdater({
      engine: updatesEnabled
        ? createElectronUpdateEngine({ updater: autoUpdater, logger: logger.child('updates') })
        : undefined,
      currentVersion: app.getVersion(),
      settings,
      clock: systemClock,
      logger: logger.child('updates'),
      onNews: ({ kind, version }) =>
        notifications.update({ kind, version, current: app.getVersion() }),
      beforeInstall: () => {
        quitting = true
        quitGuard.allow()
      }
    })
    updater.onChange((view) => events.publish('updates:state', view))
    updater.onChange((view) => {
      readyVersion = view.status === 'ready' ? view.version : undefined
      refreshTray()
    })
    restartToInstall = () => void updater.install()
    downloadUpdate = () => void updater.download()
    updater.start()

    // Turning items: clips for what's claimed and what the campaigns offer, saved as campaigns
    // load and again now and then, since a site may list an item only for days.
    const viewDrops = (): ItemDrop[] => {
      const { mining: twitch, kickMining } = settings.get()
      return itemDrops([
        {
          collected: mining?.collected() ?? [],
          campaigns: minerView().campaigns,
          excluded: twitch.exclude
        },
        {
          collected: kick.collected(),
          campaigns: kick.view().campaigns,
          excluded: kickMining.exclude
        }
      ])
    }
    const itemViewList = (): ItemView[] => itemViews.lookup(viewDrops())
    let sentViews = ''
    const publishItemViews = (): void => {
      const list = itemViewList()
      const text = JSON.stringify(list)
      if (text === sentViews) return
      sentViews = text
      events.publish('itemViews:changed', list)
    }
    itemViews.onChange(publishItemViews)
    const updateItemViews = (): void => {
      const drops = viewDrops()
      publishItemViews()
      void itemViews.refresh(drops).then(publishItemViews)
    }
    // The miners change often; only a change of campaigns, drops or claims matters here.
    let seenDrops = ''
    const followCampaigns = throttle(() => {
      const { mining: twitch, kickMining } = settings.get()
      const now = JSON.stringify([
        [...minerView().campaigns, ...kick.view().campaigns].flatMap((c) =>
          c.drops.map((d) => `${d.id}${d.claimed ? '+' : ''}`)
        ),
        twitch.exclude,
        kickMining.exclude
      ])
      if (now === seenDrops) return
      seenDrops = now
      updateItemViews()
    }, 1000)
    mining?.onChange(followCampaigns)
    kick.onChange(followCampaigns)
    settings.subscribe(followCampaigns)
    const itemViewsTimer = setInterval(updateItemViews, 10 * 60 * 1000)
    app.on('will-quit', () => clearInterval(itemViewsTimer))
    app.on('will-quit', () => updater.stop())

    registerInvokeRoute(
      ipcMain,
      createInvokeRouter({
        handlers: createInvokeHandlers({
          app,
          shell,
          platform: process.platform,
          logsFolder: logsFolder(),
          settings,
          auth,
          miner: {
            view: minerView,
            reload: () => mining?.reload(),
            selectChannel: (channelId, campaignId) => mining?.selectChannel(channelId, campaignId),
            checkLink: (game) => mining?.checkLink(game),
            retryClaim: async (dropId) => (await mining?.retryClaim(dropId)) ?? { claimed: false },
            campaignChannels: async (id) => (await mining?.campaignChannels(id)) ?? [],
            searchGames: async (query) => (mining ? mining.searchGames(query) : []),
            apiCalls: () => mining?.apiCalls() ?? [],
            checkApi: async (only) => (mining ? mining.checkApi(only) : []),
            history: () => mining?.history() ?? { runningAtStart: 0, entries: [] },
            pastCampaigns: () => mining?.pastCampaigns() ?? [],
            collected: () => {
              updateItemViews()
              return itemViews.attach(mining?.collected() ?? [])
            }
          },
          kick,
          itemViews: {
            list: itemViewList,
            saveSheet: async (input) => {
              const saved = await itemViews.saveSheet(input)
              if (saved) publishItemViews()
              return saved
            }
          },
          steam,
          steamConnect,
          gamePlatforms,
          miniPlayer: mini,
          openFullWindow: showMain,
          quitGuard,
          networkTest,
          signInWindows: {
            twitch: () => twitchSignInWindow.show(),
            kick: () => kickSignInWindow?.show() ?? false
          },
          kickIssues: {
            log: kickIssues,
            health: kickHealth,
            calls: kickCalls,
            redact: redactKick
          },
          steamLookup,
          apiIssues,
          apiHealth,
          redact: redactApi,
          updates: updater
        }),
        isTrustedSender: (url) => isSameOrigin(url, rendererOrigin),
        logger: logger.child('ipc')
      })
    )

    mainWindow = createWindow({
      startMinimized: loginItem.launchedAtLogin() && initial.general.startMinimized
    })
    // Restoring validates the saved token over the network; don't hold up the window for it.
    void auth.start()
    if (!probeMode) void kick.start()

    // Dev-only: TDC_DEV_GQL_PROBE=1 runs read-only GQL queries on the saved session, saves the
    // raw responses under userData/gql-probe, then quits. Ignored in packaged builds.
    // TDC_DEV_GQL_PROBE=loginWindow first signs in through the login window (Android app client).
    const probe = process.env['TDC_DEV_GQL_PROBE']
    if ((probe === '1' || probe === 'loginWindow') && !app.isPackaged) {
      const signInFirst =
        probe === 'loginWindow'
          ? auth.start().then(() => auth.signIn('loginWindow'))
          : Promise.resolve()
      void signInFirst
        .then(() =>
          runGqlProbe({
            auth,
            http,
            gqlUrl: endpoints.gql,
            outDir: join(app.getPath('userData'), 'gql-probe'),
            logger: logger.child('probe')
          })
        )
        .catch((error: unknown) => logger.error('GQL probe failed', { error }))
        .finally(() => app.quit())
    }

    // macOS: the dock icon shows the window again, re-creating it if none is open.
    app.on('activate', focusMainWindow)
  })().catch((error: unknown) => {
    logger.error('Startup failed', { error })
    dialog.showErrorBox(
      `${APP_NAME} could not start`,
      error instanceof NewerDatabaseError
        ? `Your data was saved by a newer version of ${APP_NAME}. Install the latest ` +
            'version to keep using it; this version leaves your data untouched.'
        : String(error)
    )
    app.exit(1)
  })

  // With the tray to go back to, closing the mini player last leaves the app there.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && (quitting || !hideOnClose())) app.quit()
  })
}
