import { describe, expect, it } from 'vitest'
import { parseReleaseNotes } from './release-notes'

const RELEASE = `<p>What this version is about.</p>
<h3>Mini player</h3>
<p>A small window with what is collecting. Open it from Drops &amp; the arrow menu.</p>
<h3>Changed</h3>
<ul>
<li>Counts are <strong>squares</strong> now.</li>
<li>It&#39;s faster.</li>
</ul>
<h3>Fixed</h3>
<ul>
<li>The bell no longer repeats a warning you dismissed.</li>
</ul>
<h2>Download</h2>
<table><tr><td>Windows</td></tr></table>
<p>Found a problem?</p>
<ul><li>Not a change</li></ul>`

describe('parseReleaseNotes', () => {
  it('reads the highlights and both lists, and stops at the downloads', () => {
    expect(parseReleaseNotes(RELEASE, '2026-12-30T10:00:00.000Z')).toEqual({
      date: '2026-12-30',
      highlights: [
        {
          title: 'Mini player',
          text: 'A small window with what is collecting. Open it from Drops & the arrow menu.'
        }
      ],
      changes: ['Counts are squares now.', "It's faster."],
      fixed: ['The bell no longer repeats a warning you dismissed.']
    })
  })
  it('reads a bare list', () => {
    expect(parseReleaseNotes('<p>Intro</p><ul><li>One</li></ul>')).toEqual({
      highlights: [],
      changes: ['One'],
      fixed: []
    })
  })
  it.each([[null], [undefined], [''], ['<p>Only an intro</p>'], [[{ version: '1', note: 'x' }]]])(
    'has nothing to show for %j',
    (html) => expect(parseReleaseNotes(html)).toBeUndefined()
  )
})
