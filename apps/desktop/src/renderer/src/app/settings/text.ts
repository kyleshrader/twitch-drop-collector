// The Settings page's text.
import type { SettingsView } from '@tdc/ipc-contract'

type Level = SettingsView['logging']['level']

const some = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export const text = {
  heading: 'Settings',
  sections: {
    accounts: 'Accounts',
    general: 'General',
    collecting: 'Collecting',
    updates: 'Updates',
    network: 'Network',
    diagnostics: 'Diagnostics'
  },
  saveFailed: 'Couldn’t save that setting',

  checked: (login: string, ago: string): string => `${login}, checked ${ago}`,
  notChecked: (login: string): string => `${login}, not checked yet`,
  expired: (login: string): string => `${login}. Session expired`,
  sessionExpired: 'Session expired',
  signedOut: 'Signed out',
  signIn: 'Sign in',
  signInAgain: 'Sign in again',
  waiting: (platform: string): string => `Waiting for the ${platform} window…`,
  showWindow: 'Show window',
  closed: (platform: string): string => `The ${platform} window was closed.`,
  failed: (platform: string): string => `${platform} didn’t sign you in. Try again.`,
  unreachable: (platform: string): string => `Can’t reach ${platform}.`,
  notAnswering: (platform: string): string => `${platform} isn’t answering`,
  tryNow: 'Try now',
  cancel: 'Cancel',
  signOut: 'Sign out',
  signOutTitle: (platform: string): string => `Sign out of ${platform}?`,
  signOutBody: (platform: string): string =>
    `Collecting on ${platform} stops. Your history, groups and linked accounts stay.`,
  dropsPage: 'Drops page',
  accountAction: (action: string, platform: string): string => `${action}, ${platform}`,
  steam: 'Steam',
  notConnected: 'Not connected',
  connect: 'Connect',
  steamAccount: (name: string, games: number): string => `${name}, ${some(games, 'game', 'games')}`,
  importGames: 'Import games',
  disconnect: 'Disconnect',
  disconnectTitle: 'Disconnect Steam?',
  disconnectBody: 'The games you imported stay in your Library.',

  theme: 'Theme',
  themes: { system: 'System', dark: 'Dark', light: 'Light' },
  closeToTray: 'Keep running in the tray when closed',
  launchAtLogin: 'Start with your computer',
  startMinimized: 'Start in the tray',
  startMinimizedNote: 'When starting with your computer',
  askBeforeQuit: 'Ask before quitting',
  askBeforeQuitNote: 'Only while something is being collected',
  notifications: 'Notifications',
  notificationsNote: 'Claimed drops, drops to link, updates, and Twitch or Kick problems',

  groups: 'Priority groups',
  groupsNote: (groups: number, games: number): string =>
    `${some(groups, 'group', 'groups')}, ${some(games, 'game', 'games')}`,
  open: 'Open',
  notSet: 'Collect Not set games',
  notSetNote: 'Games you haven’t put in a priority group',
  unlinked: 'Collect games that aren’t linked',
  unlinkedNote: 'You can claim the drops after you link your account to the game',
  badges: 'Collect badge and emote campaigns',
  badgesNote: 'No linked account needed',
  unfinishable: 'Collect campaigns that can’t finish',
  unfinishableNote: 'When there’s nothing else to collect. No drop can finish before they end',
  order:
    'Priority groups go first, in their order. Then come Not set games that are linked, and last the Not set games that aren’t.',

  whatsNew: 'What’s new',
  version: (version: string, date: string | undefined): string =>
    date ? `Version ${version}, ${date}` : `Version ${version}`,
  autoUpdate: 'Install updates automatically',
  autoUpdateNote: 'Downloads in the background and installs when you quit',
  beta: 'Get beta versions',
  appUpdates: 'App updates',

  proxy: 'Proxy',
  proxyNote: 'HTTP or SOCKS. Leave empty to connect directly.',
  proxyPlaceholder: 'socks5://127.0.0.1:1080',
  proxyInvalid: 'That isn’t a proxy address. Example: socks5://127.0.0.1:1080',
  connection: 'Connection quality',
  connectionNote: 'Choose a slower setting if requests time out.',
  connectionLevel: (n: number): string => (n === 1 ? '1 (fast)' : n === 6 ? '6 (slow)' : String(n)),

  logDetail: 'Log detail',
  levels: {
    error: 'Errors only',
    warn: 'Errors and warnings',
    info: 'Normal',
    debug: 'Detailed'
  } satisfies Record<Level, string>,
  crashReports: 'Keep crash reports',
  crashReportsNote: 'Saved on this computer only. Applies after a restart.',
  logs: 'Logs',
  openFolder: 'Open folder',
  twitchChecks: 'Twitch checks',
  kickChecks: 'Kick checks',
  noProblems: 'No problems',
  problems: (n: number, last: string): string =>
    `${some(n, 'problem', 'problems')}, last one ${last}`
}
