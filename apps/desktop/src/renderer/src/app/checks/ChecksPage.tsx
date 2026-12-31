// The design's App-Checks: Twitch checks and Kick checks. The last 30 days, the problems found
// with what was expected and what came, and the requests with a Test button each.
import { useMutation } from '@tanstack/react-query'
import type { ApiCallResult, ApiIssueView, SettingsView } from '@tdc/ipc-contract'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '../../ipc'
import { queuePatch, useNow, useSettingsPatch } from '../data'
import { PLATFORM_INFO, PLATFORMS, type Platform } from '../platform'
import { navigate, routeHref } from '../router'
import { Button } from '../ui/Button'
import { buttonClass } from '../ui/button-class'
import { Icon, type IconName } from '../ui/Icon'
import { PlatformMark } from '../ui/PlatformMark'
import { Spinner } from '../ui/Spinner'
import styles from './Checks.module.css'
import { copyText } from './copy'
import { platformPaused, useCheckActions, useCheckCalls, useCheckHealth, useChecks } from './data'
import {
  answeredRate,
  days,
  daysSummary,
  expectedAndGot,
  fieldLine,
  problemEffect,
  problemTitle,
  reportText,
  requestName,
  seenAt,
  wholeAnswer,
  type DayKind
} from './model'
import { text as t } from './text'

const COPIED_MS = 2000
const KINDS: readonly DayKind[] = ['ok', 'some', 'none', 'unchecked']
const SEVERITY_ICON = {
  error: 'circleX',
  warning: 'warn',
  info: 'info'
} as const satisfies Record<ApiIssueView['severity'], IconName>

function Bar(props: { kind: DayKind; title?: string; small?: boolean }): ReactNode {
  return (
    <span
      className={`${props.small ? styles['key'] : styles['day']} ${styles[props.kind]}`}
      title={props.title}
    />
  )
}

function Days(props: { platform: Platform }): ReactNode {
  const { platform } = props
  const health = useCheckHealth(platform)
  if (!health) return null
  const rate = answeredRate(health)
  return (
    <section className={styles['days']}>
      <div className={styles['daysHead']}>
        <h3>{t.days}</h3>
        {rate && <span>{t.rate(PLATFORM_INFO[platform].name, rate)}</span>}
      </div>
      <div className={styles['strip']} role="img" aria-label={daysSummary(platform, health)}>
        {days(health).map((d) => (
          <Bar key={d.date} kind={d.kind} title={d.label} />
        ))}
      </div>
      <div className={styles['legend']}>
        <span>{t.daysAgo}</span>
        <span className={styles['grow']} />
        {KINDS.map((kind) => (
          <span key={kind} className={styles['keyed']}>
            <Bar kind={kind} small />
            {t.keys[kind]}
          </span>
        ))}
        <span className={styles['grow']} />
        <span>{t.today}</span>
      </div>
    </section>
  )
}

function Problem(props: {
  platform: Platform
  issue: ApiIssueView
  open: boolean
  onToggle: () => void
  now: number
}): ReactNode {
  const { platform, issue, open, onToggle, now } = props
  const actions = useCheckActions(platform)
  const [all, setAll] = useState(false)
  const [copied, setCopied] = useState(false)
  const row = useRef<HTMLDivElement>(null)
  // Opened from a notification: bring it into view.
  const openedFirst = useRef(open)
  useEffect(() => {
    if (openedFirst.current) row.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])
  return (
    <div ref={row} className={styles['problem']} data-testid="api-issue" data-key-card="">
      <button
        type="button"
        className={styles['problemHead']}
        aria-expanded={open}
        onClick={() => {
          setAll(false)
          onToggle()
        }}
      >
        <Icon name="right" size={13} className={styles['chevron']} />
        <span className={`${styles['severity']} ${styles[issue.severity]}`}>
          <Icon name={SEVERITY_ICON[issue.severity]} size={12} />
          {t.severity[issue.severity]}
        </span>
        <span className={styles['grow']}>
          <span className={styles['problemTitle']}>{problemTitle(platform, issue)}</span>
          <span className={styles['effect']}>{problemEffect(platform, issue)}</span>
        </span>
        <span className={styles['seen']}>
          <span>{seenAt(issue.lastAt, now)}</span>
          <span>{t.times(issue.count)}</span>
        </span>
      </button>
      {open && (
        <div className={styles['detail']}>
          {(issue.checks.length ? issue.checks : [undefined]).map((check, i) => {
            const sides = check && expectedAndGot(check)
            return (
              <div key={check ? `${check.path}:${i}` : 'summary'} className={styles['check']}>
                <div className={styles['field']}>
                  <span className={styles['request']}>{issue.endpoint}</span>
                  <span>{check ? fieldLine(check) : issue.summary}</span>
                </div>
                {sides && (
                  <div className={styles['sides']}>
                    <div>
                      <h4>{t.expected}</h4>
                      <pre className={styles['code']} tabIndex={0}>
                        {sides.expected}
                      </pre>
                    </div>
                    <div>
                      <h4>{t.got}</h4>
                      <pre className={styles['code']} tabIndex={0}>
                        {sides.got}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
          {all && (
            <>
              <h4 className={styles['wholeHead']}>{t.wholeAnswer}</h4>
              <pre className={`${styles['code']} ${styles['whole']}`} tabIndex={0}>
                {wholeAnswer(issue)}
              </pre>
            </>
          )}
          <div className={styles['actions']}>
            <Button onClick={() => setCopied(copyText(reportText(platform, issue)))}>
              <Icon name={copied ? 'check' : 'copy'} size={13} />
              {copied ? t.copied : t.copy}
            </Button>
            <Button onClick={() => void actions.report(issue.id)}>
              <Icon name="bug" size={13} />
              {t.report}
            </Button>
            <Button variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? t.hideAll : t.showAll}
            </Button>
            <span className={styles['grow']} />
            <Button variant="ghost" onClick={() => void actions.dismiss(issue.id)}>
              {t.dismiss}
            </Button>
          </div>
          <div className={styles['leftOut']}>{t.leftOut}</div>
        </div>
      )}
    </div>
  )
}

type Test = 'waiting' | 'busy' | 'changed' | 'failed' | { ms: number }

const outcome = (result: ApiCallResult | undefined, changed: boolean): Test =>
  changed ? 'changed' : result?.ok ? { ms: Math.round(result.ms) } : 'failed'

function Result(props: { test: Test | undefined }): ReactNode {
  const { test } = props
  if (test === undefined) return <>{t.notTested}</>
  if (test === 'waiting') return <>{t.waiting}</>
  if (test === 'busy') {
    return (
      <>
        <Spinner size={12} />
        {t.testing}
      </>
    )
  }
  const [icon, label] =
    test === 'changed'
      ? (['warn', t.answerChanged] as const)
      : test === 'failed'
        ? (['circleX', t.testFailed] as const)
        : (['check', t.ok(test.ms)] as const)
  return (
    <>
      <Icon name={icon} size={13} />
      {label}
    </>
  )
}

function Requests(props: { platform: Platform }): ReactNode {
  const { platform } = props
  const names = useCheckCalls(platform)
  const { check } = useCheckActions(platform)
  const [tests, setTests] = useState<Readonly<Record<string, Test>>>({})
  const put = (name: string, test: Test): void => setTests((was) => ({ ...was, [name]: test }))
  const run = async (name: string): Promise<void> => {
    if (tests[name] === 'busy') return
    put(name, 'busy')
    const started = Date.now()
    try {
      const { results, issues } = await check(name)
      // Only a change this test saw: an older one may have gone away since.
      const changed = issues.issues.some(
        (i) =>
          i.endpoint === name &&
          (i.kind === 'shape' || i.kind === 'partial') &&
          Date.parse(i.lastAt) >= started
      )
      put(
        name,
        outcome(
          results.find((r) => r.endpoint === name),
          changed
        )
      )
    } catch {
      put(name, 'failed')
    }
  }
  // One after another.
  const runAll = async (): Promise<void> => {
    if (running) return
    setTests(Object.fromEntries(names.map((name) => [name, 'waiting'])))
    for (const name of names) await run(name)
  }
  // Test all does nothing while a test is under way.
  const running = Object.values(tests).some((test) => test === 'busy' || test === 'waiting')
  return (
    <section>
      <div className={styles['sectionHead']}>
        <h3>{t.requests}</h3>
        <span className={`${styles['muted']} ${styles['grow']}`}>{t.readsOnly}</span>
        <Button disabled={names.length === 0} onClick={() => void runAll()}>
          <Icon name="rotateCw" size={13} />
          {t.testAll}
        </Button>
      </div>
      {names.length > 0 && (
        <div className={styles['card']}>
          {names.map((name) => {
            const test = tests[name]
            const tone =
              test === 'changed' || test === 'failed'
                ? styles[test === 'changed' ? 'changedText' : 'failedText']
                : typeof test === 'object'
                  ? styles['okText']
                  : ''
            return (
              <div key={name} className={styles['call']} data-testid="api-call">
                <span className={styles['callName']}>{requestName(platform, name)}</span>
                <span className={styles['callId']}>{name}</span>
                <span className={`${styles['result']} ${tone}`} role="status">
                  <Result test={test} />
                </span>
                <Button
                  aria-label={t.testOne(requestName(platform, name))}
                  onClick={() => void run(name)}
                >
                  {t.test}
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function Checks(props: {
  platform: Platform
  issueId: string | undefined
  settings: SettingsView
}): ReactNode {
  const { platform, issueId, settings } = props
  const { name } = PLATFORM_INFO[platform]
  const issues = useChecks(platform)
  const now = useNow()
  const { save, saving } = useSettingsPatch()
  const openLogs = useMutation({ mutationFn: () => invoke('app:openLogsFolder') })
  // Only for trying the page out.
  const simulate = useMutation({ mutationFn: () => invoke('apiIssues:demo') })
  const [open, setOpen] = useState(issueId)
  const paused = platformPaused(settings, platform)
  return (
    <>
      <div className={styles['head']}>
        <h2>{t.title(name)}</h2>
        {import.meta.env.DEV && platform === 'twitch' && (
          <Button variant="ghost" onClick={() => simulate.mutate()}>
            {t.simulate}
          </Button>
        )}
        <Button onClick={() => openLogs.mutate()}>
          <Icon name="folder" size={13} />
          {t.openLogs}
        </Button>
        <Button
          variant={paused ? 'go' : 'plain'}
          disabled={saving}
          onClick={() => save(queuePatch(platform, { paused: !paused }))}
        >
          <Icon name={paused ? 'play' : 'pause'} size={13} />
          {paused ? t.resume(name) : t.pause(name)}
        </Button>
      </div>
      <p className={styles['lead']}>{t.lead(name)}</p>
      <Days platform={platform} />
      {issues && (
        <section className={styles['section']}>
          <div className={styles['sectionHead']}>
            <h3>{t.problems}</h3>
            {issues.issues.length > 0 && (
              <span className={styles['muted']}>{issues.issues.length}</span>
            )}
          </div>
          {issues.issues.length === 0 ? (
            <div className={styles['calm']}>
              <Icon name="check" className={styles['okText']} />
              {t.noProblems}
            </div>
          ) : (
            <div className={styles['card']}>
              {issues.issues.map((issue) => (
                <Problem
                  key={issue.id}
                  platform={platform}
                  issue={issue}
                  now={now}
                  open={open === issue.id}
                  onToggle={() => setOpen(open === issue.id ? undefined : issue.id)}
                />
              ))}
            </div>
          )}
        </section>
      )}
      <Requests platform={platform} />
    </>
  )
}

function NavItem(props: { platform: Platform; current: boolean }): ReactNode {
  const { platform, current } = props
  const count = useChecks(platform)?.issues.length ?? 0
  return (
    <button
      type="button"
      className={styles['navItem']}
      aria-current={current ? 'true' : undefined}
      data-key-active={current ? '' : undefined}
      onClick={() => navigate({ page: platform === 'kick' ? 'kickApi' : 'twitchApi' })}
    >
      <PlatformMark platform={platform} decorative />
      <span className={styles['grow']}>{PLATFORM_INFO[platform].name}</span>
      {count > 0 && (
        <span className={styles['count']} aria-label={t.problemCount(count)}>
          {count}
        </span>
      )}
    </button>
  )
}

export function ChecksPage(props: {
  platform: Platform
  /** A problem to show opened. */
  issueId: string | undefined
  settings: SettingsView
}): ReactNode {
  const { platform, issueId, settings } = props
  return (
    <div className={styles['page']} data-testid="checks-page">
      <nav className={styles['nav']} aria-label={t.heading}>
        <div className={styles['navHead']}>
          <a
            className={`${buttonClass('ghost')} ${styles['back']}`}
            href={routeHref({ page: 'settings' })}
            aria-label={t.back}
            title={t.settings}
          >
            <Icon name="back" />
          </a>
          <h1>{t.heading}</h1>
        </div>
        <div data-keys="list">
          {PLATFORMS.map((p) => (
            <NavItem key={p} platform={p} current={p === platform} />
          ))}
        </div>
      </nav>
      {/* Fresh for the other platform, or another problem asked for. */}
      <div className={styles['content']} key={`${platform}|${issueId ?? ''}`}>
        <Checks platform={platform} issueId={issueId} settings={settings} />
      </div>
    </div>
  )
}
