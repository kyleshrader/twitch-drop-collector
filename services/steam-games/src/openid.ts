// Steam's sign-in (OpenID 2.0). It only says who the user is.
import { STEAM_ID } from './secrets.js'
import { timed, type SteamStats } from './steam.js'

export const STEAM_LOGIN = 'https://steamcommunity.com/openid/login'
const OPENID_NS = 'http://specs.openid.net/auth/2.0'
const IDENTIFIER_SELECT = `${OPENID_NS}/identifier_select`
const IDENTITY = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d+)$/
const NONCE = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)[\x21-\x7e]{0,200}$/
const NONCE_MAX_AGE_MS = 300_000
const CLOCK_SKEW_MS = 60_000
const MUST_BE_SIGNED = [
  'signed',
  'op_endpoint',
  'claimed_id',
  'identity',
  'return_to',
  'response_nonce',
  'assoc_handle'
]

export interface SignIn {
  port: number
  state: string
  challenge: string
}

function single(query: URLSearchParams, name: string): string | null {
  const values = query.getAll(name)
  return values.length === 1 ? values[0]! : null
}

export function parseSignIn(query: URLSearchParams): SignIn | null {
  const port = single(query, 'port')
  const state = single(query, 'state')
  const challenge = single(query, 'challenge')
  if (!port || !/^[1-9]\d{3,4}$/.test(port)) return null
  const number = Number(port)
  if (number < 1024 || number > 65535) return null
  if (!state || !/^[A-Za-z0-9_-]{22}$/.test(state)) return null
  if (!challenge || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return null
  return { port: number, state, challenge }
}

/** The only place the app is ever sent: its own listener on this machine. */
export function appUrl(
  { port, state }: SignIn,
  result: { ticket: string } | { error: string }
): string {
  return `http://127.0.0.1:${port}/steam?${new URLSearchParams({ state, ...result })}`
}

export function returnTo(origin: string, { port, state, challenge }: SignIn): string {
  return `${origin}/api/return?port=${port}&state=${state}&challenge=${challenge}`
}

export function loginUrl(origin: string, signIn: SignIn): string {
  return `${STEAM_LOGIN}?${new URLSearchParams({
    'openid.ns': OPENID_NS,
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnTo(origin, signIn),
    'openid.realm': origin,
    'openid.identity': IDENTIFIER_SELECT,
    'openid.claimed_id': IDENTIFIER_SELECT
  })}`
}

/** Checks everything that can be checked without asking Steam. */
export function checkAssertion(
  query: URLSearchParams,
  expectedReturnTo: string,
  now: number
): { id: string; nonce: string } | null {
  const openid = new Map<string, string>()
  for (const [key, value] of query) {
    if (!key.startsWith('openid.')) continue
    if (openid.has(key)) return null
    openid.set(key, value)
  }
  const field = (name: string): string => openid.get(`openid.${name}`) ?? ''

  if (field('ns') !== OPENID_NS || field('mode') !== 'id_res') return null
  if (field('op_endpoint') !== STEAM_LOGIN) return null
  if (field('return_to') !== expectedReturnTo) return null

  const id = IDENTITY.exec(field('claimed_id'))?.[1]
  if (!id || !STEAM_ID.test(id) || field('identity') !== field('claimed_id')) return null

  const signed = field('signed').split(',')
  if (!MUST_BE_SIGNED.every((name) => signed.includes(name))) return null
  if (!signed.every((name) => openid.has(`openid.${name}`))) return null

  const nonce = field('response_nonce')
  const age = now - Date.parse(NONCE.exec(nonce)?.[1] ?? '')
  if (!(age < NONCE_MAX_AGE_MS && age > -CLOCK_SKEW_MS)) return null

  return { id, nonce }
}

/** Asks Steam, at its fixed address, whether it really sent these fields. */
export async function confirmWithSteam(
  query: URLSearchParams,
  fetcher: typeof fetch,
  now: () => number,
  stats: SteamStats
): Promise<boolean> {
  const body = new URLSearchParams([...query].filter(([key]) => key.startsWith('openid.')))
  body.set('openid.mode', 'check_authentication')
  const text = await timed(stats, now, async () => {
    const response = await fetcher(STEAM_LOGIN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    })
    if (!response.ok) throw new Error('steam')
    return response.text()
  })
  return text.split('\n').includes('is_valid:true')
}
