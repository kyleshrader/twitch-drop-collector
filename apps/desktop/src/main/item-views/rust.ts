// Rust: Facepunch's drops pages, one for Twitch and one for Kick, show each item of the current
// round as a short looping video of the skin turning. They list only the current round.
import type { ItemViewSource, ListedItem } from './sources'

const december2026 = (name: string, file: string): ItemViewSource['past'][number] => ({
  name,
  video: `https://files.facepunch.com/lewis/2026/December/${file}.mp4`,
  claimedFrom: '2026-12-08',
  claimedUntil: '2026-12-17'
})

export const rust: ItemViewSource = {
  game: 'Rust',
  pages: ['https://twitch.facepunch.com/', 'https://kick.facepunch.com/'],
  videoHost: 'files.facepunch.com',
  past: [
    // Twitch Rivals Team Battle VII, as the page listed it on 2026-12-11.
    december2026('Rustoria Sulfur Box', 'wood-box'),
    december2026('Rustoria Ladder Hatch', 'hatch'),
    december2026('Twitch Rivals Rug', 'rug'),
    december2026('Twitch Rivals Python', 'python-2'),
    december2026('Twitch Rivals MP5', 'mp5'),
    december2026('Team Alexdieci Launcher', 'rocket-launcher'),
    december2026('Team Gevad1ch Bolt', 'bolt-rifle'),
    december2026('Team Oilrats Locker', 'locker'),
    december2026('Team Elmamene Backpack', 'backpack'),
    december2026('Team Picco AR', 'ak42-2'),
    december2026('Team hJune Turret', 'turret'),
    december2026('Team Spinky AR', 'ak47-1'),
    december2026('Team S3kox Python', 'python-1'),
    december2026('Team Junin SAP', 'sap'),
    december2026('Team Myko Door', 'garage-door')
  ],
  parse(html) {
    const items: ListedItem[] = []
    for (const box of html.split(/class="drop-box["\s]/).slice(1)) {
      const video = /<source\s[^>]*src="([^"]+\.mp4)"/.exec(box)?.[1]
      const name = /class="drop-type"[^>]*>([^<]+)</.exec(box)?.[1]?.trim()
      if (video && name) items.push({ name, video })
    }
    return items
  }
}
