// Checks the Settings page's proxy field accepts only what the settings do.

/** A proxy address the settings accept: empty, or http(s) or socks(5) with a host. */
export function validProxy(value: string): boolean {
  if (value === '') return true
  try {
    const url = new URL(value)
    return /^(https?|socks5?):$/.test(url.protocol) && url.hostname !== ''
  } catch {
    return false
  }
}
