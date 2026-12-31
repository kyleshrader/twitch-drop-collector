// The Checks page's text (and the counts Settings shows for it).

export const text = {
  heading: 'Checks',
  back: 'Back to Settings',
  settings: 'Settings',
  title: (platform: string): string => `${platform} checks`,
  lead: (platform: string): string =>
    `Compares each answer from ${platform} with what the app expects`,
  openLogs: 'Open log folder',
  pause: (platform: string): string => `Pause ${platform}`,
  resume: (platform: string): string => `Resume ${platform}`,
  /** Development builds only. */
  simulate: 'Simulate a change',
  problemCount: (n: number): string => `${n} ${n === 1 ? 'problem' : 'problems'}`,

  days: 'Last 30 days',
  rate: (platform: string, rate: string): string => `${platform} answered ${rate} of requests`,
  daysAgo: '30 days ago',
  today: 'Today',
  keys: {
    ok: 'All answered',
    some: 'Some failed',
    none: 'Didn’t answer',
    unchecked: 'Not checked'
  },
  dayOk: (day: string): string => `${day}, all answered`,
  daySome: (day: string, failed: number, total: number): string =>
    `${day}, ${failed} of ${total} failed`,
  dayNone: (day: string, hours: number): string =>
    hours > 0 ? `${day}, didn’t answer for ${hours} h` : `${day}, didn’t answer`,
  dayUnchecked: (day: string): string => `${day}, not checked`,
  allDays: (platform: string): string => `${platform} answered every request`,
  failedDays: (days: string): string => `Some requests failed on ${days}`,
  downDays: (platform: string, days: string): string => `${platform} didn’t answer on ${days}`,

  problems: 'Problems',
  noProblems: 'No problems',
  severity: { error: 'Error', warning: 'Warning', info: 'Info' },
  changed: (request: string): string => `${request} changed`,
  failed: (request: string): string => `${request} failed`,
  newField: (request: string): string => `${request} has a new field`,
  couldStop: 'Collecting still works, but it could stop',
  noAdding: (platform: string): string => `You can’t add games from ${platform}`,
  nothingToDo: 'Nothing to do',
  times: (n: number): string => (n === 1 ? 'Once' : `${n} times`),
  isMissing: (field: string): string => `${field} is missing`,
  wrongType: (field: string, got: string, wanted: string): string =>
    `${field} is ${got}. It should be ${wanted}`,
  fieldMessage: (field: string, message: string): string => `${field}: ${message}`,
  types: {
    string: 'text',
    number: 'a number',
    boolean: 'true or false',
    object: 'an object',
    array: 'a list',
    null: 'empty'
  },
  expected: 'Expected',
  got: 'Got',
  missing: '(nothing)',
  wholeAnswer: 'Whole answer',
  copy: 'Copy report',
  copied: 'Copied',
  report: 'Report on GitHub',
  showAll: 'Show the whole answer',
  hideAll: 'Hide the whole answer',
  dismiss: 'Dismiss',
  leftOut: 'The report leaves out your account name and IDs',

  requests: 'Requests',
  readsOnly: 'Testing only reads. Nothing is claimed or changed',
  testAll: 'Test all',
  test: 'Test',
  testOne: (request: string): string => `Test ${request}`,
  notTested: 'Not tested',
  waiting: 'Waiting',
  testing: 'Testing…',
  ok: (ms: number): string => `OK, ${ms} ms`,
  answerChanged: 'The answer changed',
  testFailed: 'Failed',

  /** The requests by the names the design gives them; others show as they are. */
  names: {
    twitch: {
      Inventory: 'Inventory',
      ViewerDropsDashboard: 'Drops page',
      DropCampaignDetails: 'Campaign details',
      SearchGames: 'Search games',
      GameByName: 'Game by name',
      UserAvatar: 'Profile picture',
      DirectoryPage_Game: 'Live channels',
      VideoPlayerStreamInfoOverlayChannel: 'Channel'
    },
    kick: {
      campaigns: 'Drops page',
      progress: 'Progress',
      channel: 'Channel',
      livestreams: 'Live channels',
      user: 'Profile picture',
      search: 'Search games',
      settings: 'Settings'
    }
  } as Record<'twitch' | 'kick', Partial<Record<string, string>>>
}
