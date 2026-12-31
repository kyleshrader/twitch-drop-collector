# Trailer script

About a minute, over a lofi hip-hop track. The scenes are timed on a 170 BPM bar grid (one bar is 1.41 s), and every cut lands on a bar line. 1920 × 1080, 30 fps. The timings and the text are in `scenes.mjs`.

## Frame

- The app is 1440 × 810 (16:9), centered, on the app's own dark ground, with a purple and a green edge along the bottom for Twitch and Kick.
- Each scene has a header (Archivo, 56 px) and at most one line under it (Inter, 26 px), above the window. They fade in just after the cut and out before the next one. There is no other text on screen, apart from the music credit.
- The title and end cards match the link preview and the README banner, which `overlays.mjs` also makes.

## Data

Everything on screen is a made-up account: `e2e/media/demo.ts` invents the campaigns, rewards, channels, priority groups and six weeks of history, the same on every run. Only the games and their box art are real, along with two Twitch campaigns from the anonymised test fixtures. The mock Twitch and Kick from the end-to-end tests answer the app, so nothing in the video talks to the real ones except their image servers.

## Scenes

| #   | Bars  | Header                           | On screen                                                         |
| --- | ----- | -------------------------------- | ----------------------------------------------------------------- |
| 0   | 0–4   | Title card                       | The name and the promise                                          |
| 1   | 4–10  | Twitch and Kick at the same time | Both platforms’ lanes on Drops, then Twitch’s channel menu        |
| 2   | 10–17 | Up next, in your order           | Sort by Ending soonest, show Twitch alone, drag a game up         |
| 3   | 17–23 | Your games come first            | Drag a game to another priority group, then the list view         |
| 4   | 23–29 | Every game in one library        | Scroll the Library, open a game and its Twitch and Kick campaigns |
| 5   | 29–36 | A history of every reward        | The last 30 days, then claimed drops only, then a search          |
| 6   | 36–39 | Dark or light                    | Switch to the light theme in Settings, then Drops in it           |
| 7   | 39–44 | End card                         | The systems and the website's address, while the music fades out  |

## Music

[April Showers](https://freemusicarchive.org/music/holiznacc0/spring-at-last-lofi-tape/april-showers/) by HoliznaCC0, from the album _Spring at last (LOFI TAPE)_ on Free Music Archive. It's CC0 1.0 (public domain), so it needs no permission or credit, but the trailer credits it anyway.

- It plays from the start, levelled to −16 LUFS, fading in over 0.8 s and out over the last 5 s.
- The credit sits bottom right, under the window, from the first scene until the music fades.

## Build

The steps are in [the developer guide](../../docs/DEVELOPMENT.md#the-trailer-screenshots-and-site).
