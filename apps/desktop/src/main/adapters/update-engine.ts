// electron-updater behind the UpdateEngine interface. The updater decides when to download and
// install, so electron-updater's own automatic download stays off.
import { CancellationToken, type AppUpdater, type ProgressInfo } from 'electron-updater'
import type { Logger } from '@tdc/kernel'
import { parseReleaseNotes } from '../updates/release-notes'
import type { UpdateEngine } from '../updates/updater'

/** electron-updater's errors start with a bare status ("404 ") or a Chromium net error code. */
export function describeUpdateError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  const status = /^(?:HttpError: )?(\d{3})\b/.exec(message)?.[1]
  if (status === '404') return 'no published releases were found'
  if (status) return `the update server answered ${status}`
  if (/net::ERR_[A-Z_]+/.test(message)) return 'The connection dropped'
  return message.split('\n')[0]!.trim().slice(0, 200)
}

const NOTHING_PUBLISHED_CODES = new Set([
  'ERR_UPDATER_NO_PUBLISHED_VERSIONS',
  'ERR_UPDATER_LATEST_VERSION_NOT_FOUND',
  'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
])

/**
 * True when the check failed only because nothing is published for this app yet: no releases,
 * no stable release while pre-releases are off, or a release whose update files are still
 * uploading (the tag shows up in the feed before the build finishes). That means no update.
 */
export function isNothingPublished(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && NOTHING_PUBLISHED_CODES.has(code)) return true
  const message = error instanceof Error ? error.message : String(error)
  // The feed parser re-wraps the missing-stable-release error under another code.
  if (message.includes('Unable to find latest version on GitHub')) return true
  return /^(?:HttpError: )?404\b/.test(message)
}

const withReadableErrors = async <T>(task: () => Promise<T>): Promise<T> => {
  try {
    return await task()
  } catch (error) {
    throw new Error(describeUpdateError(error), { cause: error })
  }
}

export function createElectronUpdateEngine(deps: {
  updater: AppUpdater
  logger: Logger
}): UpdateEngine {
  const { updater, logger } = deps
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  updater.allowDowngrade = false
  updater.logger = {
    info: (message?: unknown) => logger.debug(String(message)),
    warn: (message?: unknown) => logger.warn(String(message)),
    // Failures also reject the calls below, where the updater logs them once.
    error: (message?: unknown) => logger.debug(String(message)),
    debug: (message: string) => logger.debug(message)
  }
  // An 'error' event with no listener would throw.
  updater.on('error', () => {})

  return {
    configure({ prereleases, installOnQuit }) {
      updater.allowPrerelease = prereleases
      updater.autoInstallOnAppQuit = installOnQuit
    },
    check: () =>
      withReadableErrors(async () => {
        try {
          const result = await updater.checkForUpdates()
          if (!result?.isUpdateAvailable) return undefined
          const { version, releaseNotes, releaseDate } = result.updateInfo
          const notes = parseReleaseNotes(releaseNotes, releaseDate)
          return { version, ...(notes ? { notes } : {}) }
        } catch (error) {
          if (!isNothingPublished(error)) throw error
          logger.info('No update is published yet', {
            reason: error instanceof Error ? error.message.split('\n')[0] : String(error)
          })
          return undefined
        }
      }),
    download: (onProgress, signal) =>
      withReadableErrors(async () => {
        const listener = (progress: ProgressInfo): void => onProgress(progress.percent)
        const token = new CancellationToken()
        const cancel = (): void => token.cancel()
        signal?.addEventListener('abort', cancel, { once: true })
        updater.on('download-progress', listener)
        try {
          await updater.downloadUpdate(token)
        } finally {
          updater.off('download-progress', listener)
          signal?.removeEventListener('abort', cancel)
        }
      }),
    // Not silent (the installer's progress shows), and start the new version afterwards.
    quitAndInstall: () => updater.quitAndInstall(false, true)
  }
}
