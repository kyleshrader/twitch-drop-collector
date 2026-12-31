import {
  MAX_SHEET_BYTES,
  type CampaignView,
  type CollectedDropView,
  type ItemView
} from '@tdc/ipc-contract'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { itemDrops, type ItemDrop } from './drops'
import { createItemViews, type ItemViews } from './item-views'
import { rust } from './rust'
import { matchItem } from './sources'

const NOW = Date.parse('2026-12-27T12:00:00Z')
const VIDEO = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom')])
const box = (name: string, video: string): string =>
  `<a href="" class="drop-box"><div class="drop-box-header"></div><video preload="auto" loop>
     <source src="${video}" type="video/mp4"><img src="x.jpg"></video>
     <span class="drop-type">${name}</span></a>`
const PAGE = rust.pages[0]!
const HAMMER = 'https://files.facepunch.com/errn/2026/December/Polar-Bear-Hammer.mp4'

const drop = (id: string, name: string, claimedAt = '2026-12-18T04:00:00Z'): CollectedDropView => ({
  id,
  name,
  rewards: [name],
  game: 'Rust',
  claimedAt
})

describe('Rust’s drops page', () => {
  it('lists each item with its video', () => {
    const html = `${box('Polar Bear Hammer', HAMMER)}<a class="drop-box">no video</a>`
    expect(rust.parse(html)).toEqual([{ name: 'Polar Bear Hammer', video: HAMMER }])
    expect(rust.parse('<html></html>')).toEqual([])
  })
})

describe('matching a drop to a listed item', () => {
  const items = [
    'Christmas Frozen Garage Door',
    'Snowstorm Door',
    'Team hJune',
    'Twitch Rivals Python',
    'Twitch Rivals Broadcast MP5'
  ].map((name) => ({ name, video: name }))

  it.each([
    ['Snowstorm Door', 'Snowstorm Door'],
    ['Frozen Garage Door', 'Christmas Frozen Garage Door'],
    ['Team hJune Turret', 'Team hJune'],
    ['Twitch Rivals MP5', 'Twitch Rivals Broadcast MP5']
  ])('%s is %s', (name, listed) => {
    expect(matchItem(name, items)?.name).toBe(listed)
  })

  it.each(['Door', 'Twitch Rivals', 'Team Picco AR'])('%s is none of them', (name) => {
    expect(matchItem(name, items)).toBeUndefined()
  })
})

describe('item views', () => {
  let dir: string
  let now: number
  let saved: unknown
  const fetch = vi.fn<(url: string) => Promise<Response>>()
  const noLog = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} }
  const create = (pages: readonly string[] = [PAGE]): ItemViews =>
    createItemViews({
      dir,
      sources: [{ ...rust, pages }],
      store: { read: async () => saved, write: async (data) => void (saved = data) },
      fetch: (url) => fetch(String(url)),
      clock: { now: () => new Date(now) },
      logger: { ...noLog, child: () => noLog } as never
    })
  const asked = (): string[] => fetch.mock.calls.map(([url]) => url)

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tdc-views-'))
    now = NOW
    saved = undefined
    fetch.mockReset()
    fetch.mockImplementation(async (url) =>
      url === PAGE
        ? new Response(box('Polar Bear Hammer', HAMMER))
        : new Response(new Uint8Array(VIDEO))
    )
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('saves a claimed item’s video from the page, once, and keeps it', async () => {
    const drops = [drop('d1', 'Polar Bear Hammer')]
    const views = create()
    await views.refresh(drops)
    await views.refresh(drops)
    expect(asked()).toEqual([PAGE, HAMMER])
    const url = views.attach(drops)[0]!.videoUrl!
    expect(url).toMatch(/^tdc-video:\/\/items\/[0-9a-f]{64}\.mp4$/)
    expect(await views.read(url.split('/').at(-1)!)).toEqual(VIDEO)

    // After a restart it's still there, without asking the site.
    const again = create()
    await again.load()
    await again.refresh(drops)
    expect(again.attach(drops)[0]!.videoUrl).toBe(url)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('finds Kick’s items on Kick’s own page', async () => {
    const bed = 'https://files.facepunch.com/errn/2026/December/Gift-Bed.mp4'
    const [, kick] = rust.pages
    fetch.mockImplementation(async (url) =>
      url === PAGE
        ? new Response(box('Polar Bear Hammer', HAMMER))
        : url === kick
          ? new Response(box('Gift Bed', bed))
          : new Response(new Uint8Array(VIDEO))
    )
    const drops = [drop('d1', 'Polar Bear Hammer'), drop('d2', 'Gift Bed')]
    const views = create(rust.pages)
    await views.refresh(drops)
    expect(asked()).toEqual([PAGE, kick, HAMMER, bed])
    expect(views.attach(drops).every((d) => d.videoUrl)).toBe(true)
  })

  it('knows the December 2026 team round without the page, but only for its own dates', async () => {
    const views = create()
    await views.refresh([drop('d1', 'Team Spinky AR', '2026-12-10T10:00:00Z')])
    expect(asked()).toEqual(['https://files.facepunch.com/lewis/2026/December/ak47-1.mp4'])
    now = Date.parse('2027-12-11T00:00:00Z')
    const later = drop('d2', 'Team Spinky AR', '2027-12-10T10:00:00Z')
    await views.refresh([later])
    expect(views.attach([later])[0]!.videoUrl).toBeUndefined()
  })

  it('contacts no site for other games, old claims, or drops with several rewards', async () => {
    await create().refresh([
      { ...drop('d1', 'Polar Bear Hammer'), game: 'Overwatch' },
      drop('d2', 'Polar Bear Hammer', '2026-10-01T00:00:00Z'),
      { ...drop('d3', 'Polar Bear Hammer'), rewards: ['A', 'B'] }
    ])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('looks a missing item up again only after a while, or when there’s a new claim', async () => {
    const views = create()
    const missing = drop('d1', 'Something Else')
    await views.refresh([missing])
    await views.refresh([missing])
    expect(asked()).toEqual([PAGE])
    await views.refresh([missing, drop('d2', 'Polar Bear Hammer')])
    expect(asked()).toEqual([PAGE, PAGE, HAMMER])
    now += 13 * 60 * 60 * 1000
    await views.refresh([missing])
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it.each([
    ['the page', PAGE],
    ['a video', HAMMER]
  ])('tries again within minutes when %s couldn’t be reached', async (_what, down) => {
    const drops = [
      drop('d1', 'Team Junin SAP', '2026-12-10T10:00:00Z'),
      drop('d2', 'Polar Bear Hammer')
    ]
    const online = fetch.getMockImplementation()!
    fetch.mockImplementation(async (url) => {
      if (url === down) throw new Error('net::ERR_INTERNET_DISCONNECTED')
      return online(url)
    })
    const views = create()
    await views.refresh(drops)
    expect(saved).toMatchObject({ views: { d1: expect.any(String) } })
    fetch.mockImplementation(online)
    await views.refresh(drops)
    expect(views.attach(drops)[1]!.videoUrl).toBeUndefined()
    now += 6 * 60 * 1000
    await views.refresh(drops)
    expect(views.attach(drops)[1]!.videoUrl).toBeDefined()
  })

  it.each([
    ['a video elsewhere', 'https://example.com/a.mp4', VIDEO],
    ['a file that is no video', HAMMER, Buffer.from('<html>not found</html>')]
  ])('refuses %s', async (_what, video, body) => {
    fetch.mockImplementation(async (url) =>
      url === PAGE
        ? new Response(box('Polar Bear Hammer', video))
        : new Response(new Uint8Array(body))
    )
    const views = create()
    const drops = [drop('d1', 'Polar Bear Hammer')]
    await views.refresh(drops)
    expect(views.attach(drops)[0]!.videoUrl).toBeUndefined()
    expect(asked()).not.toContain('https://example.com/a.mp4')
    expect(await readdir(dir)).toEqual([])
  })

  const PIC = 'https://static-cdn.example/hammer.png'
  const open = (id: string, name: string, imageUrl = PIC): ItemDrop => ({
    id,
    game: 'Rust',
    rewards: [name],
    imageUrl,
    startsAt: '2026-12-18T00:00:00Z'
  })
  const campaign = (game: string, id: string, state = 'active'): CampaignView =>
    ({
      id,
      game,
      state,
      drops: [{ ...open(id, 'Polar Bear Hammer'), claimed: false }]
    }) as unknown as CampaignView

  it('finds unclaimed drops of listed campaigns, but not of excluded games', async () => {
    const drops = itemDrops([
      {
        collected: [],
        campaigns: [campaign('Rust', 'a'), campaign('Rust', 'old', 'expired')],
        excluded: []
      },
      { collected: [], campaigns: [campaign('Rust', 'b')], excluded: ['RUST'] }
    ])
    expect(drops.map((d) => d.id)).toEqual(['a'])
    const views = create()
    await views.refresh(drops)
    await views.refresh(drops)
    expect(asked()).toEqual([PAGE, HAMMER])
    expect(views.lookup(drops)).toEqual([
      { imageUrl: PIC, videoUrl: expect.stringMatching(/^tdc-video:/) }
    ])
  })

  it('gives no clip to a picture that leads to two', async () => {
    const OTHER = 'https://files.facepunch.com/round/door.mp4'
    fetch.mockImplementation(async (url) =>
      url === PAGE
        ? new Response(box('Polar Bear Hammer', HAMMER) + box('Snowstorm Door', OTHER))
        : new Response(new Uint8Array(VIDEO))
    )
    const views = create()
    const drops = [open('a', 'Polar Bear Hammer'), open('b', 'Snowstorm Door')]
    await views.refresh(drops)
    expect(views.lookup(drops)).toEqual([])
    expect(views.lookup([drops[0]!])).toHaveLength(1)
  })

  it('keeps one sheet of each kind for a saved video, and refuses anything else', async () => {
    const drops = [open('a', 'Polar Bear Hammer')]
    const views = create()
    await views.refresh(drops)
    const file = views.lookup(drops)[0]!.videoUrl!.split('/').at(-1)!
    const webp = new Uint8Array(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))
    const sheet = { file, kind: 'tile' as const, seconds: 5, data: webp }
    const big = new Uint8Array(MAX_SHEET_BYTES + 1)
    big.set(webp)
    for (const bad of [
      { ...sheet, file: `${'0'.repeat(64)}.mp4` },
      { ...sheet, file: '../index.json' },
      { ...sheet, data: new Uint8Array(VIDEO) },
      { ...sheet, data: big }
    ]) {
      expect(await views.saveSheet(bad)).toBe(false)
    }
    expect((await readdir(dir)).sort()).toEqual([file])
    expect(await views.saveSheet(sheet)).toBe(true)
    expect(await views.saveSheet(sheet)).toBe(false)

    const again = create()
    await again.load()
    const [view] = again.lookup(drops)
    expect(view).toMatchObject({
      seconds: 5,
      tileUrl: expect.stringMatching(/\.tile\.webp$/)
    })
    expect(view!.cardUrl).toBeUndefined()
    expect(await again.read(view!.tileUrl!.split('/').at(-1)!)).toEqual(Buffer.from(webp))
  })

  it.each([
    ['is saved', new Response(new Uint8Array(VIDEO)), 'videoUrl'],
    ['can’t be had', new Response('', { status: 404 }), undefined]
  ])('says a clip is downloading until it %s', async (_what, answer, then) => {
    const drops = [{ ...drop('d1', 'Polar Bear Hammer'), imageUrl: 'https://pic/hammer.png' }]
    const views = create()
    const seen: ItemView[][] = []
    views.onChange(() => seen.push(views.lookup(drops)))
    fetch.mockImplementation(async (url) =>
      url === PAGE ? new Response(box('Polar Bear Hammer', HAMMER)) : answer
    )
    await views.refresh(drops)
    expect(seen[0]).toEqual([{ imageUrl: 'https://pic/hammer.png', downloading: true }])
    expect(seen).toHaveLength(2)
    const [after] = views.lookup(drops)
    expect(after && Object.keys(after).includes('videoUrl') ? 'videoUrl' : after).toBe(then)
  })

  it('reads only its own files', async () => {
    expect(await create().read('../settings.json')).toBeUndefined()
  })
})
