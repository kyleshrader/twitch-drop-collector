// The new UI's text, in one place. Curly apostrophes, US spelling, "collecting".
import { hoursMinutes } from './format'

export const strings = {
  brand: 'Stream Drop Collector',

  nav: { label: 'Main', library: 'Library', drops: 'Drops', history: 'History' },

  menu: {
    open: 'Accounts and app menu',
    signedOut: 'Signed out',
    dropsPage: 'Drops page',
    inventory: 'Inventory',
    signOut: 'Sign out',
    signOutOfPlatform: (platform: string): string => `Sign out of ${platform}`,
    signIn: (platform: string): string => `Sign in to ${platform}`,
    platformDropsPage: (platform: string): string => `${platform} drops page`,
    platformInventory: (platform: string): string => `${platform} inventory`,
    settings: 'Settings',
    groups: 'Priority groups',
    notes: 'What’s new',
    quit: 'Quit'
  },

  account: {
    button: (platform: string, name: string): string => `${platform} account, ${name}`,
    watching: 'Watching',
    session: 'Session',
    valid: 'Valid',
    unverified: 'Not checked',
    lastSync: 'Last sync',
    drops: 'Drops this month'
  },

  notices: {
    title: 'Notifications',
    button: (n: number): string => (n === 0 ? 'Notifications' : `Notifications, ${n} new`),
    clearAll: 'Clear all',
    wontFinish: (game: string): string => `${game} won’t finish in time`,
    wontFinishDetail: (need: number, endsAfterStart: number): string =>
      `Needs ${hoursMinutes(need)}, ends ${hoursMinutes(endsAfterStart)} after it starts`,
    moveAbove: (game: string): string => `Move above ${game}`,
    claimFailed: (drop: string): string => `Couldn’t claim ${drop}`,
    tryAgain: 'Try again',
    newGame: (game: string): string => `New game, ${game}`,
    starts: (campaign: string, when: string): string => `${campaign} starts ${when}`,
    addToGroup: 'Add to a group',
    exclude: 'Exclude'
  },

  now: {
    label: 'Collecting now',
    watching: 'Watching',
    lastWatched: 'Last watched',
    viewers: (n: string): string => `${n} viewers`,
    paused: 'Paused',
    pause: (platform: string): string => `Pause ${platform}`,
    resume: (platform: string): string => `Resume ${platform}`,
    loading: 'Loading your campaigns…',
    nothing: (platform: string): string => `Nothing to collect on ${platform}`
  },

  channel: {
    change: 'Change',
    changeFor: (platform: string): string => `Change ${platform} channel`,
    heading: 'Change channel',
    letAppChoose: 'Let the app choose',
    watchOn: (platform: string): string => `Watch on ${platform}`
  },

  drops: {
    current: 'Current',
    pause: 'Pause',
    resume: 'Resume',
    paused: 'Paused',
    claimed: 'Claimed',
    left: (time: string): string => `${time} left`,
    due: (when: string): string => `Due ${when}`,
    campaignEnds: (campaign: string, time: string): string => `${campaign}, ends in ${time}`,
    blockTitle: (game: string, campaign: string, from: string, to: string): string =>
      `${game}, ${campaign}, ${from} to ${to}`,
    wontFinish: 'won’t finish',
    tally: (claimed: number, of: number): string => `${claimed} of ${of}`,
    range: 'Time range',
    hours: (n: number): string => `${n} hours`,
    day: '24 hours',
    week: 'Week',
    miniPlayer: 'Mini player',
    nextIs: (next: string): string => `Next is ${next}`,
    linkAccounts: (n: number): string => (n === 1 ? 'Link 1 account' : `Link ${n} accounts`),
    upNext: 'Up next',
    notLinkedCount: (n: number): string => `${n} not linked`,
    platform: 'Platform',
    both: 'Both',
    groupBy: 'Group by',
    game: 'Game',
    campaign: 'Campaign',
    sortLabel: 'Sort Up next',
    sort: 'Sort',
    sortBy: (sort: string): string => `Sort: ${sort}`,
    sortMixed: 'Mixed',
    sorts: {
      priority: 'Priority',
      ending: 'Ending soonest',
      spare: 'Least time to spare',
      custom: 'Custom'
    },
    reset: (sort: string): string => `Reset to ${sort}`,
    linkedFirst: 'Linked games first',
    newInCustom: 'New campaigns in a custom order',
    newInCustomOptions: { byTimeRemaining: 'By time remaining', end: 'At the bottom' },
    editGroups: 'Edit priority groups',
    excludedToggle: (shown: boolean, n: number): string =>
      `${shown ? 'Hide' : 'Show'} excluded (${n})`,
    excludedShort: (shown: boolean, n: number): string => `${shown ? 'Hide' : 'Excluded'} (${n})`,
    drag: 'Drag to reorder',
    linked: 'Linked',
    openRow: (campaign: string, channels: string): string => `${campaign}, ${channels}`,
    anyChannel: 'Any channel',
    onlyOne: (name: string): string => `Only ${name}`,
    onlyCount: (n: number): string => `Only ${n} channels`,
    onlyAndMore: (name: string, more: number): string => `Only ${name} and ${more} more`,
    needs: (time: string): string => `Needs ${time}`,
    endsIn: (time: string): string => `Ends in ${time}`,
    collect: 'Collect now',
    collectCampaign: (campaign: string): string => `Collect ${campaign} now`,
    campaignMenu: (campaign: string): string => `${campaign} menu`,
    moveUp: 'Move up',
    moveDown: 'Move down',
    wontFinishInTime: (need: string, after: string): string =>
      `Won’t finish in time: needs ${need}, ends ${after} after it starts`,
    upcoming: 'Upcoming',
    dropsAndTime: (n: number, time: string): string =>
      `${n} ${n === 1 ? 'drop' : 'drops'}, ${time}`,
    days: (n: number): string => `${n} d`,
    startsIn: (time: string): string => `Starts in ${time}`,
    notLinked: 'Not linked',
    linkAccount: 'Link account',
    linkAccountFor: (game: string, platform: string): string =>
      `Link account for ${game} on ${platform}`,
    completed: 'Completed',
    clearAll: 'Clear all',
    clear: (drop: string): string => `Clear ${drop}`
  },

  mini: {
    drag: 'Drag to move',
    keepOnTop: 'Keep on top',
    smaller: 'Smaller',
    larger: 'Larger',
    openFull: 'Open full window',
    close: 'Close',
    changeTitle: 'Change channel',
    changeFrom: (channel: string): string => `Change channel, ${channel}`,
    back: 'Back',
    next: 'Next',
    nothingNext: 'Nothing up next',
    signedOut: 'Signed out of Twitch and Kick'
  },

  groups: {
    notSet: 'Not set',
    excluded: 'Excluded',
    of: (game: string, group: string): string => `Priority group for ${game}: ${group}`
  },

  section: {
    collapse: (title: string): string => `Collapse ${title}`,
    expand: (title: string): string => `Expand ${title}`
  },

  badge: (n: number, platform: string, running: boolean): string =>
    `${n} on ${platform}${running ? ', running now' : ''}`
}
