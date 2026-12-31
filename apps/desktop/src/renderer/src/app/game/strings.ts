// The game page's text (the design's App-Game and App-Campaign). Curly apostrophes, US spelling.
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export const strings = {
  seen: (seen: number, running: number): string =>
    `${plural(seen, 'campaign', 'campaigns')} seen, ${running} running now`,
  noCampaignsYet: 'No campaigns yet',
  priorityGroup: 'Priority group',
  groupLabel: (name: string): string => `Priority group, ${name}`,
  newGroup: 'New group',
  numberedGroup: (n: number): string => `New group ${n}`,
  showInGroups: 'Show in Priority groups',
  nextDrop: 'Next drop',
  timeWatched: 'Time watched',
  dropsReceived: 'Drops received',

  collectLabel: (game: string, platform: string): string => `Collect ${game} on ${platform}`,
  switchTip: (platform: string, on: boolean): string =>
    `Collecting on ${platform} is ${on ? 'on' : 'off'}. Click to turn it ${on ? 'off' : 'on'}`,
  noDropsYet: 'No drops yet',
  linked: 'Linked',
  linkAccount: 'Link account',
  linkTip: 'Opens the game’s website in your browser',
  checking: 'Checking the link…',

  show: 'Show',
  campaigns: 'Campaigns',
  received: (n: number): string => `Drops received (${n})`,
  platform: 'Platform',
  both: 'Both',
  view: 'View',
  list: 'List',
  cards: 'Cards',

  state: {
    collecting: 'Collecting',
    paused: 'Paused',
    expired: 'Session expired',
    upNext: 'Up next',
    wontFinish: 'Won’t finish',
    waiting: 'Waiting',
    upcoming: 'Upcoming',
    cantStart: 'Can’t start',
    linkToClaim: 'Link to claim',
    notCollected: 'Not collected'
  },
  why: {
    watching: (channel: string): string => `Watching ${channel}`,
    starts: (time: string): string => `Starts ${time}`,
    endsAfter: (time: string): string => `Ends ${time} after it starts`,
    endsBefore: 'Ends before its turn',
    noChannel: 'No channel that counts is live',
    stuck: 'Watching doesn’t count until you link',
    linkBy: (time: string): string => `Link by ${time}`,
    skipped: 'You skipped it',
    excluded: (game: string): string => `${game} is excluded`,
    platformOff: (platform: string, game: string): string =>
      `Collecting on ${platform} is off for ${game}`,
    unlinkedOff: 'Unlinked games are off',
    notSetOff: 'Not set games are off',
    badgesOff: 'Badge and emote campaigns are off',
    cantFinish: 'Can’t finish before it ends',
    never: 'You chose never to link it'
  },
  fix: {
    link: 'Link account',
    linkOwed: 'Link account',
    includeAgain: 'Include again',
    include: 'Include',
    turnOn: (platform: string): string => `Turn on ${platform}`,
    settings: 'Settings',
    askAgain: 'Ask again'
  },
  collectNow: 'Collect now',
  couldntStart: (campaign: string): string => `Couldn’t start ${campaign}`,
  collectNowTip: (platform: string): string =>
    `Collects this before everything else on ${platform}`,
  change: 'Change',
  changeChannel: 'Change channel',
  watchChannel: 'Watch a channel',

  unlinked: 'Not linked',
  unlinkedTip: 'Not linked. You can claim the drops after you link your account',

  completed: 'Completed',
  missed: 'Missed',
  dropCount: (claimed: number, total: number): string =>
    `${claimed} of ${total} ${total === 1 ? 'drop' : 'drops'}`,
  earlier: 'Earlier',
  campaignCount: (n: number): string => plural(n, 'campaign', 'campaigns'),

  claimed: 'Claimed',
  left: (time: string): string => `${time} left`,
  due: (time: string): string => `Due ${time}`,

  turn: 'Drag to turn',
  getting: 'Getting the 3D view…',
  close: 'Close',
  videoOf: (name: string): string => `${name}, turning`,

  notFound: 'This game isn’t in your library.',
  loading: 'Loading…',
  noCampaigns: 'No campaigns yet. When Twitch or Kick has one, the app collects it',
  noDrops: 'No drops yet. The ones you claim show up here'
}
