// Times, durations and numbers as the design writes them (its DATA.md, "Formats").
const MINUTE = 60_000
/** Nothing to show. */
export const NONE = '–'

/** Time left and needs: hours and minutes, without zeros. "22 m", "3 h", "10 h 4 m". */
export function hoursMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const hours = Math.floor(m / 60)
  const rest = m % 60
  if (hours === 0) return `${rest} m`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`
}

/** "Ends in": the same, rounded down to whole hours from 10 hours and whole days from 48. "2 h 40 m", "26 h", "9 d". */
export function duration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m >= 2880) return `${Math.floor(m / 1440)} d`
  return m >= 600 ? `${Math.floor(m / 60)} h` : hoursMinutes(m)
}

/** Time watched: days and hours. "8 d 4 h", "22 h". Under an hour, the minutes. */
export function timeWatched(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes))
  if (m < 60) return `${m} m`
  const days = Math.floor(m / 1440)
  const hours = Math.floor((m % 1440) / 60)
  if (days === 0) return `${hours} h`
  return hours === 0 ? `${days} d` : `${days} d ${hours} h`
}

/** Progress in the minutes of one drop: "38 / 60 min". From 10 hours in whole hours: "1 / 250 h". */
export const progressText = (watched: number, needed: number): string =>
  needed >= 600
    ? `${Math.floor(watched / 60)} / ${Math.floor(needed / 60)} h`
    : `${Math.floor(watched)} / ${Math.round(needed)} min`

/** What's left of one drop, in whole hours from 10. "22 m", "3 h 5 m", "248 h". */
export const dropLeft = (minutes: number): string =>
  minutes >= 600 ? `${Math.floor(minutes / 60)} h` : hoursMinutes(minutes)

const NUMBER = new Intl.NumberFormat('en-US')
/** Viewers: "2,184". */
export const count = (n: number): string => NUMBER.format(n)

/** How long ago something happened: "just now", "2 min ago", "3 h ago", "2 d ago". */
export function ago(iso: string, now: number): string {
  const minutes = Math.floor((now - Date.parse(iso)) / MINUTE)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  return minutes < 1440
    ? `${Math.floor(minutes / 60)} h ago`
    : `${Math.floor(minutes / 1440)} d ago`
}

/** Minutes from `now` until an ISO time (negative once it's past). */
export const minutesUntil = (iso: string, now: number): number => (Date.parse(iso) - now) / MINUTE

const FULL = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

/** "Saturday 7 November 2026, 10:00", for tooltips. */
export const fullDate = (iso: string): string => FULL.format(new Date(iso))
/** "Nov 7". */
export const shortDate = (iso: string): string => SHORT.format(new Date(iso))

/** Date headings for lists sorted by time, newest first. Weeks start on Monday. */
export type DateBucket =
  'today' | 'yesterday' | 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'older'

export const DATE_BUCKETS: readonly DateBucket[] = [
  'today',
  'yesterday',
  'thisWeek',
  'lastWeek',
  'thisMonth',
  'lastMonth',
  'older'
]

const DAY = 24 * 60 * MINUTE

export function dateBucket(iso: string, now: number): DateBucket {
  const at = Date.parse(iso)
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const startOfToday = today.getTime()
  if (at >= startOfToday) return 'today'
  if (at >= startOfToday - DAY) return 'yesterday'
  const weekStart = new Date(today)
  weekStart.setDate(today.getDate() - ((today.getDay() + 6) % 7))
  if (at >= weekStart.getTime()) return 'thisWeek'
  const lastWeekStart = new Date(weekStart)
  lastWeekStart.setDate(weekStart.getDate() - 7)
  if (at >= lastWeekStart.getTime()) return 'lastWeek'
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
  if (at >= monthStart.getTime()) return 'thisMonth'
  if (at >= new Date(today.getFullYear(), today.getMonth() - 1, 1).getTime()) return 'lastMonth'
  return 'older'
}

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })

/** "Today, 13:42", "Yesterday, 22:05", or "4 Nov, 17:30". */
export function whenLabel(iso: string, now: number): string {
  const bucket = dateBucket(iso, now)
  const time = TIME.format(new Date(iso))
  if (bucket === 'today') return `Today, ${time}`
  if (bucket === 'yesterday') return `Yesterday, ${time}`
  return `${shortDate(iso)}, ${time}`
}

const CLOCK = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const HOUR = new Intl.DateTimeFormat('en-US', { hour: 'numeric' })
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' })
const DAY_LABEL = new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric' })

/** "6:25 PM" today, "Wed 6:25 PM" on another day. */
export function clockTime(at: number, now: number): string {
  const time = CLOCK.format(at)
  const sameDay = new Date(at).toDateString() === new Date(now).toDateString()
  return sameDay ? time : `${WEEKDAY.format(at)} ${time}`
}
/** "6 PM". */
export const hourLabel = (at: number): string => HOUR.format(at)
/** "30 Wed", in the order the system's language writes it. */
export const dayLabel = (at: number): string => DAY_LABEL.format(at)

/** When something starts: "in 3 h" today, else "tomorrow" or "in 5 d". */
export function relativeStart(iso: string, now: number): string {
  const minutes = minutesUntil(iso, now)
  if (minutes < 1) return 'now'
  const midnight = (ms: number): number => new Date(ms).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(Date.parse(iso)) - midnight(now)) / DAY)
  if (days < 1) return `in ${duration(minutes)}`
  return days === 1 ? 'tomorrow' : `in ${days} d`
}

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
/** "Dec 17 – Jan 7". */
export const dateRange = (from: string, to: string): string =>
  `${DATE.format(new Date(from))} – ${DATE.format(new Date(to))}`
/** "Saturday". */
export const weekday = (at: number): string => WEEKDAY_LONG.format(at)
const WEEKDAY_LONG = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
