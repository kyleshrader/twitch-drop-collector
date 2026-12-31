// The made-up account behind the trailer and the screenshots: priority groups, campaigns on Twitch
// and Kick, and six weeks of history. Only the games and their box art are real; every campaign,
// reward, channel and date here is invented, and the same on every run.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MIGRATIONS } from '../../packages/storage/src/migrations'
import type { MockKickCampaign } from '../tests/mock-kick'
import { campaignDetails, type MockTwitch } from '../tests/mock-twitch'

const HOUR = 3_600_000
const DAY = 24 * HOUR

interface Game {
  name: string
  id: string
  slug: string
  art: string
}
const game = (name: string, id: string, slug: string, igdb = true): Game => ({
  name,
  id,
  slug,
  art: `https://static-cdn.jtvnw.net/ttv-boxart/${id}${igdb ? '_IGDB' : ''}`
})
const GAMES = [
  game('Rust', '263490', 'rust'),
  game('Black Desert', '386821', 'black-desert'),
  game('ARC Raiders', '464339927', 'arc-raiders', false),
  game('Overwatch', '515025', 'overwatch-2', false),
  game('THE FINALS', '1910103699', 'the-finals'),
  game('Marvel Rivals', '1264310518', 'marvel-rivals'),
  game('World of Warcraft', '18122', 'world-of-warcraft', false),
  game('Sea of Thieves', '490377', 'sea-of-thieves', false),
  game('Albion Online', '417528', 'albion-online'),
  game('EVE Online', '13263', 'eve-online', false),
  game('Palia', '982017546', 'palia'),
  game('VALORANT', '516575', 'valorant', false),
  game('Hunt: Showdown 1896', '500188', 'hunt-showdown'),
  game('Warframe', '66170', 'warframe'),
  game('Eternal Return', '512864', 'eternal-return'),
  game('Dead by Daylight', '491487', 'dead-by-daylight', false),
  game('League of Legends', '21779', 'league-of-legends', false),
  game('Once Human', '1441208453', 'once-human'),
  game('Enshrouded', '737987407', 'enshrouded'),
  game('Genshin Impact', '513181', 'genshin-impact'),
  game('Delta Force', '1282866981', 'delta-force-hawk-ops'),
  game('Rainbow Six Siege', '460630', 'tom-clancys-rainbow-six-siege', false),
  game('Escape from Tarkov', '491931', 'escape-from-tarkov'),
  game('Apex Legends', '511224', 'apex-legends', false),
  game('ELDEN RING', '512953', 'elden-ring'),
  game('Infinity Nikki', '2014795392', 'infinity-nikki'),
  game('FINAL FANTASY XIV ONLINE', '24241', 'final-fantasy-xiv-online'),
  game('World of Tanks', '27546', 'world-of-tanks'),
  game('War Thunder', '66366', 'war-thunder'),
  game('SMITE 2', '2094865572', 'smite-2', false)
] as const
const byName = new Map(GAMES.map((g) => [g.name, g]))
const find = (name: string): Game => byName.get(name)!

const GROUPS = [
  {
    id: 'must-have',
    name: 'Must have',
    games: ['Rust', 'Black Desert', 'ARC Raiders', 'Overwatch', 'THE FINALS', 'Marvel Rivals']
  },
  {
    id: 'when-theres-time',
    name: 'When there’s time',
    games: [
      'Sea of Thieves',
      'World of Warcraft',
      'Albion Online',
      'EVE Online',
      'Palia',
      'VALORANT',
      'Hunt: Showdown 1896',
      'Warframe'
    ]
  }
]
const EXCLUDED = ['World of Tanks', 'War Thunder', 'SMITE 2']

/** The active campaigns beside the mocks' own: name, days left, and drops (name, minutes). */
type Demo = [game: string, campaign: string, daysLeft: number, drops: [string, number][]]
const TWITCH: Demo[] = [
  ['ARC Raiders', 'Topside Supply Run', 5, [['Raider Backpack', 60], ['Weathered Jacket', 120], ['Scrap Charm', 180]]], // prettier-ignore
  [
    'THE FINALS',
    'Season Showdown',
    9,
    [
      ['Neon Card', 60],
      ['Podium Emote', 120]
    ]
  ],
  ['Marvel Rivals', 'Heroes’ Week', 12, [['Team Spray', 30], ['Gallery Card', 90], ['Hero Costume', 240]]], // prettier-ignore
  [
    'Sea of Thieves',
    'Golden Voyage',
    3,
    [
      ['Golden Hull', 30],
      ['Golden Sails', 60]
    ]
  ],
  ['World of Warcraft', 'Harvest Festival', 16, [['Festival Pet', 240]]],
  [
    'Albion Online',
    'Guild Season',
    8,
    [
      ['Adventurer’s Chest', 120],
      ['Rider’s Cape', 240]
    ]
  ],
  [
    'EVE Online',
    'Capsuleer Days',
    14,
    [
      ['Hull Skin', 60],
      ['Booster Pack', 120]
    ]
  ],
  [
    'Palia',
    'Cozy Harvest',
    11,
    [
      ['Garden Lantern', 60],
      ['Harvest Rug', 120]
    ]
  ],
  [
    'VALORANT',
    'Champions Watch Party',
    6,
    [
      ['Player Title', 60],
      ['Event Spray', 120]
    ]
  ],
  [
    'Hunt: Showdown 1896',
    'Bayou Nights',
    10,
    [
      ['Hunter Charm', 60],
      ['Lantern Skin', 180]
    ]
  ],
  ['Eternal Return', 'Lumia Festival', 7, [['Festival Box', 60]]],
  [
    'Dead by Daylight',
    'Fog Season',
    13,
    [
      ['Bloodpoints', 60],
      ['Survivor Charm', 120]
    ]
  ],
  ['League of Legends', 'Rift Rivals', 18, [['Mystery Icon', 60]]],
  ['Once Human', 'Wasteland Weekend', 4, [['Camp Crate', 120]]],
  [
    'Enshrouded',
    'Flameborn Week',
    9,
    [
      ['Flame Banner', 60],
      ['Hearth Set', 180]
    ]
  ],
  ['Genshin Impact', 'Windrise Picnic', 15, [['Picnic Bundle', 60]]],
  [
    'Delta Force',
    'Operation Overlook',
    8,
    [
      ['Operator Card', 60],
      ['Weapon Skin', 180]
    ]
  ],
  [
    'Rainbow Six Siege',
    'Pro Circuit',
    5,
    [
      ['Circuit Pack', 60],
      ['Circuit Charm', 120]
    ]
  ]
]
const KICK: Demo[] = [
  [
    'Warframe',
    'Tenno Reinforcements',
    9,
    [
      ['Syandana', 60],
      ['Forma', 120]
    ]
  ],
  ['Sea of Thieves', 'Kick Captain’s Set', 6, [['Captain’s Flag', 60]]],
  [
    'Marvel Rivals',
    'Rivals on Kick',
    12,
    [
      ['Kick Nameplate', 60],
      ['Victory Emote', 120]
    ]
  ],
  ['Delta Force', 'Green Zone', 8, [['Green Zone Skin', 120]]],
  [
    'Apex Legends',
    'Arena Nights',
    10,
    [
      ['Arena Pack', 60],
      ['Arena Charm', 120]
    ]
  ],
  ['Escape from Tarkov', 'Scav Supply', 7, [['Supply Case', 180]]]
]

/** The fixtures' active Black Desert campaign, the one being watched. */
const MINING_CAMPAIGN = '45fb9af0-8fdf-461a-8c5f-026aa0df336a'
const uuid = (kind: number, n: number, part = 0): string =>
  `${String(kind).padStart(8, '0')}-${String(n).padStart(4, '0')}-4000-8000-${String(part).padStart(12, '0')}`
const inDays = (days: number): string => new Date(Date.now() + days * DAY).toISOString()

/** When an active campaign started: two weeks before its end, or a few days ago, each apart. */
const startOf = (days: number, i: number): string =>
  inDays(Math.min(days - 14, -1.2 - ((i * 1.37) % 6)))

export const KICK_CAMPAIGNS: readonly MockKickCampaign[] = KICK.map(
  ([name, campaign, days, drops], i) => ({
    id: `DEMO${i}`,
    name: campaign,
    status: 'active',
    starts_at: startOf(days, i),
    ends_at: inDays(days),
    category: {
      id: 7000 + i,
      name,
      slug: find(name).slug,
      image_url: `${find(name).art}-285x380.jpg`
    },
    channels: [],
    rewards: drops.map(([drop, minutes], k) => ({
      id: `DEMO${i}-${k}`,
      name: drop,
      image_url: `${find(name).art}-144x192.jpg`,
      required_units: minutes,
      in_app_reward_type: 'none'
    }))
  })
)

/** Adds the demo campaigns to the mock Twitch, shaped like the fixtures' one for Black Desert. */
export function addTwitchCampaigns(twitch: MockTwitch): void {
  /* eslint-disable @typescript-eslint/no-explicit-any -- the fixtures are untyped GraphQL answers */
  const KEPT = new Set(['Black Desert', 'Overwatch'])
  let base: any
  // The fixtures' Black Desert campaign ends within hours; give it the better part of a week, so
  // nothing on screen warns that it won't finish.
  const later = inDays(6)
  const extend = (c: any): void => {
    c.endAt = later
    for (const drop of c.timeBasedDrops ?? []) drop.endAt = later
  }
  twitch.adjust = (operation, variables, data: any) => {
    if (operation === 'Inventory') {
      const { inventory } = data.currentUser
      inventory.dropCampaignsInProgress = inventory.dropCampaignsInProgress.filter((c: any) =>
        KEPT.has(c.game.name)
      )
      inventory.gameEventDrops = []
      return data
    }
    if (operation === 'ViewerDropsDashboard') {
      const { currentUser } = data
      const kept = currentUser.dropCampaigns.filter((c: any) => KEPT.has(c.game.displayName))
      for (const c of kept) if (c.game.displayName === 'Black Desert') extend(c)
      base ??= kept.find((c: any) => c.status === 'ACTIVE')
      currentUser.dropCampaigns = [
        ...kept.filter((c: any) => c.status === 'ACTIVE'),
        ...TWITCH.map(([name, campaign, days], i) => ({
          ...base,
          id: uuid(1, i),
          name: campaign,
          startAt: startOf(days, i),
          endAt: inDays(days),
          game: {
            ...base.game,
            id: find(name).id,
            displayName: name,
            boxArtURL: `${find(name).art}-120x160.jpg`
          }
        }))
      ]
      return data
    }
    if (operation === 'DropCampaignDetails') {
      const i = TWITCH.findIndex((_, n) => uuid(1, n) === variables['dropID'])
      if (i < 0) {
        const mine = data.user?.dropCampaign
        if (mine?.id !== MINING_CAMPAIGN) return data
        const copy = structuredClone(data)
        extend(copy.user.dropCampaign)
        return copy
      }
      const [name, campaign, days, drops] = TWITCH[i]!
      const copy = structuredClone(campaignDetails(base.id)) as any
      const c = copy.user.dropCampaign
      const [drop] = c.timeBasedDrops
      Object.assign(c, {
        id: uuid(1, i),
        name: campaign,
        startAt: startOf(days, i),
        endAt: inDays(days),
        game: { ...c.game, id: find(name).id, slug: find(name).slug, displayName: name }
      })
      c.timeBasedDrops = drops.map(([title, minutes], k) => {
        const next = structuredClone(drop)
        next.benefitEdges = next.benefitEdges.slice(0, 1)
        Object.assign(next.benefitEdges[0].benefit, {
          id: uuid(2, i, k),
          name: title,
          imageAssetURL: `${find(name).art}-144x192.jpg`
        })
        return {
          ...next,
          id: uuid(3, i, k),
          name: title,
          requiredMinutesWatched: minutes,
          startAt: c.startAt,
          endAt: c.endAt
        }
      })
      return copy
    }
    return data
  }
  /* eslint-enable @typescript-eslint/no-explicit-any */
}

/** Past campaigns: game, name, days since it ended, days it ran, drops, how many were claimed. */
type Past = [string, string, number, number, [string, number][], number]
const PAST: Record<'twitch' | 'kick', Past[]> = {
  twitch: [
    ['ARC Raiders', 'First Expedition', 1, 6, [['Expedition Patch', 60], ['Desert Goggles', 120], ['Raider Poncho', 180]], 3], // prettier-ignore
    [
      'THE FINALS',
      'Vaiiya Weekend',
      2,
      3,
      [
        ['Vaiiya Sticker', 60],
        ['Cashout Emote', 120]
      ],
      2
    ],
    [
      'Palia',
      'Lantern Festival',
      3,
      7,
      [
        ['Paper Lantern', 60],
        ['Lantern Arch', 120]
      ],
      2
    ],
    ['Sea of Thieves', 'Shrouded Isles', 5, 7, [['Shrouded Hull', 30], ['Shrouded Sails', 60], ['Shrouded Flag', 90]], 3], // prettier-ignore
    ['Overwatch', 'Community Cup', 7, 9, [['Cup Spray', 60], ['Cup Icon', 120], ['Loot Box', 240]], 3], // prettier-ignore
    ['World of Tanks', 'Steel Parade', 8, 6, [['Parade Decal', 60]], 0],
    [
      'EVE Online',
      'Winter Nexus',
      10,
      10,
      [
        ['Snowball Launcher', 60],
        ['Nexus Skin', 180]
      ],
      2
    ],
    ['Black Desert', 'Land of the Morning', 12, 8, [['Morning Bundle', 60], ['Valks’ Cry', 120], ['Artisan’s Memory', 180]], 3], // prettier-ignore
    [
      'Albion Online',
      'Rites of Spring',
      15,
      9,
      [
        ['Spring Chest', 120],
        ['Spring Mount', 240]
      ],
      1
    ],
    ['VALORANT', 'Masters Final', 17, 2, [['Masters Card', 60]], 1],
    ['World of Warcraft', 'Timewalkers', 20, 14, [['Timely Buzzbee', 240]], 1],
    ['Marvel Rivals', 'Galactic Tournament', 23, 7, [['Tournament Spray', 60], ['Tournament Emote', 120]], 2], // prettier-ignore
    ['Hunt: Showdown 1896', 'Desolation’s Wake', 26, 8, [['Wake Charm', 60], ['Wake Knife', 180]], 2], // prettier-ignore
    ['Dead by Daylight', 'Blood Moon', 29, 6, [['Moon Charm', 60]], 0],
    [
      'Warframe',
      'TennoCon Relay',
      32,
      3,
      [
        ['Relay Sigil', 30],
        ['Relay Scarf', 60]
      ],
      2
    ],
    [
      'Eternal Return',
      'Masters League',
      36,
      7,
      [
        ['League Box', 60],
        ['League Emote', 120]
      ],
      2
    ]
  ],
  kick: [
    ['Rust', 'Trust in Rust', 1, 7, [['Creator Door', 60], ['Creator Rifle', 120], ['Creator Box', 180]], 3], // prettier-ignore
    [
      'Delta Force',
      'Kick Off',
      4,
      5,
      [
        ['Kick Off Charm', 60],
        ['Kick Off Skin', 120]
      ],
      2
    ],
    ['Marvel Rivals', 'Kick Clash', 6, 6, [['Clash Nameplate', 60]], 1],
    [
      'Apex Legends',
      'Kick Royale',
      9,
      4,
      [
        ['Royale Pack', 60],
        ['Royale Charm', 120]
      ],
      0
    ],
    ['Rust', 'Kick Team Battle', 13, 7, [['Team Hoodie', 60], ['Team Pants', 120], ['Team Mask', 240]], 3], // prettier-ignore
    [
      'Escape from Tarkov',
      'Arena Drops',
      19,
      5,
      [
        ['Arena Case', 120],
        ['Arena Patch', 180]
      ],
      2
    ],
    [
      'Warframe',
      'Kick Alliance',
      25,
      7,
      [
        ['Alliance Glyph', 60],
        ['Alliance Booster', 120]
      ],
      2
    ],
    [
      'Rust',
      'Base Builders',
      31,
      7,
      [
        ['Builder Hammer', 60],
        ['Builder Vest', 120]
      ],
      2
    ]
  ]
}
const CHANNELS = {
  twitch: ['NightOwlPlays', 'PixelHarbor', 'LofiQuest', 'EmberFox', 'QuietRaid'],
  kick: ['RustyKick', 'GreenRoom', 'LateShift', 'SaltyPine']
}

/** Fills one platform's database: past campaigns, the watching and claims in them, and events. */
function fillDatabase(file: string, platform: 'twitch' | 'kick'): void {
  const db = new DatabaseSync(file)
  for (const migration of MIGRATIONS) db.exec(migration)
  db.exec(`PRAGMA user_version = ${MIGRATIONS.length}`)
  const run = (sql: string, ...values: (string | number | null)[]): void => {
    db.prepare(sql).run(...values)
  }
  const now = Date.now()
  /** A day ago, at an hour of the evening, so nothing lands in the night or the future. */
  const evening = (daysAgo: number, hour: number): number => {
    const at = new Date(now - daysAgo * DAY)
    at.setHours(0, 0, 0, 0)
    return at.getTime() + hour * HOUR
  }
  for (const g of GAMES) {
    run(
      'INSERT INTO games (name, game_id, slug, box_art_url, checked_at) VALUES (?, ?, ?, ?, ?)',
      g.name,
      g.id,
      g.slug,
      `${g.art}.jpg`,
      now
    )
  }
  // The active campaigns turned up over the past days, not all at once when the app starts.
  const active =
    platform === 'twitch'
      ? [
          { id: MINING_CAMPAIGN, name: 'Black Desert', campaign: 'AOS Drops Day 9' },
          ...TWITCH.map(([name, campaign], i) => ({ id: uuid(1, i), name, campaign }))
        ]
      : [
          { id: 'KRUST', name: 'Rust', campaign: 'Rustmas on Kick' },
          ...KICK.map(([name, campaign], i) => ({ id: `DEMO${i}`, name, campaign }))
        ]
  active.forEach(({ id, name, campaign }, i) =>
    run(
      `INSERT INTO campaigns_seen (campaign_id, game_id, game_name, campaign_name, first_seen_at)
       VALUES (?, ?, ?, ?, ?)`,
      id,
      find(name).id,
      name,
      campaign,
      evening(1 + ((i * 3) % 13), 9 + ((i * 5) % 9)) + i * 7 * 60_000
    )
  )
  PAST[platform].forEach(([name, campaign, ended, length, drops, claimed], i) => {
    const id = platform === 'twitch' ? uuid(4, i) : `PAST${i}`
    const ends = evening(ended, 23.5)
    const starts = ends - length * DAY
    run(
      `INSERT INTO campaigns_seen (campaign_id, game_id, game_name, campaign_name, first_seen_at,
         starts_at, ends_at, drops_total, drops_claimed, earnable, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      id,
      find(name).id,
      name,
      campaign,
      starts + 20 * 60_000,
      starts,
      ends,
      drops.length,
      claimed,
      ends - HOUR
    )
    if (claimed === 0) return
    // One evening's watching: each drop is claimed when its minutes are reached.
    const day = ended + Math.min(1, length - 1)
    // The two platforms run side by side, but never to the same minute.
    const start =
      evening(day, 17 + ((i * 7) % 11) / 5) + (i * 13 + (platform === 'kick' ? 38 : 9)) * 60_000
    const channels = CHANNELS[platform]
    const channel = channels[i % channels.length]!
    const minutes = drops[claimed - 1]![1]
    run(
      `INSERT INTO watch_sessions
         (channel_login, channel_name, game_name, campaign_id, campaign_name, started_at, ended_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      channel.toLowerCase(),
      channel,
      name,
      id,
      campaign,
      start,
      start + (minutes + 2) * 60_000
    )
    drops.slice(0, claimed).forEach(([drop, at], k) =>
      run(
        `INSERT INTO claims (drop_id, campaign_id, game_name, drop_name, rewards, claimed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        platform === 'twitch' ? uuid(5, i, k) : `PAST${i}-${k}`,
        id,
        name,
        drop,
        JSON.stringify([drop]),
        start + (at + 1) * 60_000 + k * 7000
      )
    )
  })
  run(
    'INSERT INTO events (kind, at, data) VALUES (?, ?, ?)',
    'version',
    evening(44, 12),
    JSON.stringify({ version: '1.0.0' })
  )
  db.close()
}

/** Writes the demo account's user data folder: settings and both histories, no sessions. */
export function writeDemoData(dir: string, theme: 'dark' | 'light'): void {
  mkdirSync(dir, { recursive: true })
  fillDatabase(join(dir, 'tdc.db'), 'twitch')
  fillDatabase(join(dir, 'kick.db'), 'kick')
  writeFileSync(
    join(dir, 'settings.json'),
    JSON.stringify({
      version: 3,
      settings: {
        general: { theme, trayNotifications: false, askBeforeQuit: false },
        lists: { groups: GROUPS, exclude: EXCLUDED, added: [], skipOn: [] },
        internal: { dataMigration: 1, notesSeen: '1.0.0' }
      }
    })
  )
}
