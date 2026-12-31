import { SETTINGS_VERSION } from '@tdc/config'
import { openSqlite, MIGRATIONS, runMigrations } from '@tdc/storage'
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isFolderInUse, migrateDataFolder, type MigrationResult } from './data-folder'

let base: string
let from: string
let to: string
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'tdc-migration-'))
  from = join(base, 'Twitch Drop Collector')
  to = join(base, 'stream-drop-collector')
})
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }))

const migrate = (): MigrationResult => migrateDataFolder({ from, to, platform: process.platform })
const settings = (): unknown => JSON.parse(readFileSync(join(to, 'settings.json'), 'utf8'))

function claimIn(file: string, id: string): void {
  const db = openSqlite(file)
  runMigrations(db, MIGRATIONS)
  db.run(
    'INSERT INTO claims (drop_id, campaign_id, game_name, drop_name, rewards, claimed_at) VALUES (?, ?, ?, ?, ?, ?)',
    id,
    'campaign',
    'Rust',
    'Drop',
    '[]',
    1
  )
  db.close()
}
function claimsIn(file: string): unknown[] {
  const db = openSqlite(file)
  try {
    return db.all('SELECT drop_id FROM claims').map((row) => row['drop_id'])
  } finally {
    db.close()
  }
}

function oldFolder(): void {
  mkdirSync(join(from, 'images'), { recursive: true })
  mkdirSync(join(from, 'Cache'))
  mkdirSync(join(from, 'Local Storage', 'leveldb'), { recursive: true })
  writeFileSync(join(from, 'images', 'a.png'), 'image')
  writeFileSync(join(from, 'Cache', 'x'), 'cache')
  writeFileSync(join(from, 'Local Storage', 'leveldb', '1.ldb'), 'views')
  writeFileSync(join(from, 'Local State'), 'key')
  writeFileSync(join(from, 'session.bin'), 'encrypted')
  writeFileSync(
    join(from, 'settings.json'),
    JSON.stringify({ version: 2, settings: { mining: {} } })
  )
  claimIn(join(from, 'tdc.db'), 'one')
  claimIn(join(from, 'kick.db'), 'two')
}

describe('migrateDataFolder', () => {
  it('copies the old data once and leaves the old folder as it was', () => {
    oldFolder()
    const before = readdirSync(from, { recursive: true }).sort()

    expect(migrate()).toMatchObject({ outcome: 'copied', damaged: [] })
    expect(claimsIn(join(to, 'tdc.db'))).toEqual(['one'])
    expect(claimsIn(join(to, 'kick.db'))).toEqual(['two'])
    for (const file of ['Local State', 'session.bin', 'images/a.png']) {
      expect(readFileSync(join(to, file))).toEqual(readFileSync(join(from, file)))
    }
    expect(existsSync(join(to, 'Local Storage', 'leveldb', '1.ldb'))).toBe(true)
    expect(existsSync(join(to, 'Cache'))).toBe(false)
    expect(readdirSync(from, { recursive: true }).sort()).toEqual(before)
    expect(settings()).toEqual({
      version: 2,
      settings: { mining: {}, internal: { dataMigration: 1 } }
    })

    // What the new version does next isn't overwritten by a second start.
    writeFileSync(join(to, 'session.bin'), 'changed')
    expect(migrate()).toEqual({ outcome: 'checkedBefore' })
    expect(readFileSync(join(to, 'session.bin'), 'utf8')).toBe('changed')
  })

  it('includes changes still in the write-ahead log', () => {
    oldFolder()
    const db = openSqlite(join(from, 'tdc.db'))
    try {
      db.exec("UPDATE claims SET drop_id = 'late'")
      expect(existsSync(join(from, 'tdc.db-wal'))).toBe(true)
      migrate()
    } finally {
      db.close()
    }
    expect(claimsIn(join(to, 'tdc.db'))).toEqual(['late'])
  })

  it('marks a new install as checked', () => {
    expect(migrate()).toEqual({ outcome: 'nothingFound' })
    oldFolder()
    expect(migrate()).toEqual({ outcome: 'checkedBefore' })
  })

  it('leaves a folder that isn’t ours alone', () => {
    mkdirSync(from, { recursive: true })
    writeFileSync(join(from, 'settings.json'), '{"theme":"dark"}')
    writeFileSync(join(from, 'tdc.db'), 'something else')
    expect(migrate()).toEqual({ outcome: 'nothingFound' })
    expect(readdirSync(to)).toEqual(['settings.json'])
    expect(settings()).toEqual({
      version: SETTINGS_VERSION,
      settings: { internal: { dataMigration: 1 } }
    })
  })

  it('keeps data the new folder already has', () => {
    oldFolder()
    mkdirSync(to)
    claimIn(join(to, 'tdc.db'), 'newer')
    expect(migrate()).toEqual({ outcome: 'nothingFound' })
    expect(claimsIn(join(to, 'tdc.db'))).toEqual(['newer'])
  })

  it('never overwrites settings it can’t read', () => {
    mkdirSync(to)
    claimIn(join(to, 'tdc.db'), 'newer')
    writeFileSync(join(to, 'settings.json'), '{ broken')
    migrate()
    expect(readFileSync(join(to, 'settings.json'), 'utf8')).toBe('{ broken')
  })

  it('starts over after a copy that was cut off', () => {
    oldFolder()
    mkdirSync(join(to, 'migration-in-progress'), { recursive: true })
    writeFileSync(join(to, 'migration-in-progress', 'kick.db'), 'half')
    writeFileSync(join(to, 'tdc.db'), 'already moved into place')
    expect(migrate()).toMatchObject({ outcome: 'copied' })
    expect(claimsIn(join(to, 'tdc.db'))).toEqual(['one'])
    expect(readdirSync(to)).not.toContain('migration-in-progress')
  })

  it('still brings the rest over when a database is damaged', () => {
    oldFolder()
    writeFileSync(join(from, 'kick.db'), 'not a database, long enough to be read as a header')
    expect(migrate()).toMatchObject({ outcome: 'copied', damaged: ['kick.db'] })
    expect(claimsIn(join(to, 'tdc.db'))).toEqual(['one'])
  })

  it('changes nothing when the copy fails, and tries again next time', () => {
    oldFolder()
    // A file where the staging folder goes can't be a folder.
    const broken = join(base, 'blocked')
    writeFileSync(broken, '')
    expect(() =>
      migrateDataFolder({ from, to: join(broken, 'x'), platform: process.platform })
    ).toThrow()
    expect(migrate()).toMatchObject({ outcome: 'copied' })
  })
})

describe('isFolderInUse', () => {
  it('is false without a lock, and for one left behind', () => {
    mkdirSync(from)
    expect(isFolderInUse(from, process.platform)).toBe(false)
    writeFileSync(join(from, 'lockfile'), '')
    const fd = openSync(join(from, 'lockfile'), 'r')
    closeSync(fd)
    expect(isFolderInUse(from, 'win32')).toBe(false)
  })
})
