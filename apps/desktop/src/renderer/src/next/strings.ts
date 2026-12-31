// The app's text, in one place.
import { duration } from './format'

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export const strings = {
  title: 'Stream Drop Collector',
  brand: 'Drop Collector',
  saveFailed: 'Couldn’t save that change. Try again.',
  loading: 'Loading…',

  platforms: {
    label: 'Platform',
    both: 'Both',
    on: (names: readonly string[]): string => `On ${names.join(' and ')}`
  },

  nav: {
    label: 'Pages',
    drops: 'Up next',
    library: 'Library',
    history: 'History'
  },

  header: {
    updates: 'App update available',
    updateReady: 'Update ready to install',
    notifications: 'Notifications',
    accounts: 'Accounts',
    noNotifications: 'Nothing new.',
    markRead: 'Mark all read',
    wontFinish: (campaign: string): string => `${campaign} won’t finish in time`,
    wontFinishDetail: (game: string, need: number, endsIn: number): string =>
      `${game}: needs ${duration(need)}, ends in ${duration(endsIn)}`,
    minerError: (platform: string): string => `Mining on ${platform} hit a problem`,
    linkToClaim: (drop: string): string => `${drop} is waiting for a linked account`,
    linkToClaimDetail: (game: string): string => `Link your ${game} account to claim it`,
    unverified: 'Session not checked yet',
    settings: 'Settings',
    inventory: 'Drops inventory',
    dropsPage: 'Drops page',
    signOut: 'Sign out',
    signOutOf: (platform: string): string => `Sign out of ${platform}`
  },

  watchOn: (platform: string): string => `Watch on ${platform}`,
  list: {
    /** The button that shows and changes a game's group. */
    groupOf: (game: string): string => `Priority group for ${game}`,
    group: 'Priority group',
    notSet: 'Not set',
    excluded: 'Excluded',
    earlier: 'Move earlier',
    later: 'Move later',
    collectOn: 'Collect on'
  },

  signedOut: {
    heading: 'Sign in to start collecting drops',
    lead: 'Use Twitch, Kick or both. Drops are earned and claimed in the background.',
    status: 'Not signed in',
    restoring: 'Checking your session…',
    signIn: (platform: string): string => `Sign in with ${platform}`,
    waiting: (platform: string): string => `Finish signing in in the ${platform} window`,
    waitingForCode: 'Enter this code on Twitch',
    openActivate: 'Open twitch.tv/activate',
    cancel: 'Cancel'
  },

  player: {
    pause: (platform: string): string => `Pause ${platform}`,
    resume: (platform: string): string => `Resume ${platform}`,
    /** "Black Desert, watching VincentSMG": the channel is a link, so the words come in pieces. */
    watching: (game: string): string => `${game}, watching`,
    left: (minutes: number): string => `${duration(minutes)} left`,
    change: (platform: string): string => `Change ${platform} channel`,
    channelsFor: (campaign: string): string => `Channels for ${campaign}`,
    letMinerChoose: 'Choose automatically',
    channelsNote: 'Grayed-out channels don’t count toward this campaign.',
    noChannels: 'No channels found for this game yet.',
    unwatchable: {
      offline: 'Offline',
      dropsOff: 'Drops not enabled',
      otherGame: 'Playing another game',
      nothingToEarn: 'Nothing to earn here'
    },
    paused: 'Paused',
    idle: 'Nothing to collect right now',
    loading: 'Loading your campaigns…'
  },

  upNext: {
    label: 'Up next',
    sortLabel: 'Sort Up next',
    sortButton: (sort: string): string => `Sort: ${sort}`,
    sortMixed: 'Mixed',
    sorts: {
      priority: 'Priority',
      ending: 'Ending soonest',
      spare: 'Least time to spare',
      custom: 'Custom'
    },
    sortNotes: {
      priority: 'Your priority groups first, then least time needed',
      ending: 'Campaigns ending first',
      spare: 'Campaigns closest to running out of time',
      custom: 'Your own order'
    },
    customFrom: (sort: string): string => `Based on ${sort}`,
    customHow: 'Drag games to reorder',
    customHowBoth: 'Show one platform and drag games to reorder',
    sortOptions: 'Options',
    linkedFirst: 'Linked games first',
    linkedFirstNote: 'Games that need linking go last',
    newInCustom: 'New campaigns in a custom order',
    newInCustomOptions: { byTimeRemaining: 'By time remaining', end: 'At the bottom' },
    reset: (sort: string): string => `Reset to ${sort}`,
    empty: 'Nothing queued.',
    view: 'View',
    views: { list: 'List', timeline: 'Timeline' },
    timeline: {
      range: 'Time range',
      ranges: { '8h': '8 hours', '24h': '24 hours', week: 'Week' },
      summary: (drops: number, range: '8h' | '24h' | 'week'): string =>
        `${plural(drops, 'drop', 'drops')} in the next ${{ '8h': '8 hours', '24h': '24 hours', week: '7 days' }[range]}`,
      now: 'Now',
      paused: 'Paused',
      later: (games: number): string => `${plural(games, 'more game', 'more games')} after this`,
      campaigns: (n: number): string => plural(n, 'campaign', 'campaigns'),
      until: (time: string): string => `Until ${time}`,
      tooSoon: (time: string, by: string): string => `Ends ${time}, ${by} too soon`,
      span: (game: string, from: string | undefined, to: string): string =>
        from ? `${game}, ${from} to ${to}` : `${game}, until ${to}`,
      drop: (names: readonly string[], time: string): string => `${names.join(', ')}, ${time}`
    },
    now: 'Collecting now',
    notLinked: 'Not linked',
    notLinkedNote: 'Link a game’s account and its campaigns join your queue.',
    waiting: 'Waiting',
    onPlatform: (platform: string): string => `On ${platform}`,
    mineNotSet: 'Collect these too',
    lines: {
      drops: (n: number): string => plural(n, 'drop', 'drops')
    },
    campaignActions: (campaign: string): string => `Actions for ${campaign}`,
    moveUp: 'Move earlier',
    moveDown: 'Move later',
    openGame: (game: string): string => `Open ${game} in the Library`,
    collect: 'Collect now',
    collecting: 'Collecting now',
    newTag: 'New',
    /** "Only on a, b, c and 2 more": the names are links, so the words come in pieces. */
    onlyOn: 'Only on',
    /** How many names "Only on" shows before "and N more". */
    onlyOnShown: 3,
    andMore: (n: number): string => ` and ${n} more`,
    channelTip: (names: readonly string[]): string => names.join(', '),
    ends: (minutes: number): string => `Ends in ${duration(minutes)}`,
    starts: (minutes: number): string =>
      minutes < 1 ? 'Starts next' : `Starts in ${duration(minutes)}`,
    notMined: {
      notLinked: 'Link your account to collect',
      badgesOff: 'Badge and emote campaigns are off',
      priorityOnly: 'Not in a priority group',
      noProgress: 'Watching didn’t count'
    },
    linkAccount: 'Link account',
    wontFinish: (need: number, endsIn: number): string =>
      `Won’t finish in time (needs ${duration(need)}, ends in ${duration(endsIn)}).`,
    savedAtTop: 'Collect it now to finish it.',
    lostAnyway: 'It can’t finish in time.',
    progressesWith: (names: readonly string[]): string => `Progresses with ${names.join(', ')}`
  },

  dropList: {
    show: (campaign: string): string => `Show the drops in ${campaign}`,
    hide: (campaign: string): string => `Hide the drops in ${campaign}`,
    label: (campaign: string): string => `Drops in ${campaign}`,
    empty: 'No drops.',
    showAll: (n: number): string => `Show all ${n} drops`,
    showFewer: 'Show fewer',
    minutes: (have: number, need: number): string => `${have} / ${need} min`,
    needs: (minutes: number): string => duration(minutes),
    status: {
      claimed: 'Claimed',
      awaitsLink: 'Link to claim',
      finished: 'Finished',
      ended: 'Ended'
    },
    window: (from: string, to: string): string => `Only ${from} – ${to}`
  },

  completed: {
    label: 'Completed',
    clearAll: 'Clear all',
    hide: 'Hide',
    hideLabel: (drop: string): string => `Hide ${drop}`,
    empty: 'No completed drops to show.',
    hidden: (n: number): string => `${plural(n, 'entry', 'entries')} hidden.`,
    undo: 'Undo',
    linkToClaim: 'Link account to claim',
    ends: (date: string): string => `Ends ${date}`,
    ended: (date: string): string => `Ended ${date}`,
    detail: (rewards: string, game: string, campaign: string): string =>
      [rewards, game, campaign].filter(Boolean).join(' · ')
  },

  library: {
    label: 'Library',
    sortLabel: 'Sort and filter',
    sortings: {
      list: 'Priority groups',
      account: 'Linked accounts',
      name: 'A to Z',
      seen: 'Recently seen',
      claimed: 'Recently claimed'
    },
    headings: {
      notSet: 'Not set',
      excluded: 'Excluded',
      linked: 'Linked',
      notLinked: 'Not linked',
      notNeeded: 'No account needed',
      unknown: 'Link not checked yet',
      today: 'Today',
      yesterday: 'Yesterday',
      thisWeek: 'This week',
      lastWeek: 'Last week',
      thisMonth: 'Earlier this month',
      lastMonth: 'Last month',
      older: 'Older',
      all: 'All games',
      neverClaimed: 'Nothing claimed yet'
    },
    search: 'Search games',
    list: 'Games',
    allGames: 'All games',
    now: 'Now',
    showAll: (n: number): string => `Show all ${n}`,
    expandGroup: (name: string): string => `Expand ${name}`,
    collapseGroup: (name: string): string => `Collapse ${name}`,
    onTwitch: 'On Twitch',
    onTwitchNote: 'Games without active drops',
    searching: 'Searching Twitch…',
    searchFailed: 'Couldn’t search Twitch.',
    noCampaigns: 'No campaigns right now.',
    filterNames: {
      hideExcluded: 'Hide excluded games',
      active: 'Only games with active campaigns',
      recentlyClaimed: 'Only games claimed in the last 7 days',
      unclaimed: 'Only games with unclaimed rewards'
    },
    noMatch: 'No games match.',
    games: (n: number): string => plural(n, 'game', 'games'),
    breakdown: (
      seen: number,
      counts: Partial<
        Record<'active' | 'upcoming' | 'unclaimed' | 'completed' | 'partial' | 'missed', number>
      >,
      unlisted: number
    ): string => {
      const names = {
        active: 'active',
        upcoming: 'upcoming',
        unclaimed: 'unclaimed',
        completed: 'completed',
        partial: 'partly claimed',
        missed: 'missed'
      }
      const parts = Object.entries(counts).map(([k, n]) => `${n} ${names[k as keyof typeof names]}`)
      if (unlisted > 0) parts.push(`${unlisted} no longer listed`)
      return `${plural(seen, 'campaign', 'campaigns')} seen: ${parts.join(', ')}`
    },
    filters: 'Show',
    tile: {
      collecting: 'Collecting now',
      active: (n: number): string => `${n} active`,
      unclaimed: (n: number): string => `${n} unclaimed`,
      notLinked: 'Not linked',
      starts: (when: string): string => `Starts ${when}`,
      none: 'None active'
    },
    claimed: (done: number, total: number): string =>
      total === 0 ? 'No drops yet' : `${done} of ${plural(total, 'drop', 'drops')} claimed`,
    past: 'Past campaigns',
    pastEnded: (date: string): string => `Ended ${date}`,
    pastClaimed: (done: number, total: number): string => `${done} of ${total} claimed`,
    noneOn: 'No campaigns right now.',
    accountLinked: 'Account linked',
    linkAccount: 'Link account',
    viewOn: (platform: string): string => `View on ${platform}`,
    viewLabel: 'View',
    views: { campaigns: 'Games', drops: 'Drops' },
    gameViews: { campaigns: 'Campaigns', drops: 'Drops' },
    gallery: {
      none: 'No drops claimed yet.',
      noMatch: 'No drops match.',
      search: 'Search drops',
      sortLabel: 'Group drops by',
      sorts: { newest: 'Date', game: 'Game' },
      items: (n: number): string => plural(n, 'item', 'items'),
      count: (items: number, claims: number): string =>
        claims > items
          ? `${plural(items, 'item', 'items')}, ${claims} claimed`
          : plural(items, 'item', 'items'),
      times: (n: number): string => `Claimed ${n} times`,
      hasVideo: 'Has a video',
      videoOf: (name: string): string => `Video of ${name}`,
      claims: 'Claimed',
      noDate: 'Date unknown',
      close: 'Close'
    },
    status: {
      active: 'Active',
      upcoming: 'Upcoming',
      unclaimed: 'Unclaimed',
      completed: 'Completed',
      partial: 'Partly claimed',
      missed: 'Missed'
    },
    noLongerListed: (platform: string): string => `No longer listed on ${platform}`,
    historyNote: (n: number): string =>
      n === 1 ? '1 earlier campaign has no details.' : `${n} earlier campaigns have no details.`,
    notFound: 'Game not found.'
  },

  priority: {
    label: 'Priority',
    edit: 'Edit priority',
    viewLabel: 'View',
    views: { tiles: 'Tiles', list: 'List' },
    newGroup: 'New group',
    defaultName: (n: number): string => (n < 2 ? 'New group' : `New group ${n}`),
    nameLabel: 'Group name',
    drag: 'Drag to reorder',
    moveUp: (group: string): string => `Move ${group} up`,
    moveDown: (group: string): string => `Move ${group} down`,
    options: (group: string): string => `${group} options`,
    rename: 'Rename',
    remove: 'Delete group',
    removeNote: 'Its games move to Not set.',
    add: 'Add games',
    addTo: (group: string): string => `Add games to ${group}`,
    gameOptions: (game: string): string => `${game}, options`,
    notSetNote: (platforms: readonly string[]): string =>
      platforms.length > 0 ? `Collected last on ${platforms.join(' and ')}` : 'Not collected',
    showAll: (n: number): string => `Show all ${n}`,
    showFewer: 'Show fewer',
    noneExcluded: 'Drag a game here to never collect it.'
  },

  settings: {
    heading: 'Settings',
    theme: 'Theme',
    themes: { system: 'System', dark: 'Dark', light: 'Light' },
    general: 'General',
    mining: 'Mining',
    priorityGroups: 'Priority groups',
    priorityGroupsNote: 'The order games are mined in',
    onPlatform: (setting: string, platform: string): string => `${setting} on ${platform}`,
    twitchOnly: 'Twitch only',
    updates: 'Updates',
    network: 'Network',
    diagnostics: 'Diagnostics',
    toggles: {
      closeToTray: { name: 'Keep running in the tray when closed', note: '' },
      launchAtLogin: { name: 'Start with your computer', note: '' },
      startMinimized: { name: 'Start in the tray', note: 'When starting with your computer' },
      trayNotifications: {
        name: 'Notifications',
        note: 'Claimed drops, updates and Twitch API problems'
      },
      mineNotSet: { name: 'Mine Not set games', note: 'After your priority groups' },
      enableBadgesEmotes: {
        name: 'Mine badge and emote campaigns',
        note: 'No linked account needed'
      },
      autoUpdate: {
        name: 'Install updates automatically',
        note: 'Downloads in the background and installs when you quit'
      },
      prereleases: { name: 'Get beta versions', note: '' },
      crashReports: {
        name: 'Keep crash reports',
        note: 'Saved on this computer only. Applies after a restart.'
      }
    },
    appUpdates: 'App updates',
    checkNow: 'Check now',
    proxy: 'Proxy',
    proxyNote: 'HTTP or SOCKS. Leave empty to connect directly.',
    proxyPlaceholder: 'socks5://127.0.0.1:1080',
    proxyInvalid: 'Use an http://, https://, socks:// or socks5:// address.',
    connection: 'Connection quality',
    connectionNote: 'Choose a slower setting if requests time out.',
    connectionLevels: (n: number): string =>
      n === 1 ? '1 (fast)' : n === 6 ? '6 (slow)' : String(n),
    logLevel: 'Log detail',
    logLevels: { error: 'Errors', warn: 'Warnings', info: 'Normal', debug: 'Debug' },
    logs: 'Logs',
    openLogs: 'Open folder'
  },

  updates: {
    heading: 'App updates',
    version: (v: string): string => `You’re on version ${v}.`,
    checked: (when: string): string => `Last checked ${when}.`,
    upToDate: 'You have the latest version.',
    unsupported: 'Updates aren’t available in this build.',
    checking: 'Checking for updates…',
    available: (v: string): string => `Version ${v} is available`,
    downloading: (v: string, percent: number): string =>
      `Downloading version ${v}: ${Math.round(percent)}%`,
    ready: (v: string): string => `Version ${v} is ready to install`,
    readyNote: 'The app restarts to install it.',
    error: (reason: string): string => `Couldn’t check for updates: ${reason}`,
    check: 'Check for updates',
    download: 'Download',
    install: 'Restart and update',
    skip: 'Skip this version'
  },

  updateNotes: {
    heading: 'Update notes',
    settingsNote: 'What’s new in each version',
    open: 'View',
    versions: 'Versions',
    installed: 'Installed',
    whatsNew: (v: string): string => `What’s new in ${v}`,
    also: 'Also new',
    earlier: 'Earlier versions',
    done: 'Done',
    /** Examples in the pictures. */
    art: {
      twitch: 'Twitch: Rust',
      kick: 'Kick: Rustmas',
      minutes: (n: number): string => `${n} min left`,
      group: 'Play every week',
      otherGroup: 'When there’s time'
    }
  },

  history: {
    heading: 'History',
    rangeLabel: 'Time range',
    ranges: { '7d': '7 days', '30d': '30 days', '90d': '90 days', all: 'All time' },
    filterLabel: 'Show',
    filters: {
      all: 'Everything',
      new: 'New',
      claimed: 'Claimed',
      missed: 'Missed',
      completed: 'Completed',
      watching: 'Watching',
      campaigns: 'Campaigns',
      library: 'Library & app'
    },
    search: 'Search games, rewards and channels',
    searchShort: 'Search history',
    totals: 'Totals',
    stats: {
      drops: 'Drops claimed',
      watched: 'Time watched',
      completed: 'Campaigns finished',
      missed: 'Campaigns missed'
    },
    /** Whole hours, for the narrow totals. */
    hours: (minutes: number): string =>
      minutes < 60 ? `${Math.floor(minutes)} min` : `${Math.round(minutes / 60)} h`,
    /** Under a game's bar: "9 h · 5 drops". */
    gameNumbers: (minutes: number, drops: number): string => {
      const time = minutes < 60 ? `${Math.floor(minutes)} min` : `${Math.round(minutes / 60)} h`
      return drops > 0 ? `${time} · ${plural(drops, 'drop', 'drops')}` : time
    },
    today: 'Today',
    yesterday: 'Yesterday',
    watched: (minutes: number): string => `Watched for ${duration(minutes)}`,
    on: 'on',
    claimed: (reward: string): string => `Claimed ${reward}`,
    ended: {
      completed: (campaign: string): string => `Completed ${campaign}`,
      partial: (campaign: string): string => `${campaign} ended partly claimed`,
      missed: (campaign: string): string => `Missed ${campaign}`,
      notEarnable: (campaign: string): string => `${campaign} ended`
    },
    endedDrops: (claimed: number, total: number): string => `${claimed} of ${total} drops`,
    notEarnable: 'not linked',
    watchedFor: (minutes: number): string => `watched ${duration(minutes)}`,
    newCampaigns: (names: readonly string[]): string =>
      names.length === 1 ? `New campaign: ${names[0]}` : `${names.length} new campaigns`,
    newGame: 'New in your Library',
    started: (campaign: string): string => `${campaign} started`,
    list: {
      priority: 'added to your priority groups',
      excluded: 'excluded',
      notSet: 'moved to Not set'
    },
    linked: 'Linked your account for',
    app: {
      paused: 'Paused all activity',
      resumed: 'Resumed mining',
      updated: (version: string, from: string | undefined): string =>
        from ? `Updated to version ${version} (from ${from})` : `Updated to version ${version}`
    },
    fromTwitch: 'Time from Twitch',
    fromTwitchTip: 'Claim time reported by Twitch',
    games: 'Most watched',
    onlyGame: (game: string): string => `Only ${game}`,
    allGames: 'All games',
    showAllGames: (n: number): string => `Show all ${n}`,
    showFewerGames: 'Show fewer',
    empty: 'No activity yet.',
    noMatch: 'Nothing matches these filters.',
    noneInRange: {
      all: 'No activity in this range.',
      new: 'No new campaigns in this range.',
      claimed: 'No drops claimed in this range.',
      missed: 'No missed campaigns in this range.',
      completed: 'No completed campaigns in this range.',
      watching: 'Nothing watched in this range.',
      campaigns: 'No campaign activity in this range.',
      library: 'No Library or app changes in this range.'
    },
    clearFilters: 'Clear filters',
    showMore: (n: number): string => `Show ${n} more`,
    starts: (running: number): string =>
      running > 0
        ? `History begins · ${plural(running, 'campaign', 'campaigns')} already running`
        : 'History begins',
    loading: 'Loading the history…',
    failed: 'Couldn’t load the history.'
  },

  twitchApi: {
    heading: 'Twitch API',
    lead: (file: string): string =>
      `Responses from Twitch that don’t match what the app expects. Also logged to ${file}.`,
    counts: (errors: number, warnings: number): string => {
      const parts = [
        errors > 0 ? plural(errors, 'error', 'errors') : '',
        warnings > 0 ? plural(warnings, 'warning', 'warnings') : ''
      ].filter(Boolean)
      return parts.length ? parts.join(' and ') : 'No problems'
    },
    none: 'No problems found.',
    checking: 'Running…',
    issuesHeading: 'Issues',
    health: {
      heading: 'Last 30 days',
      summary: (ok: number, failed: number): string => {
        if (ok + failed === 0) return 'No requests yet'
        // Never rounded up to 100% when something failed.
        const percent = Math.floor((ok / (ok + failed)) * 1000) / 10
        return `Twitch answered ${percent}% of requests`
      },
      status: {
        ok: 'Healthy',
        failed: 'Some requests failed',
        outage: 'Likely outage',
        none: 'No data'
      },
      day: (date: string, status: string, failed: number, total: number): string =>
        total === 0
          ? `${date}: ${status}`
          : `${date}: ${status} (${failed} of ${plural(total, 'request', 'requests')} failed)`,
      oldest: '30 days ago',
      today: 'Today',
      outages: 'Likely outages',
      since: (start: string): string => `Since ${start}`,
      ongoing: 'Ongoing'
    },
    demo: 'Simulate a change',
    demoTip: 'Adds a sample issue. Nothing is sent to Twitch.',
    demoChip: 'Sample',
    testCalls: 'Test calls',
    testCallsNote: 'Read-only requests. Nothing is claimed or changed.',
    runAll: 'Run all',
    run: 'Run',
    runOne: (endpoint: string): string => `Run ${endpoint}`,
    passed: (ms: number): string => `Passed in ${ms} ms`,
    failed: (ms: number): string => `Failed after ${ms} ms`,
    notRun: 'Not run yet',
    showResponse: 'Response',
    hideResponse: 'Hide',
    signInToTest: 'Sign in to run test calls.',
    checked: (passed: number, total: number): string =>
      total === 0
        ? ''
        : passed === total
          ? `All ${total} requests passed.`
          : `${passed} of ${total} requests passed.`,
    openFolder: 'Open the log folder',
    pause: 'Pause watching and claiming',
    resume: 'Resume',
    pausedNote: 'Watching and claiming are paused.',
    dismiss: 'Dismiss',
    dismissAll: 'Dismiss all',
    report: 'Report on GitHub',
    reportNote: 'Opens a prefilled issue in your browser. Personal details are removed.',
    back: 'Twitch API',
    severity: { error: 'Error', warning: 'Warning' },
    source: { gql: 'GQL', pubsub: 'PubSub', identity: 'Sign-in' },
    kind: {
      shape: 'Response changed',
      error: 'Unknown error',
      http: 'HTTP status',
      partial: 'Field failed',
      retried: 'Needed a retry'
    },
    times: (n: number): string => plural(n, 'time', 'times'),
    seen: (count: number, first: string, last: string): string =>
      count === 1
        ? `Seen once, ${last}`
        : `Seen ${plural(count, 'time', 'times')}, ${first} to ${last}`,
    lastSeen: (when: string): string => `last ${when}`,
    differences: 'What didn’t match',
    expected: 'Expected',
    actual: 'Actual',
    missing: '(missing)',
    nothing: '(nothing)',
    response: 'The response',
    notFound: 'Issue not found.',
    notice: (errors: number, warnings: number): string =>
      `Twitch API: ${errors > 0 ? plural(errors, 'error', 'errors') : ''}${
        errors > 0 && warnings > 0 ? ', ' : ''
      }${warnings > 0 ? plural(warnings, 'warning', 'warnings') : ''}`,
    noticeDetail: 'Twitch may have changed something the app relies on.',
    settingsRow: 'Twitch API checks',
    settingsNote: (summary: string): string => summary,
    open: 'Open'
  }
}
