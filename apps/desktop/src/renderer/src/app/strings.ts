// The new UI's text, in one place. Curly apostrophes, US spelling, "collecting".
import type { Platform } from './platform'

/** How often main looks for a live channel (Kick is asked less often, on purpose). */
export const checkingEvery = (platform: Platform): string =>
  platform === 'kick' ? 'Checking every 5 minutes' : 'Checking every minute'

export const strings = {
  brand: 'Stream Drop Collector',

  nav: { label: 'Main', library: 'Library', drops: 'Drops', history: 'History' },

  notices: {
    moveAbove: (game: string): string => `Move above ${game}`
  },

  now: {
    watching: 'Watching',
    lastWatched: 'Last watched',
    viewers: (n: string): string => `${n} viewers`,
    pause: (platform: string): string => `Pause ${platform}`,
    resume: (platform: string): string => `Resume ${platform}`,
    nothing: (platform: string): string => `Nothing to collect on ${platform}`
  },

  channel: {
    change: 'Change',
    changeFor: (platform: string): string => `Change ${platform} channel`,
    heading: 'Change channel',
    letAppChoose: 'Let the app choose',
    watchOn: (platform: string): string => `Watch on ${platform}`,
    away: 'Don’t count right now',
    offline: 'Offline',
    dropsOff: 'Drops are off',
    playing: (game: string): string => `Playing ${game}`,
    nothingToEarn: 'Nothing to earn',
    none: 'No channel that counts is live',
    checking: checkingEvery,
    checkNow: 'Check now',
    looking: 'Looking for channels…',
    failed: (channel: string): string => `Couldn’t change the channel to ${channel}`
  },

  drops: {
    current: 'Current',
    pause: 'Pause',
    resume: 'Resume',
    paused: 'Paused',
    claimed: 'Claimed',
    left: (time: string): string => `${time} left`,
    due: (when: string): string => `Due ${when}`,
    campaignEnds: (time: string): string => `· ends in ${time}`,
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
    upNext: 'Up next',
    platform: 'Platform',
    both: 'Both',
    groupBy: 'Group by',
    game: 'Game',
    campaign: 'Campaign',
    sort: 'Sort',
    sortBy: (sort: string): string => `Sort: ${sort}`,
    sorts: {
      priority: 'Priority',
      ending: 'Ending soonest',
      spare: 'Least time to spare',
      custom: 'Custom'
    },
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
    wontFinishBeforeTurn: (need: string): string =>
      `Won’t finish in time: needs ${need}, ends before its turn`,
    upcoming: 'Upcoming',
    dropsAndTime: (n: number, time: string): string =>
      `${n} ${n === 1 ? 'drop' : 'drops'}, ${time}`,
    days: (n: number): string => `${n} d`,
    startsIn: (time: string): string => `Starts in ${time}`,
    completed: 'Completed',
    clearAll: 'Clear all',
    clear: (drop: string): string => `Clear ${drop}`
  },

  groups: {
    notSet: 'Not set',
    excluded: 'Excluded',
    of: (game: string, group: string): string => `Priority group for ${game}: ${group}`,
    wontBeCollected: (game: string): string => `${game} won’t be collected`
  },

  section: {
    collapse: (title: string): string => `Collapse ${title}`,
    expand: (title: string): string => `Expand ${title}`
  },

  message: {
    undo: 'Undo',
    tryAgain: 'Try again',
    dismiss: 'Dismiss',
    notSaved: 'Couldn’t save that change',
    couldntSignOut: (platform: string): string => `Couldn’t sign out of ${platform}`
  },

  quit: {
    title: 'Quit while collecting?',
    body: (games: readonly string[]): string =>
      `${new Intl.ListFormat('en-US').format(games)} ${games.length === 1 ? 'stops' : 'stop'} collecting. The minutes you have stay.`,
    dontAsk: 'Don’t ask again',
    keep: 'Keep running',
    quit: 'Quit'
  },

  link: {
    notLinked: 'Not linked',
    tip: 'Not linked. You can claim the drops after you link your account',
    tagName: (game: string): string => `Not linked. Link account for ${game}`,
    menu: (platform: string): string => `Link ${platform} account`,
    menuTip: 'Opens the game’s website in your browser',
    never: (game: string, platform: string): string =>
      `${game} won’t be collected on ${platform}. You won’t be asked again`
  },

  look: {
    view: 'View on Steam',
    find: 'Find on Steam',
    trailers: 'Watch trailers',
    viewTip: 'Opens its store page in your browser',
    findTip: (game: string): string => `Opens a search for ${game} in your browser`,
    trailersTip: (game: string): string => `Opens YouTube with a search for ${game} trailer`
  },

  gameMenu: {
    label: (game: string): string => `${game} menu`,
    openPage: 'Open its page',
    group: 'Priority group'
  },

  picture: {
    link: 'Link to claim',
    getting: 'Getting the 3D view…',
    more: (n: number): string => `+${n}`
  },

  badge: (n: number, platform: string, running: boolean): string =>
    `${n} on ${platform}${running ? ', running now' : ''}`
}
