# Steam games service

A small Vercel service for the desktop app. It holds a Steam Web API key and returns the signed-in
user's own public list of games. Steam's sign-in (OpenID) only says who the user is; the list comes
from the Web API and is empty of games unless **Game details** is Public in Steam's privacy settings.

| Endpoint           | What it does                                                              |
| ------------------ | ------------------------------------------------------------------------- |
| `GET /api/start`   | Sends the browser to Steam's sign-in page                                 |
| `GET /api/return`  | Checks Steam's answer, then redirects to `127.0.0.1` with a 1-hour ticket |
| `POST /api/games`  | Takes the ticket and the app's verifier, returns the name and games       |
| `GET /api/metrics` | Daily counts and recent log lines, for the maintainer                     |

## Setup

This folder deploys on its own: no dependencies, no install step, no build.

1. Create a Vercel project by running `vercel` in this folder, so only this folder is uploaded.
2. Add a Redis database that has Upstash's REST API (Vercel Marketplace → Upstash).
3. Set the variables below, then deploy.

| Variable         | Value                                                              |
| ---------------- | ------------------------------------------------------------------ |
| `STEAM_API_KEY`  | From https://steamcommunity.com/dev/apikey                         |
| `SERVICE_SECRET` | 32 or more random characters. Changing it voids tickets and limits |
| `METRICS_KEY`    | A long random string                                               |
| `SERVICE_ORIGIN` | The service's fixed address, like `https://example.vercel.app`     |

Redis: `KV_REST_API_URL` and `KV_REST_API_TOKEN`, or else `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN`. A missing variable answers 500, and the log line names it.

## Limits

Per address (IPv6 by /64), in 10 minutes: 10 sign-in starts, 10 returns, 10 game lists and 30
metrics requests. Per SteamID: 6 game lists. Going over is a strike and a block of 1 minute, then 5
minutes, 30 minutes, 2 hours and 24 hours. Another full allowance of requests during a block is
another strike. One strike fades per quiet day. A wrong metrics key is a strike at once.

For everyone together: 50,000 Web API calls a day (a key allows 100,000) and 300 a minute. A game
list costs two calls.

Without Redis, `/api/games` answers busy, and sign-in falls back to limits held in memory. Every
request costs several Redis commands, so a flood also uses up the database's own quota.

## Metrics

```sh
curl -H "Authorization: Bearer $METRICS_KEY" "https://<service>/api/metrics?days=7&log=100"
```

Each UTC day has requests by route and result, requests by hour, and Steam calls with their total and
longest time in ms. Only what happened is stored and listed: a missing count, hour or day is 0. Days
are kept for good; one report covers up to 3,660.

Results: `ok`, `private`, `cancelled`, `failed`, `bad_request`, `expired`, `limited`, `banned`,
`budget` (the shared limit) and `steam`.

## Bans

A log line's `ip` is a keyed hash of the address (IPv6 by /64) that stays the same from day to day,
and `sid` is the SteamID. To ban either, run one of these in the database's Upstash console:

```
SET sg:ban:<ip or sid> 1
SET sg:ban:<ip or sid> 1 EX 2592000
DEL sg:ban:<ip or sid>
```

The second lasts 30 days, the third lifts the ban. The app only says the service is busy. Many people
can share an address, so prefer the SteamID when there is one. Changing `SERVICE_SECRET` changes
every `ip`, so bans by address stop working.

## Privacy

The service shows no text of its own that says what it is for. `/` redirects to the GitHub Pages site, with a
temporary (307) redirect: browsers remember a permanent one, and the repository may be renamed.
`public` holds only a `robots.txt` that keeps search engines out.

- Nothing about games or names is stored.
- One JSON line per request: time, route, result, times, country, SteamID (once
  Steam confirms it) and the address's keyed hash. No IP, response, name, ticket, verifier or query string. The
  newest 1,000 lines stay in Redis for 7 days.
- Rate-limit keys are HMACs of the address or SteamID with a salt that changes daily.
- Vercel's own [runtime logs](https://vercel.com/docs/logs/runtime) are outside our control. They
  record each request's path and search parameters, so `/api/return`'s query (with the SteamID)
  appears there, and may list outgoing requests, whose URLs hold the SteamID and, for the Web API,
  the key. Hobby keeps them for 1 hour.

## Tests

`yarn workspace @tdc/steam-games test`, with Steam and Redis faked. The limiter's logic is tested in
TypeScript (`src/limiter.ts`); its Lua copy (`src/limiter-redis.ts`) has to be changed with it.
