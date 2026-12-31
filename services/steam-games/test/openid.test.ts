import { describe, expect, it } from 'vitest'

import { ORIGIN, STEAM_ID, world } from './fakes.js'
import { assertion, QUERY, SIGN_IN, signInReturn, start } from './flow.js'

const target = (response: Response): URL => new URL(response.headers.get('location')!)

describe('start', () => {
  it('sends the browser to Steam with the fixed origin as realm and return_to', async () => {
    const w = world()
    const response = await start(w)
    const url = target(response)
    expect(response.status).toBe(302)
    expect(url.origin + url.pathname).toBe('https://steamcommunity.com/openid/login')
    expect(url.searchParams.get('openid.realm')).toBe(ORIGIN)
    expect(url.searchParams.get('openid.return_to')).toBe(`${ORIGIN}/api/return?${QUERY}`)
    expect(url.searchParams.get('openid.mode')).toBe('checkid_setup')
  })

  it.each([
    ['a low port', QUERY.replace('port=51234', 'port=80')],
    ['a port over 65535', QUERY.replace('port=51234', 'port=65536')],
    ['a host in the port', QUERY.replace('port=51234', 'port=1234%40evil.example')],
    ['a path in the port', QUERY.replace('port=51234', 'port=1234%2F..')],
    ['two ports', `${QUERY}&port=2000`],
    ['a short state', QUERY.replace(SIGN_IN.state, 'abc')],
    ['a URL as state', QUERY.replace(SIGN_IN.state, 'https%3A%2F%2Fevil.example')],
    ['no challenge', QUERY.replace(`&challenge=${SIGN_IN.challenge}`, '')]
  ])('answers 400, never a redirect, to %s', async (_name, query) => {
    const w = world()
    for (const response of [
      await start(w, query),
      await signInReturn(w, new URLSearchParams(query))
    ]) {
      expect(response.status).toBe(400)
      expect(response.headers.get('location')).toBeNull()
    }
    expect(w.steam).toEqual([])
  })

  it('takes no redirect target from the request', async () => {
    const w = world()
    const response = await start(w, `${QUERY}&redirect=https://evil.example&host=evil.example`)
    expect(target(response).searchParams.get('openid.return_to')).not.toContain('evil')
  })
})

describe('return', () => {
  it('confirms with Steam and sends a ticket to 127.0.0.1 only', async () => {
    const w = world()
    const url = target(await signInReturn(w))
    expect(url.origin).toBe(`http://127.0.0.1:${SIGN_IN.port}`)
    expect(url.pathname).toBe('/steam')
    expect(url.searchParams.get('state')).toBe(SIGN_IN.state)
    expect(url.searchParams.get('ticket')).toBeTruthy()
    expect(w.steam).toHaveLength(1)
    expect(String(w.steam[0]!.init?.body)).toContain('openid.mode=check_authentication')
  })

  const other = 'https://steamcommunity.com/openid/id/76561197960287931'
  it.each<[string, Record<string, string | null>]>([
    ['another mode', { mode: 'setup_needed' }],
    ['no namespace', { ns: null }],
    ['another op_endpoint', { op_endpoint: 'https://evil.example/openid/login' }],
    ['a return_to on another origin', { return_to: `https://evil.example/api/return?${QUERY}` }],
    ['a return_to for another port', { return_to: `${ORIGIN}/api/return?${QUERY}0` }],
    ['mismatched ids', { identity: other }],
    ['an id on another host', { claimed_id: `https://evil.example/openid/id/${STEAM_ID}` }],
    ['an id that is no SteamID', { claimed_id: 'https://steamcommunity.com/openid/id/1' }],
    [
      'an unsigned claimed_id',
      { signed: 'signed,op_endpoint,identity,return_to,response_nonce,assoc_handle' }
    ],
    [
      'an unsigned return_to',
      { signed: 'signed,op_endpoint,claimed_id,identity,response_nonce,assoc_handle' }
    ],
    ['a signed field that is missing', { assoc_handle: null }],
    ['an old nonce', { response_nonce: '2026-06-15T11:54:00Zunique' }],
    ['a nonce from the future', { response_nonce: '2026-06-15T12:05:00Zunique' }],
    ['a malformed nonce', { response_nonce: 'yesterday' }]
  ])('fails on %s without asking Steam', async (_name, changes) => {
    const w = world()
    const url = target(await signInReturn(w, assertion(w, changes)))
    expect(url.host).toBe(`127.0.0.1:${SIGN_IN.port}`)
    expect(url.searchParams.get('error')).toBe('failed')
    expect(url.searchParams.get('ticket')).toBeNull()
    expect(w.steam).toEqual([])
  })

  it('fails on a field given twice', async () => {
    const w = world()
    const query = assertion(w)
    query.append('openid.claimed_id', other)
    expect(target(await signInReturn(w, query)).searchParams.get('error')).toBe('failed')
  })

  it('fails when Steam says the signature is not its own', async () => {
    const w = world()
    w.isValid = false
    expect(target(await signInReturn(w)).searchParams.get('error')).toBe('failed')
  })

  it('says so when Steam can’t be asked', async () => {
    const w = world()
    const real = w.deps.fetch
    w.deps.fetch = async (input, init) => {
      if (String(input instanceof Request ? input.url : input).includes('steamcommunity.com')) {
        throw new Error('offline')
      }
      return real(input, init)
    }
    expect(target(await signInReturn(w)).searchParams.get('error')).toBe('unreachable')
  })

  it('accepts a sign-in once, even if Steam were to accept it again', async () => {
    const w = world()
    const query = assertion(w)
    await signInReturn(w, query)
    expect(target(await signInReturn(w, query)).searchParams.get('error')).toBe('failed')
    // Another instance has only Redis to remember it.
    w.deps.usedNonces.clear()
    expect(target(await signInReturn(w, query)).searchParams.get('error')).toBe('failed')
  })

  it('passes a cancel on', async () => {
    const w = world()
    const query = new URLSearchParams(`${QUERY}&openid.mode=cancel`)
    expect(target(await signInReturn(w, query)).searchParams.get('error')).toBe('cancelled')
  })

  it('says busy to the app when the address is over its allowance', async () => {
    const w = world()
    for (let i = 0; i < 10; i++) await start(w)
    const url = target(await start(w))
    expect(url.host).toBe(`127.0.0.1:${SIGN_IN.port}`)
    expect(url.searchParams.get('error')).toBe('busy')
  })

  it('keeps limiting from memory while Redis is down', async () => {
    const w = world()
    w.redisDown = true
    for (let i = 0; i < 10; i++) {
      expect(target(await start(w)).hostname).toBe('steamcommunity.com')
    }
    expect(target(await start(w)).searchParams.get('error')).toBe('busy')
    expect(target(await signInReturn(w)).searchParams.get('ticket')).toBeTruthy()
  })
})
