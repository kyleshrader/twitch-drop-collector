// Requests as the app and the browser make them.
import { createHash } from 'node:crypto'

import { serve } from '../src/app.js'
import { returnTo } from '../src/openid.js'
import { IP, ORIGIN, STEAM_ID, type World } from './fakes.js'

export const VERIFIER = 'v'.repeat(43)
export const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url')
export const SIGN_IN = { port: 51234, state: 's'.repeat(22), challenge: CHALLENGE }
export const QUERY = `port=${SIGN_IN.port}&state=${SIGN_IN.state}&challenge=${SIGN_IN.challenge}`

const headers = (extra: Record<string, string> = {}): Record<string, string> => ({
  'x-vercel-forwarded-for': IP,
  'x-vercel-ip-country': 'NZ',
  ...extra
})

export function start(world: World, query = QUERY, ip = IP): Promise<Response> {
  const request = new Request(`${ORIGIN}/api/start?${query}`, {
    headers: headers({ 'x-vercel-forwarded-for': ip })
  })
  return serve('start', request, world.deps)
}

/** What Steam appends to return_to after a sign-in. */
export function assertion(
  world: World,
  changes: Record<string, string | null> = {}
): URLSearchParams {
  const stamp = new Date(world.clock.now).toISOString().slice(0, 19)
  const identity = `https://steamcommunity.com/openid/id/${STEAM_ID}`
  const fields: Record<string, string | null> = {
    ns: 'http://specs.openid.net/auth/2.0',
    mode: 'id_res',
    op_endpoint: 'https://steamcommunity.com/openid/login',
    claimed_id: identity,
    identity,
    return_to: returnTo(ORIGIN, SIGN_IN),
    response_nonce: `${stamp}Zunique`,
    assoc_handle: '1234567890',
    signed: 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    sig: 'ZmFrZQ==',
    ...changes
  }
  const query = new URLSearchParams(QUERY)
  for (const [name, value] of Object.entries(fields)) {
    if (value !== null) query.set(`openid.${name}`, value)
  }
  return query
}

export function signInReturn(world: World, query = assertion(world)): Promise<Response> {
  const request = new Request(`${ORIGIN}/api/return?${query}`, { headers: headers() })
  return serve('return', request, world.deps)
}

export async function ticketFor(world: World): Promise<string> {
  const location = (await signInReturn(world)).headers.get('location')!
  return new URL(location).searchParams.get('ticket')!
}

export function games(
  world: World,
  body: unknown,
  extra: Record<string, string> = {}
): Promise<Response> {
  const request = new Request(`${ORIGIN}/api/games`, {
    method: 'POST',
    headers: headers({ 'content-type': 'application/json', ...extra }),
    body: typeof body === 'string' ? body : JSON.stringify(body)
  })
  return serve('games', request, world.deps)
}

export function metrics(world: World, key: string | null, query = ''): Promise<Response> {
  const request = new Request(`${ORIGIN}/api/metrics${query}`, {
    headers: headers(key === null ? {} : { authorization: `Bearer ${key}` })
  })
  return serve('metrics', request, world.deps)
}
