// The Steam import's text (the design's App-Library). Curly apostrophes, US spelling.
export const strings = {
  title: 'Import from Steam',
  account: (name: string, games: number): string =>
    `${name}, ${games} ${games === 1 ? 'game' : 'games'}`,
  change: 'Change',
  close: 'Close',
  search: 'Search your Steam games',
  filter: 'Filter',
  all: (n: number): string => `All ${n}`,
  had: (n: number): string => `Had drops before ${n}`,
  selectAll: 'Select all',
  game: 'Game',
  on: 'On',
  campaigns: 'Campaigns',
  played: (minutes: number): string =>
    minutes >= 60
      ? `${Math.floor(minutes / 60)} h played`
      : minutes > 0
        ? `${Math.max(1, Math.floor(minutes))} min played`
        : 'Not played',
  before: (n: number): string =>
    n === 0 ? 'No campaigns yet' : `${n} ${n === 1 ? 'campaign' : 'campaigns'} before`,
  addTo: 'Add to',
  group: 'My Steam Games',
  cancel: 'Cancel',
  add: (n: number): string => `Add ${n} ${n === 1 ? 'game' : 'games'}`
}
