// Reads what's in a version from its GitHub release. The update feed carries the release's text as
// HTML, so nothing more is asked for. The text is the one scripts/release-notes.mjs writes; only
// plain text is taken from it, never markup.
import type { UpdateNotes } from '@tdc/ipc-contract'

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
}
const MAX_ITEMS = 50
const MAX_TEXT = 1000

const decode = (text: string): string =>
  text.replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, name: string) => {
    if (!name.startsWith('#')) return ENTITIES[name.toLowerCase()] ?? whole
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })

const plain = (html: string): string =>
  decode(html.replace(/<[^>]*>/g, ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT)

/** Undefined when the release has nothing the app can show. */
export function parseReleaseNotes(html: unknown, releasedAt?: string): UpdateNotes | undefined {
  if (typeof html !== 'string') return undefined
  const highlights: UpdateNotes['highlights'] = []
  const changes: string[] = []
  const fixed: string[] = []
  let heading: string | undefined
  for (const [, tag, inner] of html.matchAll(/<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const text = plain(inner!)
    const kind = tag!.toLowerCase()
    if (kind.startsWith('h')) {
      // The downloads, and what follows them, are for people on GitHub.
      if (/^downloads?$/i.test(text)) break
      heading = text
    } else if (kind === 'li') {
      const list = /^fixed$/i.test(heading ?? '') ? fixed : changes
      if (text && list.length < MAX_ITEMS) list.push(text)
    } else if (heading && text && highlights.length < MAX_ITEMS) {
      const last = highlights.at(-1)
      if (last?.title === heading) last.text = `${last.text} ${text}`.slice(0, MAX_TEXT)
      else highlights.push({ title: heading, text })
    }
  }
  if (highlights.length + changes.length + fixed.length === 0) return undefined
  const date = /^\d{4}-\d\d-\d\d/.exec(releasedAt ?? '')?.[0]
  return { ...(date ? { date } : {}), highlights, changes, fixed }
}
