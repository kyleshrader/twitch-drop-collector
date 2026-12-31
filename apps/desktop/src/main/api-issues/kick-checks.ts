// Kick checks: the record Twitch checks keep (api-issues.ts, api-health.ts), for Kick's requests.
// Watched at the HTTP level, so the answers are checked against what the Kick client reads.
import {
  KICK_SHAPES,
  shapeChecks,
  type ApiIssue,
  type ApiIssueSeverity,
  type ApiMonitor,
  type HttpClient,
  type HttpRequest,
  type HttpResponse,
  type KickClient
} from '@tdc/api'
import { z } from 'zod'
import type { ApiCallOutcome } from '../miner/runtime'
import { blankText } from './api-issues'

/** What each of Kick's requests is called here and on the Checks page. */
export function kickEndpointName(url: string): string {
  const path = new URL(url).pathname
  if (path.endsWith('/drops/campaigns')) return 'campaigns'
  if (path.endsWith('/drops/progress')) return 'progress'
  if (path.endsWith('/drops/claim')) return 'claim'
  if (path.endsWith('/livestreams')) return 'livestreams'
  if (path.includes('/subcategories/')) return 'category'
  if (path.includes('/channels/')) return 'channel'
  if (path.endsWith('/settings/global')) return 'settings'
  if (path.endsWith('/api/search')) return 'search'
  if (path.endsWith('/api/v1/user')) return 'user'
  if (path.endsWith('/viewer/v1/token')) return 'viewerToken'
  return 'other'
}

/** Campaign states the app knows; another one is read by its dates, so nothing needs doing. */
const CAMPAIGN_STATES = new Set(['active', 'upcoming', 'expired'])

type Finding = Pick<ApiIssue, 'severity' | 'kind' | 'summary' | 'checks'>

const shape = (
  severity: ApiIssueSeverity,
  what: string,
  schema: z.ZodType,
  body: unknown
): Finding | undefined => {
  const parsed = schema.safeParse(body)
  if (parsed.success) return undefined
  return {
    severity,
    kind: 'shape',
    summary: `Kick’s ${what} had an unexpected format`,
    checks: shapeChecks(schema, body, parsed.error)
  }
}

/** A list under `data`: all of it unreadable is an error, one odd entry is worked around. */
function list(what: string, item: z.ZodType, body: unknown): Finding | undefined {
  const whole = z.object({ data: z.array(z.unknown()).nullish() })
  const parsed = whole.safeParse(body)
  if (!parsed.success) return shape('error', what, whole, body)
  const entries = parsed.data.data ?? []
  const bad = entries.filter((e) => !item.safeParse(e).success).length
  if (!bad) return undefined
  return shape(
    bad === entries.length ? 'error' : 'warning',
    what,
    z.object({ data: z.array(item).nullish() }),
    body
  )
}

/** What an answer Kick gave says about its API; undefined when it's as expected. */
export function kickFinding(endpoint: string, body: unknown): Finding | undefined {
  switch (endpoint) {
    case 'campaigns': {
      const problem = list('campaign list', KICK_SHAPES.campaign, body)
      if (problem) return problem
      const entries = (body as { data?: { status: string }[] | null }).data ?? []
      const index = entries.findIndex((c) => !CAMPAIGN_STATES.has(c.status))
      return index < 0
        ? undefined
        : {
            severity: 'info',
            kind: 'shape',
            summary: 'Kick gave a campaign a state the app doesn’t know',
            checks: [
              {
                path: `data.${index}.status`,
                message: 'Not one of the known states',
                expected: [...CAMPAIGN_STATES],
                actual: entries[index]!.status
              }
            ]
          }
    }
    case 'progress':
      return list('progress list', KICK_SHAPES.progressEntry, body)
    case 'livestreams':
      return shape('error', 'channel list', KICK_SHAPES.livestreams, body)
    case 'channel':
      return shape('error', 'channel', KICK_SHAPES.channel, body)
    case 'settings':
      return shape('warning', 'settings', KICK_SHAPES.settings, body)
    case 'search':
      return shape('warning', 'search', KICK_SHAPES.search, body)
    case 'category':
      return shape('warning', 'category', KICK_SHAPES.category, body)
    case 'viewerToken':
      return shape('error', 'viewer token', KICK_SHAPES.viewerToken, body)
    case 'user':
      // Signed out, Kick answers {} rather than an error.
      return body && typeof body === 'object' && Object.keys(body).length === 0
        ? undefined
        : shape('error', 'account', KICK_SHAPES.user, body)
    default:
      return undefined
  }
}

function inspect(request: HttpRequest, response: HttpResponse): ApiIssue | undefined {
  const endpoint = kickEndpointName(request.url)
  const { status, text } = response
  const issue = (finding: Finding, body?: unknown): ApiIssue => ({
    ...finding,
    source: 'kick',
    endpoint,
    // What the account request answers is about the user: its shape only.
    ...(body !== undefined ? { response: endpoint === 'user' ? blankText(body) : body } : {})
  })
  let body: unknown
  try {
    body = text.trim() ? JSON.parse(text) : {}
  } catch {
    return issue({
      severity: 'error',
      kind: 'http',
      summary: `Kick blocked the request (HTTP ${status})`,
      checks: []
    })
  }
  if (status >= 400) {
    // A refused session, a game without its own address and a too broad search say nothing new.
    const signedIn = request.headers?.['Authorization'] !== undefined
    if (signedIn && (status === 401 || status === 403)) return undefined
    if (endpoint === 'category' || endpoint === 'search') return undefined
    return issue(
      {
        severity: endpoint === 'claim' ? 'warning' : 'error',
        kind: 'http',
        summary: `Kick answered ${status}`,
        checks: []
      },
      body
    )
  }
  const finding = kickFinding(endpoint, body)
  if (!finding) return undefined
  if (endpoint !== 'user') return issue(finding, body)
  return issue(
    {
      ...finding,
      checks: finding.checks.map((c) =>
        c.actual === undefined ? c : { ...c, actual: blankText(c.actual) }
      )
    },
    body
  )
}

/** The same requests, each counted for the 30 days and checked for changes. */
export function monitorKickHttp(http: HttpClient, monitor: ApiMonitor): HttpClient {
  return {
    async request(request) {
      const endpoint = kickEndpointName(request.url)
      // Offline or timed out says nothing about Kick, so a request that never got an answer
      // isn't counted; its 5xx answers are.
      const response = await http.request({
        ...request,
        onServerError: (status, attempt) => {
          request.onServerError?.(status, attempt)
          monitor.failed?.({
            endpoint,
            reason: `HTTP ${status}`,
            repeated: attempt > 1 || request.maxAttempts === 1
          })
        }
      })
      monitor.answered?.(endpoint)
      const found = inspect(request, response)
      if (found) monitor.report(found)
      return response
    }
  }
}

/** The read-only requests Test can run. Claiming and viewer tokens are never tried. */
export function createKickCalls(deps: { client: KickClient; signedIn: () => boolean }): {
  names(): string[]
  run(only?: string): Promise<ApiCallOutcome[]>
} {
  const { client, signedIn } = deps
  const names = (): string[] => [
    'campaigns',
    'livestreams',
    'channel',
    'search',
    'settings',
    ...(signedIn() ? ['user', 'progress'] : [])
  ]
  // The channel calls need something to ask about: taken from the calls before them.
  const busiest = async (): Promise<{ slug: string } | undefined> => {
    const live = (await client.campaigns()).find((c) => c.status === 'active')
    return live ? (await client.liveChannels(live.category.id))[0] : undefined
  }
  const calls: Record<string, () => Promise<unknown>> = {
    campaigns: () => client.campaigns(),
    livestreams: async () => {
      const campaign = (await client.campaigns()).find((c) => c.status === 'active')
      return campaign ? client.liveChannels(campaign.category.id) : []
    },
    channel: async () => {
      const found = await busiest()
      return found ? client.channel(found.slug) : {}
    },
    search: () => client.searchCategories('rust', 5),
    settings: () => client.watchInterval(),
    user: () => client.user(),
    progress: () => client.progress()
  }
  return {
    names,
    async run(only) {
      const wanted = names().filter((name) => only === undefined || name === only)
      const outcomes: ApiCallOutcome[] = []
      for (const endpoint of wanted) {
        const start = Date.now()
        try {
          const response = await calls[endpoint]!()
          outcomes.push({
            endpoint,
            ok: true,
            ms: Date.now() - start,
            response: endpoint === 'user' ? blankText(response) : response
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          outcomes.push({ endpoint, ok: false, ms: Date.now() - start, error: message })
        }
      }
      return outcomes
    }
  }
}
