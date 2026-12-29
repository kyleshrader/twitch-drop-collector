// The data folder, and the move from the one the app had before it was renamed. Runs once, before
// anything opens a file in it. Everything is synchronous: Electron reads its own files (Local State,
// with the key to the saved sessions on Windows) as soon as the main script returns.
import { SETTINGS_VERSION } from '@tdc/config'
import { openSqlite } from '@tdc/storage'
import {
  closeSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

/** Saved in the settings (`internal.dataMigration`) when done; then it isn't looked at again. */
const MIGRATION_ID = 1
const STAGING = 'migration-in-progress'

const DATABASES = ['tdc.db', 'kick.db'] as const
/** What's worth keeping. Browser caches are left behind; they fill again by themselves. */
const ITEMS = [
  ...DATABASES.flatMap((file) => [file, `${file}-wal`]),
  'settings.json',
  'session.bin',
  'kick-session.bin',
  // Windows: the key that session.bin is encrypted with.
  'Local State',
  // How each page was last shown.
  'Local Storage',
  'images',
  'item-views',
  'api-issues.json',
  'api-health.json',
  'logs'
]

export type MigrationResult =
  | { outcome: 'checkedBefore' }
  | { outcome: 'nothingFound' }
  /** The old app has its files open, so a copy could miss its latest changes. */
  | { outcome: 'oldAppRunning' }
  | { outcome: 'copied'; copied: string[]; damaged: string[] }

/** Tables only this app's database has together. */
function isOurDatabase(file: string): boolean {
  let db
  try {
    db = openSqlite(file)
    const found = db.get(
      "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('claims', 'cache_entries')"
    )
    return found?.['n'] === 2
  } catch {
    return false
  } finally {
    db?.close()
  }
}

interface SettingsData {
  version: number
  settings: Record<string, unknown> & { internal?: { dataMigration?: unknown } }
}

/** settings.json as this app writes it: `{ version, settings: { general, … } }`. */
function readSettings(file: string): SettingsData | undefined {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as Partial<SettingsData> | null
    const known =
      data?.settings?.['general'] ?? data?.settings?.['mining'] ?? data?.settings?.internal
    return typeof data?.version === 'number' && typeof known === 'object'
      ? (data as SettingsData)
      : undefined
  } catch {
    return undefined
  }
}

/** Notes in the settings that the move is done, leaving the rest of the file as it is. */
function markDone(folder: string): void {
  const file = join(folder, 'settings.json')
  const saved = readSettings(file)
  // Unreadable: the app sets it aside and starts a new one. Its database keeps the move from
  // running again.
  if (!saved && existsSync(file)) return
  const { version, settings } = saved ?? { version: SETTINGS_VERSION, settings: {} }
  const internal = { ...settings.internal, dataMigration: MIGRATION_ID }
  // Renamed into place, so a crash can't leave half a file.
  const data = { version, settings: { ...settings, internal } }
  writeFileSync(`${file}.tmp`, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  renameSync(`${file}.tmp`, file)
}

const isDirectory = (path: string): boolean =>
  lstatSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false

/** Whether a Chromium app has this data folder open. */
export function isFolderInUse(folder: string, platform: NodeJS.Platform): boolean {
  if (platform === 'win32') {
    // Held open, and deleted by Windows when the app ends however it ends.
    const lock = join(folder, 'lockfile')
    if (!existsSync(lock)) return false
    try {
      closeSync(openSync(lock, 'r+'))
      return false
    } catch {
      return true
    }
  }
  try {
    // A link to "<host>-<pid>", which a crash can leave behind.
    const pid = Number(/-(\d+)$/.exec(readlinkSync(join(folder, 'SingletonLock')))?.[1])
    if (!Number.isInteger(pid)) return false
    process.kill(pid, 0)
    return true
  } catch (error) {
    // The process exists but belongs to someone else.
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Folds the write-ahead log in and checks the file. False if it's damaged. */
function settle(file: string): boolean {
  let db
  try {
    db = openSqlite(file)
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    return db.get('PRAGMA quick_check')?.['quick_check'] === 'ok'
  } catch {
    return false
  } finally {
    db?.close()
  }
}

/**
 * Copies the old folder's data into the new one, once. The old folder is never changed. Throws when
 * the copy fails; nothing is marked as done then, so the next start tries again.
 */
export function migrateDataFolder(options: {
  from: string
  to: string
  platform: NodeJS.Platform
}): MigrationResult {
  const { from, to, platform } = options
  const done = Number(
    readSettings(join(to, 'settings.json'))?.settings.internal?.dataMigration ?? 0
  )
  if (done >= MIGRATION_ID) return { outcome: 'checkedBefore' }

  mkdirSync(to, { recursive: true })
  const finish = <T extends MigrationResult>(result: T): T => {
    markDone(to)
    return result
  }

  // This folder already has its own data (from before the move was noted, or its settings were reset): keep it.
  // Unless an earlier copy was cut off, which leaves the staging folder: then start over.
  const staging = join(to, STAGING)
  const hasOwnData = existsSync(join(to, 'tdc.db')) && !existsSync(staging)
  if (!isDirectory(from) || hasOwnData) return finish({ outcome: 'nothingFound' })
  rmSync(staging, { recursive: true, force: true })

  const hasSettings = readSettings(join(from, 'settings.json')) !== undefined
  const hasDatabase = existsSync(join(from, 'tdc.db'))
  if (!hasSettings && !hasDatabase) return finish({ outcome: 'nothingFound' })
  if (isFolderInUse(from, platform)) return { outcome: 'oldAppRunning' }

  mkdirSync(staging)
  const copied: string[] = []
  for (const item of ITEMS) {
    if (!existsSync(join(from, item))) continue
    cpSync(join(from, item), join(staging, item), { recursive: true })
    copied.push(item)
  }
  // Checked on the copy, so the old files are never opened for writing.
  if (!hasSettings && !isOurDatabase(join(staging, 'tdc.db'))) {
    rmSync(staging, { recursive: true, force: true })
    return finish({ outcome: 'nothingFound' })
  }
  const damaged = DATABASES.filter(
    (file) => copied.includes(file) && !settle(join(staging, file))
  ) as string[]

  for (const item of copied) {
    // Closing a database removes its -wal file.
    if (!existsSync(join(staging, item))) continue
    rmSync(join(to, item), { recursive: true, force: true })
    renameSync(join(staging, item), join(to, item))
  }
  const result = finish({ outcome: 'copied', copied, damaged })
  rmSync(staging, { recursive: true, force: true })
  return result
}
