// What's new in each version, newest first. The popup after an update, the What's new page and
// the GitHub release (scripts/release-notes.mjs) all come from here. Node runs this file as it is
// for the script, so it imports nothing.

export interface Highlight {
  title: string
  text: string
  /** The picture beside it: both platforms' marks, the user's own games, or a gift. */
  art: 'platforms' | 'groups' | 'gift'
}

export interface VersionNotes {
  version: string
  /** The release day, YYYY-MM-DD. Missing until it's released; the release fails without it. */
  date?: string
  /** One or two sentences: what this version is about. Heads the GitHub release, not the app. */
  intro: string
  /** The picture beside the highlights. */
  picture?: 'groups'
  highlights?: readonly Highlight[]
  /** Smaller changes, listed under Changed. */
  changes: readonly string[]
  /** Listed under Fixed. */
  fixed?: readonly string[]
}

export const VERSION_NOTES: readonly VersionNotes[] = [
  {
    version: '1.0.0-beta.1',
    date: '2026-12-31',
    intro: 'Twitch Drop Collector has a new name. Your history and settings come with it.',
    picture: 'groups',
    highlights: [
      {
        title: 'Twitch and Kick at the same time',
        art: 'platforms',
        text: 'Sign in to either or both. Each one has its own stream, progress and pause button.'
      },
      {
        title: 'Priority groups',
        art: 'groups',
        text: 'Put your games in groups and drag them into order. Twitch and Kick share the same groups.'
      },
      {
        title: 'Every game, from the start',
        art: 'gift',
        text: 'Games you haven’t sorted are collected after your groups. Exclude any you don’t want.'
      }
    ],
    changes: [
      'Twitch Drop Collector is now Stream Drop Collector. Your history and settings came with it.',
      'A redesigned Drops page shows what’s being collected on a timeline, for the next few hours, 24 hours or a week.',
      'A mini player: a small window with your progress that can stay on top.',
      'Import your Steam games. You sign in through Steam in your browser, and your games list must be public.',
      'A New games page to sort games as they get their first drops, with one notification for all of them.',
      'Games that aren’t linked are marked, with the drops you’ve earned and the date to link by.',
      'Show excluded in Up next lists what’s being left out, and why.',
      'New settings to skip games that aren’t linked, or campaigns that can’t finish.',
      'The Library has a list of every game beside the covers, and finds games on Kick too.',
      'Rust items can be seen turning before you claim them, too.',
      'Quitting while something is being collected asks you first.',
      'You sign in only in the app’s own window now. Signing in with a code is gone.',
      'These notes open once after each update. You can read every version’s notes in What’s new.',
      'Your data is in a new folder. The old one is still there as a backup.'
    ]
  },
  {
    version: '0.1.0-beta.4',
    date: '2026-12-28',
    intro: 'Kick drops as well as Twitch’s, in a redesigned app.',
    changes: [
      'Sign in to Twitch, Kick or both. A player for each shows the drop, the time left and the channel.',
      'Named priority groups, as tiles or a list.',
      'Up next shows your games in order, with campaigns, drops and channels beside them.',
      'Library and History cover both platforms.'
    ]
  },
  {
    version: '0.1.0-beta.3',
    date: '2026-12-27',
    intro: 'A gallery of everything you’ve claimed.',
    changes: [
      'Library has a Drops view with the picture of every drop you’ve claimed.',
      'Claimed Rust items can be seen turning.',
      'History has views for New, Claimed, Missed and Completed.',
      'Past campaigns are kept in full after Twitch stops listing them.',
      'Updates install automatically unless you turn that off.',
      'The classic interface is gone.'
    ]
  },
  {
    version: '0.1.0-beta.2',
    date: '2026-11-10',
    intro: 'A new interface, and a history of everything the app did.',
    changes: [
      'Up next puts every campaign in one queue, in an order you choose.',
      'Library has every game with its campaigns and drops.',
      'History shows what was watched, claimed and missed.',
      'You’re told when Twitch changes something the app depends on.'
    ]
  },
  {
    version: '0.1.0-beta.1',
    date: '2026-10-31',
    intro: 'The first version.',
    changes: ['Watches Twitch streams for you and claims the drops.']
  }
]

/**
 * The versions to show after an update, newest first: every one after `seen`, up to `current`.
 * When the last one seen isn't known (the app didn't keep track before 1.0.0), only the newest.
 */
export function unseenNotes(
  seen: string,
  current: string,
  all: readonly VersionNotes[] = VERSION_NOTES
): readonly VersionNotes[] {
  if (seen === current) return []
  const from = Math.max(
    0,
    all.findIndex((n) => n.version === current)
  )
  const until = all.findIndex((n) => n.version === seen)
  return all.slice(from, until === -1 ? from + 1 : until)
}

/** A version with nothing to show: it doesn't open the popup, and the list says so. */
export const hasNotes = (notes: VersionNotes): boolean =>
  (notes.highlights?.length ?? 0) + notes.changes.length + (notes.fixed?.length ?? 0) > 0

/**
 * The popup after an update: the installed version's notes, and the ones skipped on the way since
 * `seen`. Undefined when there's nothing to show.
 */
export function popupNotes(
  seen: string,
  current: string,
  all: readonly VersionNotes[] = VERSION_NOTES
): { notes: VersionNotes; since: string; also: readonly VersionNotes[] } | undefined {
  const [notes, ...older] = unseenNotes(seen, current, all)
  if (!notes || !hasNotes(notes)) return undefined
  return { notes, since: seen, also: older.filter(hasNotes) }
}

/** Release days are plain dates: shown as written, whatever the time zone. */
const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
export const releaseDay = (date: string): string => DAY.format(new Date(`${date}T00:00:00Z`))
