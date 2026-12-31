// Renders the trailer's graphics to PNG from HTML (in an offscreen Electron window, so they use
// the app's own fonts and colours): the background, the window's mask and edge, each
// scene's header, the music credit, and the title and end cards.
//
//   node media/trailer/overlays.mjs
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { APP_SCENES, FRAME, MUSIC, WINDOW } from './scenes.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = join(here, '..', '..')
const out = join(here, 'out', 'overlays')
const htmlDir = join(out, 'html')
mkdirSync(htmlDir, { recursive: true })

const require = createRequire(join(root, 'e2e', 'package.json'))
const electron = require('electron')
// The app's font, and the site's for the headings.
const fontFile = (...path) => pathToFileURL(join(root, ...path)).href
const INTER = fontFile(
  'node_modules',
  '@fontsource-variable',
  'inter',
  'files',
  'inter-latin-wght-normal.woff2'
)
const ARCHIVO = fontFile('site', 'fonts', 'archivo.woff2')
const logo = readFileSync(join(root, 'apps', 'desktop', 'build', 'icon.svg'), 'utf8')

export const COLOURS = {
  bg: '#17181e',
  text: '#f3f3f6',
  muted: '#b7b9c4',
  twitch: '#b79aff',
  kick: '#74df42',
  ink: '#0e0f13'
}

const page = (body, css = '') => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url('${INTER}') format('woff2'); font-weight: 100 900; }
@font-face { font-family: Archivo; src: url('${ARCHIVO}') format('woff2'); font-weight: 100 900; }
h1, .band { font-family: Archivo, sans-serif; font-weight: 800; letter-spacing: -.03em; }
* { box-sizing: border-box; margin: 0; }
html, body { background: transparent; width: 100%; height: 100%; overflow: hidden; }
body { font-family: Inter, sans-serif; color: ${COLOURS.text}; -webkit-font-smoothing: antialiased; }
${css}
</style></head><body>${body}</body></html>`

const jobs = []
function job(name, html, width = FRAME.width, height = FRAME.height) {
  const file = join(htmlDir, `${name}.html`)
  writeFileSync(file, html)
  jobs.push({ html: file, out: join(out, `${name}.png`), width, height })
}

const { x, y, width, height } = WINDOW

// The stage: the app's ground, the window's shadow, and Twitch and Kick along the bottom edge.
job(
  'background',
  page(
    `<div class="plate"></div><i class="twitch"></i><i class="kick"></i>`,
    `body { background: ${COLOURS.ink}; }
i { position: absolute; bottom: 0; width: 50%; height: 14px; }
.twitch { left: 0; background: ${COLOURS.twitch}; }
.kick { right: 0; background: ${COLOURS.kick}; }
.plate { position: absolute; left: ${x}px; top: ${y}px; width: ${width}px; height: ${height}px;
  border-radius: 12px; background: ${COLOURS.bg}; box-shadow: 0 24px 70px rgba(0,0,0,.6); }`
  )
)

// The window's rounded corners (a mask for the recording) and its fine edge highlight.
job(
  'mask',
  page(
    `<div></div>`,
    `body { background: #000; } div { position: absolute; inset: 0; border-radius: 12px; background: #fff; }`
  ),
  width,
  height
)
job(
  'edge',
  page(
    `<div></div>`,
    `div { position: absolute; left: ${x}px; top: ${y}px; width: ${width}px; height: ${height}px; border-radius: 12px;
  box-shadow: inset 0 0 0 1px rgba(255,255,255,.09), 0 0 0 1px rgba(0,0,0,.6); }`
  )
)

// Each scene's header, above the window.
for (const scene of APP_SCENES) {
  job(
    `header-${scene.id}`,
    page(
      `<h1>${scene.header}</h1>${scene.sub ? `<p>${scene.sub}</p>` : ''}`,
      `body { display: flex; flex-direction: column; justify-content: center; gap: 6px; padding: 6px ${x}px 0; }
h1 { font-size: 56px; line-height: 1.05; }
p { font-size: 26px; line-height: 1.3; color: ${COLOURS.muted}; }`
    ),
    FRAME.width,
    WINDOW.y
  )
}

// The music credit, bottom right, under the window (MUSIC in scenes.mjs).
job(
  'music',
  page(
    `<div class="credit"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M9 18V5l12-2v13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6" cy="18" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="16" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg><div><b>${MUSIC.title}</b> · ${MUSIC.artist}<small>${MUSIC.licence} · ${MUSIC.source}</small></div></div>`,
    `.credit { position: absolute; right: ${FRAME.width - x - width}px; top: 26px; display: flex; align-items: center; gap: 12px;
  color: ${COLOURS.muted}; font-size: 18px; line-height: 1.3; }
.credit svg { flex: none; }
.credit b { color: ${COLOURS.text}; font-weight: 650; }
.credit small { display: block; font-size: 14px; }`
  ),
  FRAME.width,
  100
)

// The title and end cards: the name and a line, over Twitch and Kick.
const card = (body, css = '') =>
  page(
    `<div class="main">${body}</div><div class="band"><span>Twitch</span><span>Kick</span></div>`,
    `body { display: flex; flex-direction: column; background: ${COLOURS.bg}; }
.main { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 40px; padding: 0 120px; }
.name { display: flex; align-items: center; gap: 26px; font-family: Archivo; font-weight: 800; font-size: 54px; letter-spacing: -.02em; }
.name svg { width: 88px; height: 88px; }
h1 { font-size: 116px; line-height: .98; max-width: 1640px; text-wrap: balance; }
p { font-size: 38px; line-height: 1.4; color: ${COLOURS.muted}; }
p b { display: block; color: ${COLOURS.text}; font-weight: 600; }
.band { display: flex; font-size: 78px; color: ${COLOURS.ink}; }
.band span { flex: 1; padding: 34px 120px; }
.band span:first-child { background: ${COLOURS.twitch}; }
.band span:last-child { background: ${COLOURS.kick}; }
${css}`
  )
const name = `<div class="name">${logo}Stream Drop Collector</div>`
const promise = `${name}<h1>Collect Twitch and Kick drops automatically, without watching the streams</h1>`
job('title', card(promise))
job(
  'end',
  card(
    `${name}<h1>Free for Windows, macOS and Linux</h1><p><b>kyleshrader.github.io/stream-drop-collector</b></p>`
  )
)

// The link preview (site/media/social.png), also the repository's social image.
job(
  'social',
  card(
    promise,
    `.main { padding: 0 72px; gap: 32px; }
.name { font-size: 36px; gap: 18px; }
.name svg { width: 60px; height: 60px; }
h1 { font-size: 74px; }
.band { font-size: 52px; }
.band span { padding: 28px 72px; }`
  ),
  1280,
  640
)

// The README's banner, at twice its size there.
job(
  'banner',
  card(
    promise,
    `body { border-radius: 16px; }
.main { padding: 0 72px; gap: 28px; }
.name { font-size: 40px; gap: 22px; }
.name svg { width: 66px; height: 66px; }
h1 { font-size: 80px; }
.band { font-size: 44px; }
.band span { padding: 24px 72px; }`
  ),
  1800,
  540
)

const jobsFile = join(out, 'jobs.json')
writeFileSync(jobsFile, JSON.stringify(jobs))
execFileSync(electron, [join(here, 'render.cjs'), jobsFile], { stdio: 'inherit' })
for (const image of ['social.png', 'banner.png']) {
  copyFileSync(join(out, image), join(root, 'site', 'media', image))
}
console.log(`${jobs.length} overlays in ${out}`)
