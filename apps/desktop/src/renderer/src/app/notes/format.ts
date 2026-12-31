// How What's new writes versions and release days. The days are plain dates: shown as written,
// whatever the time zone.
const LONG = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const at = (date: string): Date => new Date(`${date}T00:00:00Z`)

/** "December 28". */
export const longDay = (date: string): string => LONG.format(at(date))
/** "Dec 28". */
export const shortDay = (date: string): string => SHORT.format(at(date))
/** A version in a sentence, without a last zero: "1.0.0" → "1.0", "45.1.0" → "45.1". */
export const shortVersion = (version: string): string => version.replace(/^(\d+\.\d+)\.0$/, '$1')
