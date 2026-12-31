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
  saveFailed: 'Couldn’t save that setting.',

  checked: (login: string, ago: string): string => `${login}, checked ${ago}`,
  signedOut: 'Signed out',
  signIn: 'Sign in',
  signingIn: 'Finish in the sign-in window',
  cancel: 'Cancel',
  signOut: 'Sign out',
  dropsPage: 'Drops page',
  accountAction: (action: string, platform: string): string => `${action}, ${platform}`,
  steam: 'Steam',
  notConnected: 'Not connected',
  connect: 'Connect',
  steamAccount: (name: string, games: number): string =>
    `${name}, ${games} ${games === 1 ? 'game' : 'games'}`,
  importGames: 'Import games',
  disconnect: 'Disconnect',
  steamBrowser: 'Finish signing in to Steam in your browser',
  steamReading: 'Reading your games…',
  steamPrivate:
    'Your Steam games are private. Set Game details to Public, then check again. You can make it private again afterward.',
  openSteamSettings: 'Open Steam settings',
  checkAgain: 'Check again',
  steamFailed: 'Couldn’t connect to Steam',
  steamBusy: (minutes: number): string => `Too many tries. Try again in ${minutes} min`,

  theme: 'Theme',
  themes: { system: 'System', dark: 'Dark', light: 'Light' },
  closeToTray: 'Keep running in the tray when closed',
  launchAtLogin: 'Start with your computer',
  startMinimized: 'Start in the tray',
  startMinimizedNote: 'When starting with your computer',
  notifications: 'Notifications',
  notificationsNote: 'Claimed drops, updates, and Twitch or Kick problems',

  groups: 'Priority groups',
  groupsNote: (groups: number, games: number): string =>
    `${some(groups, 'group', 'groups')}, ${some(games, 'game', 'games')}`,
  open: 'Open',
  notSet: 'Collect Not set games',
  notSetNote: 'After the priority groups',
  unlinked: 'Collect games that aren’t linked',
  unlinkedNote: 'You can claim the drops after you link your account',
  badges: 'Collect badge and emote campaigns',
  badgesNote: 'No linked account needed',

  whatsNew: 'What’s new',
  version: (version: string, date: string | undefined): string =>
    date ? `Version ${version}, ${date}` : `Version ${version}`,
  autoUpdate: 'Install updates automatically',
  autoUpdateNote: 'Downloads in the background and installs when you quit',
  beta: 'Get beta versions',
  appUpdates: 'App updates',
  lastChecked: (when: string): string => `Checked ${when}`,
  neverChecked: 'Not checked yet',
  checkNow: 'Check now',

  proxy: 'Proxy',
  proxyNote: 'HTTP or SOCKS. Leave empty to connect directly.',
  proxyPlaceholder: 'socks5://127.0.0.1:1080',
  proxyInvalid: 'Use an http://, https://, socks:// or socks5:// address.',
  connection: 'Connection quality',
  connectionNote: 'Choose a slower setting if requests time out.',
  connectionLevel: (n: number): string => (n === 1 ? '1 (fast)' : n === 6 ? '6 (slow)' : String(n)),

  logDetail: 'Log detail',
  levels: {
    info: 'Normal',
    debug: 'Detailed',
    warn: 'Warnings',
    error: 'Errors only'
  } satisfies Record<Level, string>,
  crashReports: 'Keep crash reports',
  crashReportsNote: 'Saved on this computer only. Applies after a restart.',
  logs: 'Logs',
  openFolder: 'Open folder',
  twitchChecks: 'Twitch checks',
  kickChecks: 'Kick checks',
  /** The Kick checks page doesn't exist yet. */
  notAvailable: 'Not available yet',
  problems: (errors: number, warnings: number): string => {
    const parts = [
      errors > 0 ? some(errors, 'error', 'errors') : '',
      warnings > 0 ? some(warnings, 'warning', 'warnings') : ''
    ].filter(Boolean)
    return parts.length ? parts.join(' and ') : 'No problems'
  }
}
