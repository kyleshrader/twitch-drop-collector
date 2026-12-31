import type { ApiIssue, HttpClient, HttpRequest, KickClient } from '@tdc/api'
import { describe, expect, it, vi } from 'vitest'
import { createKickCalls, kickFinding, monitorKickHttp } from './kick-checks'

const reward = { id: 1, name: 'r', required_units: 60 }
const campaign = {
  id: 'c',
  name: 'n',
  status: 'active',
  starts_at: 'a',
  ends_at: 'b',
  category: { id: 1, name: 'Rust' },
  rewards: [reward]
}

function setup(status: number, body: string) {
  const http: HttpClient = {
    request: async () => ({ status, headers: new Headers(), text: body })
  }
  const issues: ApiIssue[] = []
  const answered = vi.fn()
  const monitored = monitorKickHttp(http, { report: (i) => issues.push(i), answered })
  const get = (url: string, extra: Partial<HttpRequest> = {}) =>
    monitored.request({ method: 'GET', url, ...extra })
  return { get, issues, answered }
}

describe('Kick checks', () => {
  it('counts an answer and finds nothing wrong with a good one', async () => {
    const { get, issues, answered } = setup(200, JSON.stringify({ data: [campaign] }))
    await get('https://web.kick.com/api/v1/drops/campaigns')
    expect(answered).toHaveBeenCalledWith('campaigns')
    expect(issues).toEqual([])
  })

  it('grades a changed list: all unreadable is an error, some a warning, a new state info', () => {
    expect(kickFinding('campaigns', { data: [{ id: 'c' }] })?.severity).toBe('error')
    expect(kickFinding('campaigns', { data: [campaign, {}] })?.severity).toBe('warning')
    expect(kickFinding('campaigns', { data: [{ ...campaign, status: 'soon' }] })?.severity).toBe(
      'info'
    )
  })

  it('reports a page instead of an answer', async () => {
    const { get, issues } = setup(403, '<html>')
    await get('https://kick.com/api/v2/channels/x')
    expect(issues[0]).toMatchObject({ source: 'kick', endpoint: 'channel', kind: 'http' })
  })

  it('says nothing about a refused session', async () => {
    const { get, issues } = setup(401, '{}')
    await get('https://web.kick.com/api/v1/drops/progress', {
      headers: { Authorization: 'Bearer x' }
    })
    expect(issues).toEqual([])
  })

  it('keeps none of the account’s text', async () => {
    const { get, issues } = setup(200, JSON.stringify({ username: 'me', email: 'me@x.test' }))
    await get('https://kick.com/api/v1/user')
    expect(issues).toHaveLength(1)
    expect(JSON.stringify(issues[0])).not.toContain('me@x.test')
  })

  it('tests the account calls only while signed in, and claims nothing', async () => {
    let signedIn = false
    const client = { watchInterval: vi.fn(async () => 60) } as unknown as KickClient
    const calls = createKickCalls({ client, signedIn: () => signedIn })
    expect(calls.names()).not.toContain('user')
    signedIn = true
    expect(calls.names()).toContain('progress')
    expect(calls.names()).not.toContain('claim')
    expect(await calls.run('settings')).toMatchObject([{ endpoint: 'settings', ok: true }])
  })
})
