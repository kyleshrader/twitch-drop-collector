// The GitHub release's text for this version, from the notes the app shows
// (src/renderer/src/app/notes/versions.ts), with the downloads. Prints Markdown.
// Fails when the version has no notes or no release day, which stops the release.
import { readFileSync } from 'node:fs'
import { VERSION_NOTES } from '../src/renderer/src/app/notes/versions.ts'

const { version, homepage } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8')
)
const notes = VERSION_NOTES.find((n) => n.version === version)
if (!notes?.date) {
  console.error(
    notes
      ? `${version} has no date in versions.ts. Add the release day.`
      : `${version} has no notes in versions.ts.`
  )
  process.exit(1)
}

const name = 'stream-drop-collector'
const link = (file) => `[${file}](${homepage}/releases/download/v${version}/${file})`
const deb = `${name}_${version}_amd64.deb`
// The app reads these headings and lists back, to show what's in an update before it's installed
// (src/main/updates/release-notes.ts).
const list = (title, items) =>
  items.length > 0 ? [`### ${title}`, '', ...items.map((c) => `- ${c}`), ''] : []
const lines = [
  notes.intro,
  '',
  ...(notes.highlights ?? []).flatMap((h) => [`### ${h.title}`, '', h.text, '']),
  ...list('Changed', notes.changes),
  ...list('Fixed', notes.fixed ?? []),
  '## Download',
  '',
  '| Platform | Download | Notes |',
  '| --- | --- | --- |',
  `| **Windows** 10 and 11 (64-bit) | ${link(`${name}-${version}-setup.exe`)} | Updates itself. |`,
  `| **macOS** (Apple Silicon) | ${link(`${name}-${version}.dmg`)} | Drag to Applications. |`,
  `| **Linux** (x64), any distribution | ${link(`${name}-${version}.AppImage`)} | Make it executable and run it. Updates itself. |`,
  `| **Debian and Ubuntu** (x64) | ${link(deb)} | \`sudo apt install ./${deb}\` |`,
  '',
  '> **These builds aren’t code-signed.** On Windows, SmartScreen may say “Windows protected your PC”: choose **More info**, then **Run anyway**. On macOS, allow the app in System Settings → Privacy & Security the first time. An unsigned Mac app can’t update itself, so download new versions from here.',
  '',
  `Found a problem? [Open an issue](${homepage}/issues).`
]
console.log(lines.join('\n'))
