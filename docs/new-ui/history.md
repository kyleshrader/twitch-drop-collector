# History

The History page (`#/history`, the top bar's third link, Alt+3) shows what Stream Drop Collector has done on this computer, newest first: what it watched, what it claimed, which campaigns turned up, and how each campaign ended. Everything comes from the local database. Nothing is fetched from Twitch for it, and nothing leaves the computer.

## What's recorded

| Record                 | Table (migration)                             | When                                                                                                                                                                                                                                                                           |
| ---------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A claim                | `claims` (1; `image_url` and `source` from 5) | When the app claims a drop (`source` `app`, the app's own time). Also when the inventory shows a drop claimed with Twitch's award time, for drops claimed elsewhere or before the app kept claims (`source` `twitch`). The first record of a drop is kept.                     |
| A campaign first seen  | `campaigns_seen` (3)                          | The first inventory load that lists it.                                                                                                                                                                                                                                        |
| How a campaign stands  | `campaigns_seen` columns from 5               | Each inventory load that finds new campaigns or claims: its dates, how many drops it has and has claimed, and whether the account could earn it then (linked, or a badge or emote campaign with those on).                                                                     |
| A campaign's full copy | `campaign_snapshots` (7)                      | Whenever campaigns or claims change, and at least every 10 minutes: the whole campaign as the app shows it (picture, dates, channels, every drop with its rewards and progress). The Library shows the last copy of a campaign Twitch no longer lists.                         |
| Watching               | `watch_sessions` (5)                          | Every minute the miner is watching a channel (not while paused, offline or asleep). Minutes on the same channel, game and campaign join one session across a gap of up to three minutes; anything else starts a new one.                                                       |
| Things that happened   | `events` (6)                                  | A game put on Priority or Excluded, or taken off (from the settings, so every page that changes them counts); an account linked for a game (a campaign that needed linking last time no longer does); Pause and Continue; and the app version, at each start where it changed. |

## The timeline

Main builds it (`apps/desktop/src/main/history/history.ts`, unit-tested) and sends it through `history:get`. The kinds of entry:

- **Claim:** the rewards, the game and campaign, the reward's picture, and "Time from Twitch" when the time is Twitch's.
- **Watching:** "Watched for 1 h 20 m on _channel_", with the game, the campaign it progressed, and the start and end times.
- **Campaign ended**, at its end time: _Completed_ (every drop claimed), _ended partly claimed_ (some), _Missed_ (none, though the account could earn it), or _ended_ when the account couldn't earn it. It shows the drops claimed and how long the app watched for it. Claims recorded after the last look count too. Campaigns last seen before migration 5 have no standing and get no entry.
- **Campaign started:** a campaign first seen while upcoming, at its start time.
- **New in your Library:** a game whose first campaigns turned up (after the first load), with those campaigns.
- **List changes:** "_Game_ put on Priority", "excluded", or "taken off its list (Not set)".
- **Linked your account for _game_.**
- **The app:** "Paused all activity", "Resumed mining", and "Updated to version 1.2.0 (from 1.1.0)".
- **New campaigns:** one entry per game for each load that found some. The first load's campaigns were already running when the history started; they're counted ("History begins · 12 campaigns already running"), not listed.

At most 5000 entries go to the page.

## The page

- **Platform** (Both, Twitch or Kick) and **Range** (7 days, 30 days, 90 days or All time) change everything on the page.
- **Totals** for the range: drops claimed, time watched, campaigns completed and campaigns missed, with a chart of hours watched.
- **Show** picks one view of the list:

| View          | Lists                                          |
| ------------- | ---------------------------------------------- |
| Everything    | All entries.                                   |
| New           | New campaigns and games, and campaign starts.  |
| Claimed       | Claimed drops.                                 |
| Missed        | Campaigns that ended missed or partly claimed. |
| Completed     | Campaigns that ended with every drop claimed.  |
| Watching      | Watch sessions.                                |
| Library & app | List changes, links, pauses and updates.       |

- **Search** (Ctrl+F) by game, drop or channel.
- **Time per game** beside the list.
- Entries are grouped by day, older ones load as you scroll, and the page reads the history again every 30 seconds.

The sums, filters and day groups are in `apps/desktop/src/renderer/src/app/history/model.ts` (unit-tested). End-to-end tests count watching every half second (`TDC_E2E_WATCH_TICK_MS`, honoured only in unpackaged builds).

## Not done yet

- Clearing the history, or one part of it.
- Missed-campaign notices, and the "new games" popover in ui-design.md, which can be built on the same records.
- Sign-ins and sign-outs, and failed claims, aren't recorded.
