// The words of Current and of 24 hours and Week (the design's TEXT.md), beside those already in
// strings.drops.
import type { Platform } from '../platform'
import { checkingEvery } from '../strings'

const drops = (n: number): string => (n === 1 ? '1 drop' : `${n} drops`)
const games = (n: number): string => (n === 1 ? '1 game' : `${n} games`)

export const laneText = {
  checking: 'Checking your session…',
  loading: 'Loading your campaigns…',
  soFar: (loaded: number, total: number): string => `${loaded} of ${total} so far`,
  offline: 'Offline. Collecting resumes when the connection is back.',
  expired: (platform: string): string => `Your ${platform} session expired. Sign in again.`,
  problem: (platform: string): string => `${platform} isn’t answering. Trying again every minute.`,
  words: { paused: 'Paused', offline: 'Offline', expired: 'Stopped', problem: 'Retrying' },
  signIn: 'Sign in',
  tryNow: 'Try now',
  checkNow: 'Check now',
  nothingToWatch: (platform: string): string => `Nothing to watch on ${platform}`,
  goesFirst: (game: string, platform: Platform): string =>
    `No channel that counts is live. ${game} goes first when one is. ${checkingEvery(platform)}`,
  onlyCampaign: (game: string, platform: Platform): string =>
    `No channel that counts is live for ${game}, your only campaign. ${checkingEvery(platform)}`,
  expiredAtStart: (platform: string): string => `Your ${platform} session expired`,
  signInToStart: (platform: string): string => `Sign in to start collecting on ${platform} again`,
  problemAtStart: (platform: string): string => `${platform} isn’t answering`,
  stillTrying: 'Trying again every minute. Your campaigns show up when it answers',
  first: 'First until done',
  usualOrder: 'Go back to the usual order',
  linkToClaim: 'Link to claim',
  hideMini: 'Hide mini player',
  wontFinish: (n: number): string => `${n} won’t finish`,
  noneFinish: 'Won’t finish',
  /** "11:59 AM", or "Wed 11:59 AM" on another day. */
  campaignEndsAt: (when: string): string =>
    `This campaign ends ${/^\d/.test(when) ? 'at ' : ''}${when}`,
  canFinish: (n: number, of: number): string => `${n} of ${drops(of)} can be finished before then`,
  tooLate: (time: string): string => `${time} too late`,
  moreDrops: (n: number): string => `+${n}`,
  span: {
    day: 'The next 24 hours',
    week: 'The next seven days',
    stopped: 'The plan shows again when collecting resumes',
    drops,
    gamesDone: (n: number, done: boolean): string => `${games(n)}${done ? ' done' : ''}`,
    inProgress: 'In progress',
    nothingDone: 'Nothing done',
    nothingLeft: 'Nothing left',
    nothingLeftAfter: (when: string): string => `Nothing left after ${when}`,
    all: (n: number): string => (n === 1 ? '1 drop' : `All ${n} drops`),
    done: (n: number): string => `Done, ${drops(n)}`,
    some: (got: number, of: number): string => `${got} of ${of} drops`,
    noDrop: 'No drop yet',
    more: (n: number): string => `+${n}`,
    late: (n: number): string => `${n} late`,
    wontFinish: (n: number): string => `${n} won’t finish`,
    tip: (game: string, n: number): string => `${game}, ${drops(n)}`,
    noDropTip: (game: string): string => `${game}, no drop yet`,
    cell: (long: string, n: number, from: number, late: number): string =>
      `${long}. ${drops(n)} from ${games(from)}${late ? `. ${late} won’t finish` : ''}`,
    emptyCell: (long: string, late: number): string =>
      `${long}. Nothing left${late ? `. ${late} won’t finish` : ''}`,
    close: 'Close',
    line: (campaign: string, got: number, total: number, whole: boolean): string =>
      `${campaign}, ${
        total === 1
          ? '1 drop'
          : whole && got === total
            ? `all ${total} drops`
            : whole
              ? `last ${drops(got)}`
              : `${got} of ${total} drops`
      }`,
    endsBefore: (n: number): string => `Ends before it’s done, ${n}`,
    misses: (campaign: string, miss: number, of: number): string =>
      `${campaign}, misses ${miss} of ${of}`,
    ends: (when: string): string => `Ends ${when}`,
    allDoneByThen: 'Everything in line is done by then',
    nothingHere: 'Nothing gets done here',
    stillGoing: (game: string): string => `${game} is being collected. Its next drop comes later`
  }
} as const
