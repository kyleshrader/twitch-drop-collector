// What the Checks page works out: the 30 days, how a problem is worded, and the copied report.
// Pure, so it's unit-tested apart from the screen.
import type { ApiCheckView, ApiHealthView, ApiIssueView } from '@tdc/ipc-contract'
import { whenLabel } from '../format'
import { PLATFORM_INFO, type Platform } from '../platform'
import { text as t } from './text'

export const requestName = (platform: Platform, endpoint: string): string =>
  t.names[platform][endpoint] ?? endpoint

// ---- the last 30 days ----

export type DayKind = 'ok' | 'some' | 'none' | 'unchecked'
export interface Day {
  date: string
  kind: DayKind
  /** Shown on pointing at its bar. */
  label: string
}

const local = (date: string): Date => {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  return new Date(year, month - 1, day)
}
const DAY = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' })
const dayName = (date: string): string => DAY.format(local(date))

/** Hours of an outage that fell on a day. */
function downHours(outages: ApiHealthView['outages'], date: string): number {
  const start = local(date).getTime()
  const end = new Date(start).setDate(local(date).getDate() + 1)
  const ms = outages.reduce(
    (sum, o) =>
      sum +
      Math.max(0, Math.min(end, Date.parse(o.endAt)) - Math.max(start, Date.parse(o.startAt))),
    0
  )
  return Math.round(ms / 3_600_000)
}

export function days(health: ApiHealthView): Day[] {
  return health.days.map(({ date, ok, failed, outage }) => {
    const name = dayName(date)
    if (outage) {
      return { date, kind: 'none', label: t.dayNone(name, downHours(health.outages, date)) }
    }
    if (failed > 0) return { date, kind: 'some', label: t.daySome(name, failed, ok + failed) }
    if (ok > 0) return { date, kind: 'ok', label: t.dayOk(name) }
    return { date, kind: 'unchecked', label: t.dayUnchecked(name) }
  })
}

/** "99.2%"; "100%" only when nothing failed; undefined before any request. */
export function answeredRate(health: ApiHealthView): string | undefined {
  const ok = health.days.reduce((n, d) => n + d.ok, 0)
  const failed = health.days.reduce((n, d) => n + d.failed, 0)
  if (ok + failed === 0) return undefined
  if (failed === 0) return '100%'
  return `${Math.min(99.9, (ok / (ok + failed)) * 100).toFixed(1)}%`
}

const listed = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`

/** The bars in words, for a screen reader. */
export function daysSummary(platform: Platform, health: ApiHealthView): string {
  const { name } = PLATFORM_INFO[platform]
  const on = (kind: DayKind): string[] =>
    days(health)
      .filter((d) => d.kind === kind)
      .map((d) => dayName(d.date))
  const some = on('some')
  const none = on('none')
  if (some.length + none.length === 0) return t.allDays(name)
  return [
    some.length ? t.failedDays(listed(some)) : '',
    none.length ? t.downDays(name, listed(none)) : ''
  ]
    .filter(Boolean)
    .join('. ')
}

// ---- problems ----

export function problemTitle(platform: Platform, issue: ApiIssueView): string {
  const request = requestName(platform, issue.endpoint)
  if (issue.severity === 'info') return t.newField(request)
  return issue.kind === 'error' || issue.kind === 'http' ? t.failed(request) : t.changed(request)
}

/** What it means for the user. */
export function problemEffect(platform: Platform, issue: ApiIssueView): string {
  if (issue.severity === 'info') return t.nothingToDo
  if (issue.severity === 'warning') return t.couldStop
  if (/search/i.test(issue.endpoint)) return t.noAdding(PLATFORM_INFO[platform].name)
  // The design words no other error: what was found says it.
  return issue.summary
}

/** "data.campaigns.0.endAt" → "data.campaigns[0].endAt" */
export const fieldName = (path: string): string => path.replace(/\.(\d+)(?=\.|$)/g, '[$1]')

type TypeName = keyof typeof t.types
const isType = (value: unknown): value is TypeName =>
  typeof value === 'string' && Object.hasOwn(t.types, value)
const typeOf = (value: unknown): TypeName | undefined => {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return isType(typeof value) ? (typeof value as TypeName) : undefined
}
const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
const wantedType = (expected: unknown): TypeName | undefined => {
  const found = record(expected)?.['type'] ?? expected
  // One that may be null: ["string", "null"].
  const type: unknown = Array.isArray(found) ? found.find((name) => name !== 'null') : found
  if (type === 'integer') return 'number'
  return isType(type) ? type : undefined
}

export function fieldLine(check: ApiCheckView): string {
  const field = fieldName(check.path)
  if (check.missing) return t.isMissing(field)
  const got = typeOf(check.actual)
  const wanted = wantedType(check.expected)
  return got && wanted && got !== wanted
    ? t.wrongType(field, t.types[got], t.types[wanted])
    : t.fieldMessage(field, check.message)
}

/** The expected schema as a sample of what should have come. */
function sample(schema: unknown): unknown {
  const node = record(schema)
  // A description instead of a schema: a type's name reads like the others.
  if (!node) return wantedType(schema) === 'string' ? 'text' : schema
  const options = (node['anyOf'] ?? node['oneOf']) as unknown[] | undefined
  if (options) return sample(options.find((o) => record(o)?.['type'] !== 'null') ?? options[0])
  const properties = record(node['properties'])
  if (properties) {
    return Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, sample(v)]))
  }
  if (node['items']) return [sample(node['items'])]
  if (node['enum']) return (node['enum'] as unknown[]).join(' or ')
  if ('const' in node) return node['const']
  const type = wantedType(node)
  if (!type) return node
  return type === 'string' ? 'text' : type === 'null' ? null : t.types[type]
}

const json = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2)

/** A field's value under its own name, as the design shows it: { "endAt": … }. */
function underName(path: string, value: unknown): string {
  const key = path.split('.').at(-1) ?? ''
  return key === '' || key === '(root)' || /^\d+$/.test(key)
    ? json(value)
    : JSON.stringify({ [key]: value }, null, 2)
}

export function expectedAndGot(check: ApiCheckView): { expected: string; got: string } {
  return {
    expected:
      check.expected === undefined ? check.message : underName(check.path, sample(check.expected)),
    got: check.missing ? t.missing : underName(check.path, check.actual ?? null)
  }
}

export const wholeAnswer = (issue: ApiIssueView): string =>
  issue.response === undefined ? t.missing : json(issue.response)

/** "Today, 1:52 PM" */
export const seenAt = (iso: string, now: number): string => whenLabel(iso, now)

/** Copy report: only what main already redacted. */
export function reportText(platform: Platform, issue: ApiIssueView): string {
  return [
    `${PLATFORM_INFO[platform].name}: ${problemTitle(platform, issue)}`,
    `Request: ${issue.endpoint}`,
    issue.summary,
    `Seen: ${t.times(issue.count)}, first ${issue.firstAt}, last ${issue.lastAt}`,
    ...issue.checks.flatMap((check) => {
      const { expected, got } = expectedAndGot(check)
      return ['', fieldLine(check), `${t.expected}:`, expected, `${t.got}:`, got]
    }),
    '',
    `${t.wholeAnswer}:`,
    wholeAnswer(issue)
  ].join('\n')
}
