// The Library's text (the design's App-Library and App-Side). Curly apostrophes, US spelling.
import type { DateBucket } from '../format'
import type { Grouping } from './model'

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

const groupings: Record<Grouping, { menu: string; button: string; side: string }> = {
  priority: { menu: 'Priority group', button: 'Priority', side: 'By group' },
  ending: { menu: 'Ending soonest', button: 'Ending soonest', side: 'By end date' },
  linked: { menu: 'Linked', button: 'Linked', side: 'By link' },
  az: { menu: 'A to Z', button: 'A to Z', side: 'A to Z' },
  // Not drawn, kept from the app before.
  seen: { menu: 'Recently seen', button: 'Recently seen', side: 'By date seen' },
  claimed: { menu: 'Recently claimed', button: 'Recently claimed', side: 'By date claimed' }
}

const buckets: Record<DateBucket, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  thisWeek: 'This week',
  lastWeek: 'Last week',
  thisMonth: 'This month',
  lastMonth: 'Last month',
  older: 'Older'
}

export const strings = {
  home: 'Home',
  sidebar: 'Games',
  search: 'Search games',
  searchAll: 'Search your library, Twitch and Kick',
  filterRunning: 'Running now',
  filterReceived: 'With drops received',
  filterNotLinked: 'Not linked',

  show: 'Show',
  games: 'Games',
  drops: 'Drops',
  platform: 'Platform',
  both: 'Both',
  groupBy: 'Group by',
  groupButton: (name: string): string => `Group: ${name}`,
  groupings,
  view: 'View',
  views: { covers: 'Covers', small: 'Small covers', list: 'List' },
  addGames: 'Add games',
  searchPlatforms: 'Search Twitch and Kick',
  importSteam: 'Import from Steam',
  priorityGroups: 'Priority groups',

  buckets,
  never: 'Never claimed',
  next24: 'Next 24 hours',
  thisWeek: 'This week',
  later: 'Later',
  nothingRunningHeading: 'Nothing running',
  notLinked: 'Not linked',
  linked: 'Linked',
  allGames: 'All games',
  gameCount: (n: number): string => plural(n, 'game', 'games'),

  endsIn: (time: string): string => `Ends in ${time}`,
  nothingRunning: 'Nothing running',

  inLibrary: 'In your library',
  onBoth: 'On Twitch and Kick',
  onPlatformMark: (platform: string): string => `On ${platform}`,
  add: 'Add',
  addTo: 'Add to',
  addLabel: (game: string): string => `Add ${game}`,

  columns: {
    game: 'Game',
    group: 'Group',
    campaigns: 'Campaigns',
    running: 'Running now',
    endsIn: 'Ends in',
    drops: 'Drops',
    watched: 'Watched'
  },

  collecting: 'Collecting',
  wontFinish: 'Won’t finish',
  upNext: 'Up next',
  paused: 'Paused',
  cardDrops: (claimed: number, total: number): string =>
    `${claimed} of ${total} ${total === 1 ? 'drop' : 'drops'}`,
  starts: (time: string): string => `Starts ${time}`,
  ends: (time: string): string => `Ends ${time}`,

  searchDrops: 'Search drops',
  sort: 'Sort',
  byDate: 'Date',
  byGame: 'Game',
  thisMonth: 'This month',
  noDate: 'No date',
  dropCount: (n: number): string => plural(n, 'drop', 'drops'),
  times: (n: number): string => `Claimed ${n} times`,
  today: 'Today',
  yesterday: 'Yesterday',
  close: 'Close',
  videoOf: (name: string): string => `Video of ${name}`,

  // Plain lines where the page would otherwise be blank; the designer is drawing these.
  loading: 'Loading…',
  noGames: 'No games yet.',
  noGamesMatch: 'No games match.',
  searching: 'Searching Twitch and Kick…',
  searchFailed: (platforms: string[]): string => `Couldn’t search ${platforms.join(' or ')}.`,
  noDrops: 'No drops received yet.',
  noDropsMatch: 'No drops match.'
}
