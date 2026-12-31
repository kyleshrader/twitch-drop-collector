/* global document */
// Downloads: the newest version's files from GitHub, and the visitor's own system on the main
// button. The page's own links (to the version it was published with) stay if GitHub can't be
// reached.
const REPO = 'kyleshrader/stream-drop-collector'
const KINDS = {
  win: { name: 'Windows', match: /-setup\.exe$/i },
  mac: { name: 'macOS', match: /\.dmg$/i },
  appimage: { name: 'Linux', match: /\.AppImage$/i },
  deb: { name: 'Debian and Ubuntu', match: /\.deb$/i }
}
const fileLink = (kind) => document.querySelector(`[data-kind="${kind}"]`)

/** The visitor's system, when it's one there's a download for. */
function detect() {
  const platform =
    (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ''
  const agent = navigator.userAgent
  if (/android|iphone|ipad/i.test(agent)) return undefined
  if (/win/i.test(platform)) return 'win'
  // An iPad can call itself a Mac; Macs have no touch screen.
  if (/mac/i.test(platform)) return navigator.maxTouchPoints > 1 ? undefined : 'mac'
  if (/linux/i.test(platform)) return /debian|ubuntu/i.test(agent) ? 'deb' : 'appimage'
  return undefined
}

/** The newest release with files, a finished one before a pre-release. */
async function newestFiles() {
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`)
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`)
  const releases = (await response.json()).filter((r) => !r.draft && r.assets.length > 0)
  const newest = releases.find((r) => !r.prerelease) || releases[0]
  return newest ? newest.assets : []
}

function labelButtons() {
  const kind = detect()
  if (!kind) return
  for (const button of document.querySelectorAll('[data-download]')) {
    button.href = fileLink(kind).href
    button.textContent = `Download for ${KINDS[kind].name}`
  }
}

labelButtons()
newestFiles()
  .then((assets) => {
    for (const [kind, { match }] of Object.entries(KINDS)) {
      const asset = assets.find((a) => match.test(a.name))
      if (asset) fileLink(kind).href = asset.browser_download_url
    }
    labelButtons()
  })
  .catch(() => {}) // The page's own links stay.
