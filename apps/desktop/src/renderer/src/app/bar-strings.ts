// The text of the top bar, notifications, bottom bar and mini player (the design's TEXT.md).
import { hoursMinutes } from './format'
import { checkingEvery } from './strings'

const drops = (n: number): string => (n === 1 ? '1 drop' : `${n} drops`)

export const barStrings = {
  nav: {
    tip: (page: string, key: number): string => `${page} (Alt+${key})`
  },

  menu: {
    open: 'Accounts and app menu',
    tip: 'Accounts and menu (F1)',
    signedOut: 'Signed out',
    signingIn: 'Signing in',
    expired: 'Session expired',
    signInAgain: 'Sign in again',
    signIn: (platform: string): string => `Sign in to ${platform}`,
    waiting: (platform: string): string => `Waiting for ${platform}…`,
    showWindow: 'Show the sign-in window',
    cancel: 'Cancel',
    dropsPage: 'Drops page',
    inventory: 'Inventory',
    signOut: 'Sign out',
    signOutOf: (platform: string): string => `Sign out of ${platform}`,
    platformDropsPage: (platform: string): string => `${platform} drops page`,
    platformInventory: (platform: string): string => `${platform} inventory`,
    mini: 'Mini player',
    settings: 'Settings',
    groups: 'Priority groups',
    notes: 'What’s new',
    quit: 'Quit'
  },

  signOut: {
    title: (platform: string): string => `Sign out of ${platform}?`,
    body: (platform: string): string =>
      `Collecting on ${platform} stops. Your history, groups and linked accounts stay.`,
    cancel: 'Cancel',
    confirm: 'Sign out'
  },

  account: {
    button: (platform: string, name: string, expired: boolean): string =>
      `${platform} account, ${name}${expired ? ', session expired' : ''}`,
    watching: 'Watching',
    nothing: 'Nothing',
    session: 'Session',
    valid: 'Valid',
    unchecked: 'Not checked yet',
    expired: 'Expired',
    lastSync: 'Last sync',
    drops: 'Drops this month'
  },

  notices: {
    title: 'Notifications',
    button: (n: number): string => `Notifications, ${n || 'none'}`,
    clearAll: 'Clear all',
    empty: 'Nothing new',
    dismiss: (title: string): string => `Dismiss, ${title}`,
    dismissTip: 'Dismiss',
    expiredTitle: (platform: string): string => `Your ${platform} session expired`,
    expiredDetail: (platform: string): string =>
      `Collecting on ${platform} stops until you sign in`,
    signIn: 'Sign in',
    problemTitle: (platform: string): string => `Collecting on ${platform} hit a problem`,
    problemDetail: (platform: string): string =>
      `${platform} isn’t answering. Trying again every minute`,
    tryNow: 'Try now',
    claimTitle: (drop: string): string => `Couldn’t claim ${drop}`,
    claimDetail: (game: string, time: string): string => `${game}, ${time}`,
    tryAgain: 'Try again',
    trying: 'Trying…',
    claimedTitle: (drop: string): string => `Claimed ${drop}`,
    againTitle: (drop: string): string => `Still couldn’t claim ${drop}`,
    againDetail: (platform: string, time: string): string => `${platform} refused it, ${time}`,
    openInventory: (platform: string): string => `Open ${platform} inventory`,
    readyTitle: (n: number, game: string): string =>
      `${drops(n)} ${n === 1 ? 'is' : 'are'} ready in ${game}`,
    readyDetail: (when: string, n: number): string =>
      `Link your account by ${when} to claim ${n === 1 ? 'it' : 'them'}`,
    lastTitle: (n: number, game: string): string => `Last day for ${drops(n)} in ${game}`,
    lastDetail: (when: string, n: number): string =>
      `${n === 1 ? 'It’s' : 'They’re'} lost if you don’t link by ${when}`,
    today: (time: string): string => `${time} today`,
    linkAccount: 'Link account',
    checkingTitle: (game: string): string => `Checking the link to ${game}`,
    checkingDetail: 'This can take a few minutes',
    checking: 'Checking…',
    linkedTitle: (n: number, game: string): string => `Claimed ${drops(n)} in ${game}`,
    linkedDetail: 'Your account is linked',
    wontTitle: (game: string): string => `${game} won’t finish in time`,
    wontDetail: (need: number, endsAfterStart: number): string =>
      Math.round(endsAfterStart) > 0
        ? `Needs ${hoursMinutes(need)}, ends ${hoursMinutes(endsAfterStart)} after it starts`
        : `Needs ${hoursMinutes(need)}, ends before its turn`,
    moveAbove: (game: string): string => `Move above ${game}`,
    cantTitle: (game: string): string => `${game} can’t finish in time`,
    cantDetail: (n: number, of: number): string => `If it goes first, ${n} of ${of} drops can`,
    cantAny: 'Can’t finish any drops before it ends',
    skipCampaign: 'Skip campaign',
    changedTitle: (platform: string): string => `${platform} changed something`,
    changedDetail: 'Collecting still works, but it could stop',
    seeChanged: 'See what changed',
    updateTitle: 'Update available',
    updateDetail: (version: string): string => `Version ${version}`,
    download: 'Download',
    whatsNew: 'What’s new',
    skip: 'Skip',
    downloading: (version: string): string => `Downloading ${version}`,
    downloadBar: 'Download',
    readyUpdate: 'Update ready',
    readyUpdateDetail: (version: string): string => `${version} installs when you quit`,
    restart: 'Restart now',
    failedUpdate: (version: string): string => `Couldn’t download ${version}`,
    dropped: 'The connection dropped',
    newOne: (game: string): string => `New game, ${game}`,
    newOneDetail: (campaign: string, n: number, minutes: number): string =>
      `${campaign}, ${drops(n)} in ${hoursMinutes(minutes)}`,
    newMany: (n: number): string => `${n} new games`,
    newNames: (names: readonly string[]): string => {
      const [a, b, c] = names
      if (names.length === 2) return `${a} and ${b}`
      if (names.length === 3) return `${a}, ${b} and ${c}`
      return `${a}, ${b} and ${names.length - 2} more`
    },
    sortThem: 'Sort them',
    addToGroup: 'Add to a group',
    leaveNotSet: 'Leave in Not set'
  },

  bar: {
    label: 'Collecting now',
    watching: 'Watching',
    lastWatched: 'Last watched',
    viewers: (n: string): string => `${n} viewers`,
    change: 'Change',
    changeChannel: 'Change channel',
    paused: 'Paused',
    stopped: 'Stopped',
    offline: 'Offline',
    retrying: 'Retrying',
    expired: 'Session expired',
    signIn: 'Sign in',
    notAnswering: (platform: string): string => `${platform} isn’t answering`,
    notAnsweringShort: 'Not answering',
    tryNow: 'Try now',
    checkEvery: checkingEvery,
    checkNow: 'Check now',
    checkingSession: 'Checking your session…',
    loading: 'Loading your campaigns…',
    nothingToWatch: (platform: string): string => `Nothing to watch on ${platform}`,
    nothingToCollect: (platform: string): string => `Nothing to collect on ${platform}`,
    next: (next: string): string => `Next is ${next}`,
    expiredTitle: (platform: string): string => `Your ${platform} session expired`,
    offlineTitle: 'Offline. Collecting resumes when the connection is back.',
    gamePage: (game: string): string => `${game}, game page`,
    showOnDrops: (drop: string): string => `${drop}, show on Drops`,
    notLinked: 'Not linked',
    notLinkedTip: 'Not linked. You can claim the drops after you link your account',
    toClaim: 'to claim',
    owedTip: (game: string, when: string, n: number): string =>
      `Link your ${game} account by ${when} to claim ${drops(n)}`,
    owedLabel: (n: number): string => `${n} to claim`
  },

  mini: {
    label: 'Mini player',
    drag: 'Drag to move',
    keepOnTop: 'Keep on top',
    smaller: 'Smaller',
    larger: 'Larger',
    openFull: 'Open full window',
    hide: 'Hide mini player',
    hideTip: 'Hide. Collecting goes on',
    back: 'Back',
    changeFrom: (channel: string): string => `Change channel, ${channel}`,
    next: 'Next',
    upNext: 'Up next',
    noConnection: 'No internet connection',
    nothingToWatch: 'Nothing to watch',
    nothingToCollect: 'Nothing to collect',
    checking: 'Checking…',
    loading: 'Loading…',
    signedOut: 'Signed out'
  }
}
