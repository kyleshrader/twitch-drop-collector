import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_ID, APP_NAME, APP_SLUG, REPO_URL } from './identity'

const root = join(import.meta.dirname, '../..')
const read = (file: string): string => readFileSync(join(root, file), 'utf8')

describe('app identity', () => {
  it('matches the build configuration', () => {
    const builder = read('electron-builder.yml')
    expect(builder).toContain(`appId: ${APP_ID}\n`)
    expect(builder).toContain(`productName: ${APP_NAME}\n`)
    expect(builder).toContain(`  name: ${APP_SLUG}\n`)
    expect(builder.match(/executableName: (.*)/g)).toEqual([
      `executableName: ${APP_SLUG}`,
      `executableName: ${APP_SLUG}`
    ])
    expect(REPO_URL).toBe(`https://github.com/kyleshrader/${/repo: (.*)/.exec(builder)?.[1]}`)
    expect(JSON.parse(read('package.json'))).toMatchObject({
      productName: APP_NAME,
      homepage: REPO_URL
    })
  })

  it('keeps the installer GUID of the versions it replaces', () => {
    // electron-builder made it from the old app ID. With another one, the installer would add a
    // second app instead of replacing the old one.
    expect(read('electron-builder.yml')).toContain('guid: 67a0da3d-a18c-51e0-9aeb-8a5216d44af6\n')
  })
})
