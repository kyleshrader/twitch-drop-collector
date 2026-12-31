<img src="site/media/banner.png" alt="Stream Drop Collector: collect Twitch and Kick drops automatically, without watching the streams" />

# Stream Drop Collector

**Get Twitch and Kick drops without watching.** Stream Drop Collector is a free drops bot that lurks in the right streams, idles until each reward unlocks, then claims it for you.

[Download](#download) · [Website](https://kyleshrader.github.io/stream-drop-collector/) · [User guide](https://kyleshrader.github.io/stream-drop-collector/guide) · [Report a problem](https://github.com/kyleshrader/stream-drop-collector/issues)

- **Collect drops automatically** without watching the streams, playing video or keeping a browser tab open.
- **Use Twitch and Kick simultaneously,** with one list of what’s up next.
- **Get a fully featured reward center** with a game library, a gallery of your drops and a history of what you’ve claimed.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="site/media/shots/timeline-light.webp" />
  <img src="site/media/shots/timeline.webp" alt="The Drops page, with a timeline of what’s being collected on Twitch and Kick" />
</picture>

## Features

**Automatic from start to claim.** It finds a live channel with drops enabled, moves to another if it goes offline and claims each reward when it unlocks.

<a href="https://kyleshrader.github.io/stream-drop-collector/#trailer"><img src="site/media/trailer.gif" alt="A short tour: the Twitch and Kick players, priority groups and History" /></a>

**Your games first.** Put your favorites in priority groups and exclude the ones you don’t want. Import your Steam games, sort new ones as they appear, and get a warning when a drop won’t finish in time.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="site/media/shots/priority-light.webp" />
  <img src="site/media/shots/priority.webp" alt="The Priority groups page with groups of numbered games" />
</picture>

**A complete reward history.** See what you claimed, what you missed and how long it watched, with totals for Twitch and Kick. It stays on your computer.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="site/media/shots/history-light.webp" />
  <img src="site/media/shots/history.webp" alt="History: claimed drops by day, with totals for Twitch and Kick" />
</picture>

**Every game in one library.** Find games with active drops, check your progress and open a gallery of everything you’ve claimed.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="site/media/shots/library-light.webp" />
  <img src="site/media/shots/library.webp" alt="Library: box art for every game, with the platforms each has drops on" />
</picture>

**Stays out of the way.** It keeps collecting in the tray, and a small mini player shows your progress when you want it.

**Private by design.** You sign in on Twitch’s and Kick’s own pages. Your password never reaches the app, and your sessions are stored encrypted.

## Download

| System                    | Download                                                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Windows 10 and 11, 64-bit | [Installer (.exe)](https://github.com/kyleshrader/stream-drop-collector/releases/download/v1.0.0/stream-drop-collector-1.0.0-setup.exe) |
| macOS, Apple Silicon      | [Disk image (.dmg)](https://github.com/kyleshrader/stream-drop-collector/releases/download/v1.0.0/stream-drop-collector-1.0.0.dmg)      |
| Linux, x64                | [AppImage](https://github.com/kyleshrader/stream-drop-collector/releases/download/v1.0.0/stream-drop-collector-1.0.0.AppImage)          |
| Debian and Ubuntu, x64    | [Package (.deb)](https://github.com/kyleshrader/stream-drop-collector/releases/download/v1.0.0/stream-drop-collector_1.0.0_amd64.deb)   |

## Get started

1. Install the app and sign in with Twitch, Kick or both. Then choose **Start**, and it starts collecting.
2. Link your game accounts, so the rewards reach you.

To collect some games first, put them in **Priority groups**. To skip a game, move it to **Excluded**.

The [user guide](https://kyleshrader.github.io/stream-drop-collector/guide) covers each step and answers common questions.

## Good to know

This is an independent project. It isn’t affiliated with or endorsed by Twitch, Kick or other apps with a similar name. Their terms may restrict automated viewing, so check them before you use it.

## For developers

Built with Electron, React and TypeScript. See the [developer guide](docs/DEVELOPMENT.md) to build it or contribute.
