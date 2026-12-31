// The History page's text.
export const strings = {
  totals: {
    drops: 'Drops claimed',
    watched: 'Time watched',
    completed: 'Campaigns completed',
    missed: 'Campaigns missed'
  },
  unit: { day: 'each day', week: 'each week', month: 'each month' },
  hoursWatched: (unit: string): string => `Hours watched ${unit}`,
  noHours: '0 h',
  today: 'Today',
  yesterday: 'Yesterday',
  weekOf: (date: string): string => `Week of ${date}`,
  barLabel: (when: string, twitch: string, kick: string): string =>
    `${when}, Twitch ${twitch}, Kick ${kick}`,
  barLabelOne: (when: string, hours: string): string => `${when}, ${hours}`,
  platformLabel: 'Platform',
  both: 'Both',
  rangeLabel: 'Range',
  ranges: { '7d': '7 days', '30d': '30 days', '90d': '90 days', all: 'All time' },
  kindLabel: 'Show',
  kinds: {
    all: 'Everything',
    new: 'New',
    claimed: 'Claimed',
    missed: 'Missed',
    completed: 'Completed',
    watching: 'Watching',
    library: 'Library & app'
  },
  searchPlaceholder: 'Search games, drops and channels',
  search: 'Search history',
  dayDrops: (n: number): string => `${n} ${n === 1 ? 'drop' : 'drops'}`,
  none: 'Nothing found',
  noHistory: 'No history yet. Drops you claim and what the app does show up here',
  noWatched: 'Nothing watched yet',
  chartFailed: 'Couldn’t load the chart',
  listFailed: 'Couldn’t load your history',
  timesFailed: 'Couldn’t load the times',
  tryAgain: 'Try again',
  older: 'Loading older entries…',
  end: (date: string): string => `That’s everything. Your history starts on ${date}`,
  endRange: (days: number): string => `That’s everything from the last ${days} days`,
  timePerGame: 'Time per game',
  noTime: 'No time watched yet',
  noTimeRange: (days: number): string => `No time watched in the last ${days} days`,
  moreGames: (n: number): string => `Show ${n} more ${n === 1 ? 'game' : 'games'}`,
  unknown: '–',
  entry: {
    started: (game: string): string => `Started ${game}`,
    watchSub: (campaign: string | undefined, channel: string): string =>
      campaign ? `${campaign} on ${channel}` : `On ${channel}`,
    completed: (campaign: string): string => `Completed ${campaign}`,
    missed: (campaign: string): string => `Missed ${campaign}`,
    ended: (campaign: string): string => `Ended ${campaign}`,
    dropsOf: (game: string, claimed: number, total: number): string =>
      `${game}, ${claimed} of ${total} drops`,
    endedWith: (game: string, claimed: number, total: number): string =>
      `${game}, ended with ${claimed} of ${total} drops`,
    newCampaign: (game: string): string => `New campaign, ${game}`,
    newCampaigns: (game: string): string => `New campaigns, ${game}`,
    newGame: (game: string): string => `New game, ${game}`,
    drops: (campaign: string, n: number): string =>
      `${campaign}, ${n} ${n === 1 ? 'drop' : 'drops'}`,
    campaignStarted: (campaign: string): string => `${campaign} started`,
    excluded: (game: string): string => `Moved ${game} to Excluded`,
    notSet: (game: string): string => `Moved ${game} to Not set`,
    ranked: (game: string): string => `Moved ${game} into a priority group`,
    groups: 'Priority groups',
    linked: (game: string): string => `Linked ${game}`,
    linkedSub: 'Account linked',
    updated: (version: string): string => `Updated to ${version}`,
    paused: 'Paused collecting',
    resumed: 'Resumed collecting',
    app: 'Stream Drop Collector'
  }
}
