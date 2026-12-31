// Keys derived from SERVICE_SECRET, the sign-in ticket, and hashing for rate-limit keys.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const TICKET_SECONDS = 3600

export const STEAM_ID = /^7656\d{13}$/

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

export const ticketKey = (secret: string): Buffer => hmac(secret, 'ticket')

const addressKey = (secret: string): Buffer => hmac(secret, 'address')

export const sha256 = (data: string): string =>
  createHash('sha256').update(data).digest('base64url')

/** Compares hashes, so neither the content nor the length shows in the timing. */
export function sameText(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)))
}

export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

/** A fingerprint of an address or SteamID that changes every day. */
export function saltedHash(secret: string, day: string, value: string): string {
  return hmac(addressKey(secret), `${day}|${value}`).toString('base64url').slice(0, 22)
}

/** An address's lasting fingerprint, for the log and bans. Keyed: a plain hash is easily reversed. */
export const addressHash = (secret: string, address: string): string =>
  hmac(hmac(secret, 'log-address'), address).toString('base64url').slice(0, 22)

export function signTicket(secret: string, id: string, challenge: string, now: number): string {
  const exp = Math.floor(now / 1000) + TICKET_SECONDS
  const payload = Buffer.from(JSON.stringify({ id, c: challenge, exp })).toString('base64url')
  return `${payload}.${hmac(ticketKey(secret), payload).toString('base64url')}`
}

/** The SteamID in a ticket that is ours, current and matched by the verifier. */
export function readTicket(
  secret: string,
  ticket: string,
  verifier: string,
  now: number
): string | null {
  const [payload, signature, extra] = ticket.split('.')
  if (!payload || !signature || extra !== undefined) return null
  if (!sameText(signature, hmac(ticketKey(secret), payload).toString('base64url'))) return null
  try {
    const { id, c, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<
      string,
      unknown
    >
    if (typeof id !== 'string' || !STEAM_ID.test(id)) return null
    if (typeof exp !== 'number' || exp * 1000 <= now) return null
    if (typeof c !== 'string' || !sameText(c, sha256(verifier))) return null
    return id
  } catch {
    return null
  }
}
