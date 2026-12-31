// The game page's text (the design's App-Game). Curly apostrophes, US spelling.
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export const strings = {
  seen: (seen: number, running: number): string =>
    `${plural(seen, 'campaign', 'campaigns')} seen, ${running} running now`,
  priorityGroup: 'Priority group',
  groupLabel: (name: string): string => `Priority group, ${name}`,
  newGroup: 'New group',
  numberedGroup: (n: number): string => `New group ${n}`,
  showInGroups: 'Show in Priority groups',
  nextDrop: 'Next drop',
  timeWatched: 'Time watched',
  dropsReceived: 'Drops received',
  accounts: 'Accounts',
  account: {
    linked: 'Linked',
    notLinked: 'Not linked',
    unknown: 'Unknown',
    notNeeded: 'Not needed'
  },
  dropsPage: (game: string): string => `${game} drops page`,

  show: 'Show',
  campaigns: 'Campaigns',
  received: (n: number): string => `Drops received (${n})`,
  platform: 'Platform',
  both: 'Both',
  view: 'View',
  list: 'List',
  cards: 'Cards',

  collecting: 'Collecting',
  paused: 'Paused',
  wontFinish: 'Won’t finish',
  upNext: (time: string): string => `Up next, ${time}`,
  starts: (time: string): string => `Starts ${time}`,
  notLinked: 'Not linked',
  completed: 'Completed',
  missed: 'Missed',
  dropCount: (claimed: number, total: number): string =>
    `${claimed} of ${total} ${total === 1 ? 'drop' : 'drops'}`,
  earlier: 'Earlier',
  campaignCount: (n: number): string => plural(n, 'campaign', 'campaigns'),

  claimed: 'Claimed',
  left: (time: string): string => `${time} left`,
  due: (time: string): string => `Due ${time}`,

  // Plain lines where the page would otherwise be blank; the designer is drawing these.
  notFound: 'This game isn’t in your library.',
  loading: 'Loading…',
  noCampaigns: 'No campaigns running or coming up.',
  noDrops: 'No drops received from this game yet.'
}
