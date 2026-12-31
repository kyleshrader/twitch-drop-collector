// The trailer's scenes (SCRIPT.md): timings in bars of the 170 BPM beat, the text on screen,
// the recorded clip each one uses, and how the cut into the next one looks.
export const BPM = 170
export const BAR = (60 / BPM) * 4
export const FPS = 30
export const FRAME = { width: 1920, height: 1080 }
/** Where the app sits in the frame: 1440 × 810, centred, under a 156 px header band. */
export const WINDOW = { x: 240, y: 156, width: 1440, height: 810 }
/**
 * The music: April Showers by HoliznaCC0, CC0 1.0 (public domain), from Free Music Archive.
 * music.mjs downloads it into out/music/. The cuts follow the 170 BPM bar grid the scenes were
 * planned on, not the track.
 */
export const MUSIC = {
  title: 'April Showers',
  artist: 'HoliznaCC0',
  licence: 'CC0',
  source: 'Free Music Archive',
  page: 'https://freemusicarchive.org/music/holiznacc0/spring-at-last-lofi-tape/april-showers/',
  file: 'https://files.freemusicarchive.org/storage-freemusicarchive-org/tracks/SZQum7R8bPGg4PsamRg7Ikk5Cs7mTgrELzE1LYDu.mp3',
  local: 'april-showers.mp3'
}
/** How long the music fades out at the end, in seconds. */
export const FADE_OUT = 5
/** A transition's length, in seconds. */
export const CUT = BAR / 4

export const SCENES = [
  { id: 'title', bars: [0, 4], kind: 'card', into: 'fade' },
  {
    id: '1-both',
    bars: [4, 10],
    header: 'Twitch and Kick at the same time',
    sub: 'It finds a stream that counts, idles there and claims your drop.',
    into: 'slideleft'
  },
  {
    id: '2-order',
    bars: [10, 17],
    header: 'Up next, in your order',
    sub: 'Sort by priority or deadline, or drag games into place.',
    into: 'slideleft'
  },
  {
    id: '3-priority',
    bars: [17, 23],
    header: 'Your games come first',
    sub: 'Group your favorites. Exclude the ones you don’t want.',
    into: 'slideleft'
  },
  {
    id: '4-library',
    bars: [23, 29],
    header: 'Every game in one library',
    sub: 'Find active drops and check your progress.',
    into: 'slideleft'
  },
  {
    id: '5-history',
    bars: [29, 36],
    header: 'A history of every reward',
    sub: 'See what you claimed and what you missed.',
    into: 'slideleft'
  },
  {
    id: '6-themes',
    bars: [36, 39],
    header: 'Dark or light',
    sub: '',
    into: 'fade'
  },
  { id: 'end', bars: [39, 44], kind: 'card', into: 'end' }
]

export const APP_SCENES = SCENES.filter((s) => s.kind !== 'card')
