// The caller's address, from the header Vercel overwrites (a client can't set it).
import { isIPv4, isIPv6 } from 'node:net'

export function clientIp(headers: Headers): string {
  const value = headers.get('x-vercel-forwarded-for') ?? headers.get('x-real-ip') ?? ''
  return value.split(',')[0]!.trim()
}

/** IPv4 as it is; IPv6 by its /64, which one customer usually holds all of. */
export function groupAddress(ip: string): string {
  if (isIPv4(ip)) return ip
  const address = ip.split('%')[0]!
  if (!isIPv6(address)) return 'unknown'

  // A trailing dotted quad is the last two groups.
  const plain = address.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_, a, b, c, d) => {
    const hex = (high: string, low: string): string =>
      (Number(high) * 256 + Number(low)).toString(16)
    return `${hex(a, b)}:${hex(c, d)}`
  })
  const [head = '', tail] = plain.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length
  const groups = [...left, ...Array<string>(zeros).fill('0'), ...right].map((g) => parseInt(g, 16))

  // ::ffff:a.b.c.d is an IPv4 caller.
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return [groups[6]!, groups[7]!].flatMap((g) => [g >> 8, g & 255]).join('.')
  }
  return `${groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(':')}::/64`
}
