# Decision log

One entry per decision: date, decision, alternatives considered, reason. Newest last.

## 2026-10-29 · M0 answers

- **Identity:** appId `com.github.twitchdropcollector`, product name "Twitch Drop Collector", package scope `@tdc`.
- **Targets:** every OS version the bundled Electron supports; x64 and arm64.
- **Offline / background:** drops can only be collected online, but the app detects offline state, pauses and resumes cleanly, and keeps working in the background while minimised to the tray.
- **Auth:** OAuth device code flow using a specific client ID. Details (client ID, token lifetimes, refresh) settled at M7.

## 2026-10-29 · Node version file is `.node-version`

- **Decision:** pin Node 24 (current LTS) in `.node-version`.
- **Alternatives:** `.node-versions` (as first requested), `.nvmrc`, `engines` with `fnm --resolve-engines`.
- **Reason:** fnm reads only `.node-version` and `.nvmrc`; the plural name is not recognised.

## 2026-10-29 · Yarn 4.18.1, `nodeLinker: node-modules`, scripts disabled for dependencies

- **Decision:** created with `yarn init -2`, pinned by `packageManager`. This Yarn reports `enableScripts: false`, so dependency build scripts don't run; we keep that default.
- **Alternatives:** set `enableScripts: true` globally, or per-package `dependenciesMeta.<pkg>.built`.
- **Reason:** safer default. Electron 45 downloads its binary through its `install-electron` bin, which the desktop workspace's own `postinstall` runs. Native modules are rebuilt by `electron-builder install-app-deps` in the same script. Revisit at M5 if better-sqlite3 needs a prebuild step.

## 2026-10-29 · Scaffold with `@quick-start/create-electron`, then trim

- **Decision:** `yarn dlx @quick-start/create-electron@1.0.31 desktop --template react-ts --skip` in `apps/`, then removed its ESLint/Prettier/tsconfig presets (replaced by `tooling/` and root configs) and `@electron-toolkit/preload`.
- **Alternatives:** hand-write the electron-vite app; keep the toolkit presets.
- **Reason:** official electron-vite scaffolder. `@electron-toolkit/preload` exposes `ipcRenderer` to the renderer, which the spec forbids, and it would also break dependency rule 5. `@electron-toolkit/utils` stays in main for now (dev shortcuts, `is.dev`).

## 2026-10-29 · TypeScript 6.0, not 7

- **Decision:** `typescript: ~6.0.3` in the catalog.
- **Alternatives:** TypeScript 7.0.2 (latest).
- **Reason:** typescript-eslint 8.72 peers on `typescript >=4.8.4 <6.1.0`. Revisit when typescript-eslint supports 7.

## 2026-10-29 · TypeScript strictness beyond `strict`

- **Decision:** `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `verbatimModuleSyntax`, `isolatedModules`.
- **Alternatives:** also `exactOptionalPropertyTypes`.
- **Reason:** catches real bugs at low cost. `exactOptionalPropertyTypes` causes friction with many library types; skip unless needed.
- Shared bases live in `tooling/tsconfig/` (`base`, `node`, `web`). `ipc-contract` uses `base` with no DOM or Node types, since both sides import it.

## 2026-10-29 · ESLint 10 without eslint-plugin-react

- **Decision:** ESLint 10 flat config with typescript-eslint, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `eslint-config-prettier`.
- **Alternatives:** stay on ESLint 9 to keep `eslint-plugin-react` 7.37.5, which doesn't support ESLint 10.
- **Reason:** with the automatic JSX runtime and TypeScript, eslint-plugin-react adds little; the hooks and refresh plugins already support ESLint 10.

## 2026-10-29 · Boundary enforcement: eslint-plugin-boundaries 7, single root config

- **Decision:** `boundaries/dependencies` with `default: 'disallow'` and `checkAllOrigins: true`, so external packages (`electron`, `react`) and Node built-ins are checked as well as workspace imports. Elements are folders (each package, and main, preload and renderer). Imports resolve through `eslint-import-resolver-typescript`. Lint runs once from the root (`yarn lint`), not per package through Turborepo, because the rules need the whole-repo view.
- **Alternatives:** `import/no-restricted-paths`; per-package ESLint configs.
- **Reason:** the spec default; it can express rules 1–7 including external modules. `tooling/eslint/boundaries.test.ts` lints forbidden and allowed imports for every rule, which is the M1 "forbidden import fails lint" check.

## 2026-10-29 · Yarn constraints

- **Decision:** `yarn.config.cjs` enforces private workspaces, `catalog:` for catalogued packages, consistent ranges for everything else, rules 1, 2 and 7 at the manifest level, and for `@tdc/desktop`: `electron` as an exact devDependency and no `@tdc/*` runtime dependencies.
- **Reason:** catches violations that never reach an import statement (for example, adding `react` to a domain package's manifest).

## 2026-10-29 · Workspace packages are source-only and bundled

- **Decision:** packages export `./src/index.ts` directly and have no build step. `@tdc/desktop` lists them in `devDependencies`, so electron-vite bundles them. No `build.externalizeDeps` override is needed.
- **Alternatives:** compile each package; list them in `dependencies` with `externalizeDeps.exclude`.
- **Reason:** simplest; checked that the M1 build output has no `@tdc/*` requires. `dependencies` of the desktop app stay reserved for native modules (spec).

## 2026-10-29 · Electron pinned to an exact version

- **Decision:** `electron: 45.1.0` (exact) in `@tdc/desktop`, not in the catalog.
- **Reason:** electron-builder can't read the hoisted install and needs an exact version (`install-app-deps` failed with `^45.1.0`). This also sidesteps the open question of whether electron-builder resolves `catalog:`, which is still to be checked at M10 for other runtime deps.

## 2026-10-29 · `@tdc/desktop` stays CommonJS

- **Decision:** no `"type": "module"` in `apps/desktop`; electron-vite emits CJS for main and preload.
- **Reason:** sandboxed preloads can't be ESM. Main can move to ESM at M4 if electron-store 12 (ESM-only) is adopted.

## 2026-10-29 · Turborepo kept, `tooling` is a workspace

- **Decision:** Turborepo runs `typecheck`, `test` and `build`. `tooling/` is the `@tdc/tooling` workspace so its tests run with everything else.
- **Alternatives:** `yarn workspaces foreach`.
- **Reason:** spec default; caching pays off once there are real packages. Turborepo collects anonymous telemetry by default (`turbo telemetry disable` turns it off).

## 2026-10-29 · Linux targets: AppImage and deb

- **Decision:** removed `snap` from the scaffold's electron-builder targets.
- **Reason:** spec fallback; revisit at M10.

## Carried into M2 (done in M2)

- `apps/desktop/src/main/index.ts` still has the scaffold's `sandbox: false`; there's no single-instance lock yet, and CSP and navigation rules aren't finalised. All of these are M2 scope.

## 2026-10-29 · LF line endings in git

- **Decision:** `* text=auto eol=lf` in `.gitattributes`.
- **Reason:** `.editorconfig` and Prettier use LF; with `core.autocrlf=true` on Windows, checkouts would otherwise be CRLF and `prettier --check` would fail.

## 2026-10-29 · M2: renderer served over `app://`, not `file://`

- **Decision:** production loads `app://renderer/index.html`, served by `protocol.handle` from `out/renderer`, with a path check that refuses anything outside that folder. Dev loads the Vite server URL.
- **Alternatives:** `loadFile` (scaffold default).
- **Reason:** Electron security checklist item 18; `file://` pages get extra privileges. A single known origin also makes the navigation check exact. `isSameOrigin` compares scheme and host because Node's `URL.origin` is `"null"` for custom schemes, which would make every custom scheme look same-origin.

## 2026-10-29 · M2: CSP as a meta tag written by a Vite plugin

- **Decision:** `index.html` has a placeholder that a small plugin in `electron.vite.config.ts` fills in: `default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `connect-src 'self'` and so on in builds. Dev adds `'unsafe-inline'` to script and style only.
- **Alternatives:** a response header from the `app://` handler; nonces via Vite's `html.cspNonce`.
- **Reason:** one source for both modes. Vite's dev server injects the React Refresh preamble and CSS as inline tags. Packaged builds never get the dev policy; the e2e test checks that the built page has no `unsafe-*`.

## 2026-10-29 · M2: navigation, windows, permissions

- **Decision:** applied to every `webContents`: `setWindowOpenHandler` always denies; `will-navigate` blocks other origins; https URLs from either go to `shell.openExternal`, anything else is dropped. `will-attach-webview` is blocked, and the default session denies all permission requests and checks.
- **Reason:** spec, plus checklist items 5, 12–15. Permissions can be allowed one by one later if a feature needs them (for example notifications).

## 2026-10-29 · M2: security tests at two levels

- **Decision:** `apps/desktop/src/main/policy.test.ts` (Vitest) covers the window options and URL and path helpers. `e2e/` (Playwright `_electron`) launches the built app and checks the live `getLastWebPreferences()`, no Node globals in the renderer, the CSP (including a blocked inline script), denied popups and navigation, and the single-instance lock (a second launch exits 0 and restores the minimised window). Run with `yarn test:e2e`, which builds the app first.
- **Reason:** M2 acceptance. Both suites were checked by flipping `sandbox` to `false`; each failed.
- Playwright's Electron support is still marked experimental. It works on Electron 45 so far; WebdriverIO is the spec's fallback.

## 2026-10-29 · M2: `TDC_USER_DATA_DIR` for test isolation

- **Decision:** when the app is not packaged, `TDC_USER_DATA_DIR` overrides `userData` before the single-instance lock is taken.
- **Reason:** e2e runs (and later settings-restart tests) must not share a lock or settings with a real install. Ignored in packaged builds, so it isn't an attack surface for shipped apps.

## 2026-10-30 · Add `@tdc/kernel` and dependency rule 8 (changes the spec's layout)

- **Decision:** a new `packages/kernel` holds cross-cutting types every non-UI package needs: `Logger`, `Clock`, and later the typed emitter, `Service` lifecycle, backoff, rate limiter and error base types. **Rule 8:** kernel imports nothing from the workspace, no runtime APIs (Node, DOM, Electron) and at most the validation library. `core`, `api`, `storage`, `config` and main may import it; `ui`, the renderer, preload and `ipc-contract` may not.
- **Alternatives:** define `Logger`/`Clock` in `core` (but `api`, `storage` and `config` can't import `core` under rule 2); duplicate the interfaces in each package.
- **Reason:** the service and factory architecture in `docs/port-plan.md` injects a logger and clock into every service. Enforced by `tooling/eslint/boundaries.mjs`, `yarn.config.cjs` and new cases in `tooling/eslint/boundaries.test.ts`. `docs/spec.md` is left as written; this entry supersedes its layout and dependency rules where they differ.

## 2026-10-30 · Port approach: rewrite TwitchDropsMiner in our architecture

- **Decision:** a TypeScript rewrite in our service architecture, using their behaviour and protocol details as-is wherever that's simply how Twitch has to be called.
- **Reason:** it's a different language and structure, so there's no code to carry over and no notice to maintain.

## 2026-10-30 · Port plan decisions 2–5

- **Login:** `AuthStrategy` with a login-window and a device-code implementation; both get tested live in M7, and whichever works becomes the default.
- **Realtime:** PubSub sits behind a `RealtimeSource` interface so polling can replace it.
- **Offline:** a `Connectivity` service pauses the miner; on resume it re-validates auth and reloads the full inventory.
- **Scope of v1:** full feature parity, including the image cache, in a temporary React UI (`docs/port-plan.md` §5). English only, with strings kept in one module. The UX redesign and our own translations come later.

## 2026-10-30 · Milestone order with the port

- **Decision:** M3 IPC (contract built around a `MinerSnapshot` view model plus commands), M4 config (their settings), M5 storage (campaign cache, claim history, image cache), M6 network (`api`: HTTP, GQL, PubSub, watch, tested against scrubbed fixtures), M7 auth (both strategies, tested live). Then a **new M7b "Miner"**: `core` domain rules written tests-first from `docs/port-plan.md` §3, then the services, then the miner state machine, wired into the temporary UI. M8–M12 continue as in the spec, with M8 also covering connectivity pause/resume.
- **Reason:** the spec's infrastructure milestones become the pieces the miner needs, so the port lands on finished foundations.

## 2026-10-30 · M3: hand-written typed IPC on a shared zod contract

- **Decision:** `@tdc/ipc-contract` defines each request channel once (`invokeChannels`: input and output zod schemas). Main has one validating router (`apps/desktop/src/main/ipc/router.ts`, no Electron imports) behind a thin `ipcMain.handle` binding. The router checks, in order: the channel is in the contract, the sender frame's URL is the app's renderer origin, the input parses, and the handler's output parses. Main replies with an `IpcResult` envelope (`{ ok, value }` or `{ ok: false, error: { code, message, issues? } }`); handler exceptions are logged in main and reach the renderer only as `HANDLER_FAILED`. The preload exposes just `window.api.invoke(channel, input)` with a contract-channel allowlist. The renderer's `invoke()` unwraps the envelope and throws `IpcError`, and data goes through TanStack Query.
- **Alternatives:** `electron-trpc` (1.0.0 published 2026-10-30, too new, and adds tRPC client and server); `@egoist/tipc` (maintained, but peers on React Query and has its own router conventions); `@electron-toolkit/typed-ipc` (needs `@electron-toolkit/preload`, which exposes `ipcRenderer`); `electron-typescript-ipc` and `interprocess` (no releases since 2022–2023).
- **Reason:** about 150 lines that we fully control, with sender validation (Electron security checklist item 17), and nothing extra in the preload. Errors use an envelope because `Error` subclasses lose their fields crossing `contextBridge`.
- **Channels so far:** `app:getInfo` and `shell:openExternal` (https only). Main → renderer push events come in M8.
- **Tests:** `router.test.ts` covers valid calls, five invalid payloads, input on a no-input channel, untrusted and destroyed senders, unknown channels (including `__proto__`), hidden handler errors and invalid output. With input validation disabled, 6 of them fail. `e2e/tests/ipc.spec.ts` sends an invalid payload from the real renderer and gets `INVALID_INPUT`.
- **Also:** `apps/desktop/src/main/logger.ts` is a console implementation of the kernel `Logger` until electron-log arrives in M9, and `productName` is set in `apps/desktop/package.json` so `app.getName()` returns "Twitch Drop Collector".

## 2026-10-30 · M4: settings stored as a JSON file, not electron-store

- **Decision:** `@tdc/config` owns the zod schema, defaults, migrations and `createSettingsService({ store, logger })`. Main implements `SettingsStore` as `userData/settings.json`, written atomically (temp file, then rename). A file that isn't valid JSON is moved aside as `settings.json.corrupt-<time>` and the app starts from defaults. The file holds `{ version, settings }`, and migrations run step by step from the file's version.
- **Alternatives:** electron-store 12 (spec default).
- **Reason:** electron-store 12 and `conf` 16 are ESM-only while our main process builds as CommonJS. They validate with ajv JSON Schema, a second schema system next to zod, and tie migrations to semver. electron-store also imports `electron`, so it couldn't live in `@tdc/config`. The spec lists a small JSON file wrapper as the alternative.
- **Loading is lenient, updates are strict.** On load, each invalid or missing field falls back to its own default, and the repaired file is rewritten once with a warning, so one bad value never resets everything. Updates are partial patches validated strictly (unknown keys rejected), written in call order, and only then applied and broadcast to subscribers.

## 2026-10-30 · M4: settings reach the renderer through a mirrored transport schema

- **Decision:** `@tdc/ipc-contract` has its own `SettingsView` and `SettingsPatchInput`, a copy of config's schema. `apps/desktop/src/main/ipc/settings-contract.test.ts` asserts the types are equal (`expectTypeOf`, enforced by typecheck) and that both accept and reject the same sample values.
- **Alternatives:** let `ipc-contract` or the renderer import `@tdc/config`.
- **Reason:** that would break fixed dependency rules 4 and 7. The duplication is small, and the test turns drift into a build failure.

## 2026-10-30 · M4: launch at login

- **Decision:** a `LoginItem` adapter in main. On Windows it calls `app.setLoginItemSettings({ openAtLogin, args: ['--autostart'] })`; on macOS, `app.setLoginItemSettings({ openAtLogin })` (SMAppService), with `wasOpenedAtLogin` to detect login launches. On Linux it writes `$XDG_CONFIG_HOME/autostart/twitch-drop-collector.desktop` (default `~/.config`), whose `Exec` uses `$APPIMAGE` when set, quoted per the Desktop Entry spec, and removes it when disabled. The setting is the source of truth and is re-applied at every launch. Unpackaged builds never register, because they would register the bare Electron binary.
- **Start minimised:** applies only to login launches. Until the tray exists (M8) it means minimised to the taskbar.
- **Not yet verified:** real registration on each OS needs packaged builds (M10). Unit tests cover the calls and the files written for all three platforms.
- **Also:** the `theme` setting drives `nativeTheme.themeSource`, so `system`/`light`/`dark` flows into the renderer's `color-scheme`. The `logging.level` setting drives the main logger, except in dev, which always uses debug. `proxy` and `connectionQuality` are stored now and used from M6.

## 2026-10-30 · M4: temporary renderer structure

- **Decision:** two tabs (Main, Settings) as plain component state, with no router yet; UI text lives in `src/renderer/src/strings.ts`.
- **Reason:** the UI is temporary (port plan §5), so the router choice waits for the real UI design. One strings module makes i18n a drop-in later.

## 2026-10-30 · E2E windows are invisible by default

- **Decision:** with `TDC_E2E_INVISIBLE=1` (set by the e2e helper, ignored in packaged builds), windows open with `opacity: 0`, `focusable: false` and `skipTaskbar: true`. They still render and take Playwright input, but never appear on screen or steal focus. Set `TDC_E2E_SHOW_WINDOWS=1` to watch a run. A test asserts the window really is transparent and unfocusable.
- **Limits:** Linux ignores `opacity`, but Linux CI runs under `xvfb-run` (spec), which is off-screen anyway.

## 2026-10-30 · M5: node:sqlite with plain SQL, not better-sqlite3 + Drizzle (chosen by Kyle)

- **Decision:** Node's built-in `node:sqlite` behind a small `Database` interface (`exec`, `run`, `get`, `all`, `transaction`, `close`) in `@tdc/storage`. Repositories are written in plain parameterised SQL, cached reads are validated with zod, and migrations are numbered SQL strings tracked with `PRAGMA user_version`, each applied in its own transaction. Tables are `STRICT`. The connection uses WAL, `synchronous = NORMAL`, foreign keys and a 5s busy timeout.
- **Alternatives:** better-sqlite3 + Drizzle (spec default); node:sqlite + Drizzle through `sqlite-proxy`; Kysely.
- **Reason:** `node:sqlite` ships inside Electron 45 (Node 24.22.1, SQLite 3.53.4, the same SQLite as our dev Node 24.22.2) and has been a release candidate (stability 1.2) since Node 24.15. With no native module, the spec's native-module pitfalls disappear: no rebuild for Electron's ABI, no `.node` unpacking from asar, no per-arch prebuilds in M10, and no special Vitest setup. Drizzle 0.45.x has no `node:sqlite` driver (only the 1.0 betas do). Our schema is small enough that plain SQL stays readable. Drizzle's CVE-2026-39356 is fixed in 0.45.2, so it remains an option if the schema grows.
- **Risk:** the API isn't marked stable yet. Everything goes through `Database`, so switching engines touches one file.
- **Recovery:** a database that can't be opened or migrated (corrupt, or from a newer app version) is renamed to `tdc.db.unusable-<time>` along with its `-wal`/`-shm` files, and a fresh one is created. It only holds rebuildable cache and history. `openSqlite` closes its handle when setup fails, because Windows can't rename an open file; a test caught this.
- **Schema v1:** `cache_entries` (namespace, key, JSON value, `expires_at`) and `claims` (claimed drops). Main purges expired cache entries at startup and hourly, and closes the database on `will-quit`. The image-cache index waits until the image protocol is built (M7b), as its own migration.
- **Tests run twice:** `yarn test` runs them in plain Node, and `yarn test:electron` runs the storage suite inside Electron's runtime (`tooling/scripts/vitest-in-electron.mjs`, `ELECTRON_RUN_AS_NODE`). A guard test proves the second run really is Electron. `yarn check` includes both. The e2e suite checks that the real app creates and migrates `tdc.db`. Running these on all three OSes is part of CI in M11.

## 2026-10-30 · M6: network layer in @tdc/api

- **GQL schema source (spec open decision): hand-written zod, chosen by Kyle.** Twitch publishes no schema and turns off introspection, and the operations are persisted queries (name plus sha256 hash, no query text). Each operation in `packages/api/src/gql/operations.ts` has its hash, typed variables and a `looseObject` schema covering only the fields we read. Extra fields are allowed; a missing or changed field we rely on throws `ResponseShapeError`. The schemas come from how TwitchDropsMiner reads the responses and **haven't been checked against live Twitch yet**; M7 captures real responses (with tokens and IDs scrubbed) as fixtures.
  - **Alternatives:** graphql-codegen against an unofficial schema dump (stale, unofficial, no runtime validation).
- **HTTP:** `createHttpClient({ fetch, userAgent, timeoutMs, scheduler, logger })`. Bodies are read in full. Connection errors, per-attempt timeouts and 5xx are retried with backoff (base 2, ±10% jitter, 3-minute ceiling) until the caller's `AbortSignal` aborts or `maxAttempts` is reached; 4xx are returned to the caller. The timeout is read on every attempt: `10s × connectionQuality`.
- **GQL:** batches of up to 20 per request, behind a rate limiter of 5 requests per 1s window (upstream's "do not modify" value). Error rules: retry `service error` and `PersistedQueryNotFound` once after at least 5s; retry `service timeout`, `request cancelled`, `service unavailable` and `context deadline exceeded` with backoff (60s ceiling, 8 attempts); on `server error`, null out the errored path and validate the rest; anything else throws `GqlError`. Auth headers come from an injected `GqlAuth` (implemented in M7).
- **PubSub:** `RealtimeSource` implemented by a pool of up to 8 WebSockets with 50 topics each. LISTEN/UNLISTEN go out in chunks of 20 with the access token. It pings every 3 minutes, and if no PONG arrives within 10s it reconnects. It also reconnects on `RECONNECT` or a dropped socket, with backoff, and re-listens to all topics. A socket closes when its last topic goes away. The WebSocket factory is injected (Node's global `WebSocket` in main and tests).
- **Watching:** `createHlsWatcher`: PlaybackAccessToken, then the usher master playlist (last variant, normally the lowest quality), then the media playlist, then HEAD on every segment. The variant URL is cached per channel and dropped when it stops working. Relative playlist entries are resolved (upstream only followed absolute ones). The spade and GQL `sendSpadeEvents` methods aren't ported.
- **Kernel additions:** `createBackoff`, `createRateLimiter` (FIFO, start-rate and concurrency caps), `Scheduler`/`AbortError`/`AbortSignalLike`, `createEmitter`, and `@tdc/kernel/testing` (`createManualTime`). Kernel holds no timers; `systemScheduler` lives in `@tdc/api`.
- **Main:** `createNetFetch(net)` is the `FetchLike` (system proxy and certificate store). The `proxy` setting is applied with `session.defaultSession.setProxy`: empty means `mode: 'system'`, otherwise `fixed_servers` with `scheme://host:port` (Electron's proxy rules don't take credentials). Clients are built in M7, once auth can supply tokens. An e2e test proves `net.fetch` passes our `User-Agent`, `Client-Id` and body through unchanged, and that main has `WebSocket` and `AbortSignal.any`.
- **Known limitation:** Node's `WebSocket` doesn't use Electron's proxy, so PubSub ignores the proxy setting. If that matters, the `RealtimeSource` polling fallback or a proxy-aware WebSocket can replace it.
- **Tests:** against real local servers. HTTP and GQL use `node:http`; PubSub uses a `ws` server playing Twitch's side (devDependency of `@tdc/api` only). The PubSub suite passed five runs in a row.

## 2026-10-30 · Lint: explicit-module-boundary-types instead of explicit-function-return-type

- **Decision:** require types on exported function signatures, not on every function.
- **Reason:** the stricter rule flagged methods inside objects whose type is already declared (`createX(): X { return { get() {…} } }`), where TypeScript already checks every return type against `X`. This is a style rule, not one of the dependency-boundary rules.

## 2026-10-30 · Client identity: follow TwitchDropsMiner (chosen by Kyle)

- **Decision:** present as Twitch's Android app (`CLIENT_PROFILES.androidApp`: its client ID and Dalvik user agents), the same as TwitchDropsMiner `dev-build`, for login, GQL and watching. If upstream switches profiles later, we follow.
- **Alternatives:** register our own Twitch application (official API only, which has no drops endpoints); the web client ID.
- **Reason:** upstream's author has researched which client works for drops and maintains it in contact with Twitch staff. Presenting as Twitch's own app is against Twitch's terms and carries a risk of the account being flagged; Kyle accepts that for this personal tool.

## 2026-10-30 · M7: auth

- **Service:** `createAuthService` in `@tdc/core` owns the session. It handles restore and re-validation at startup, both sign-in strategies, cancel, sign-out, `invalidate()` (for a later GQL 401), the GQL auth headers (`Authorization: OAuth …`, a per-run `Client-Session-Id`, a persistent `X-Device-Id`) and the PubSub token. `AuthState` holds user ID and login, never a token. Secret storage and the login window are ports implemented in main.
- **Sign-in strategies:**
  - **Login window:** Twitch's login page in a `BrowserWindow` on its own persistent partition (`persist:twitch-login`), with no preload and our secure web preferences. Its permission requests are denied, and its user agent is Electron's minus the Electron/app tokens. The login URL matches upstream's Android-client URL (double-encoded `redirect_params`). The token comes from the `#access_token=` redirect on the web origin; the window then closes, and closing it yourself cancels. This window may navigate to `https://*.twitch.tv` (through a per-webContents allowance in `security.ts`); the renderer's rules are unchanged.
  - **Device code:** id.twitch.tv `/oauth2/device` then `/oauth2/token`, polling at Twitch's interval. `slow_down` adds 5s, an expired code is replaced automatically, and `access_denied` ends the sign-in. The code and activate link show in the UI.
  - Which one becomes the default depends on the live check.
- **Spec open decision, sign-in redirect method:** neither a custom protocol nor a loopback server. The login window reads the redirect URL directly.
- **Tokens at rest (deviation from the spec's "access tokens stay in memory"):** Twitch's implicit-flow and Android-client tokens are long-lived access tokens with no refresh token, so the access token is the long-lived secret. It's stored together with user ID, login, client ID and device ID as one `safeStorage`-encrypted blob in `userData/session.bin`, written atomically. A blob that can't be decrypted is deleted.
- **Linux without a keyring (spec open decision): don't persist.** With `getSelectedStorageBackend() === 'basic_text'` the session stays in memory only, and the user signs in each launch.
- **Startup:** `auth.start()` runs after the window opens. If Twitch is unreachable within 30s, the saved session is kept as `signedIn` with `verified: false`. A token Twitch rejects, or one issued to a different client ID, is deleted and the user is asked to sign in again.
- **Sign-out:** clears the in-memory token, `session.bin` and the login partition's storage, so the next sign-in asks for credentials.
- **Electron's `net.fetch` refuses custom `Origin` and `Referer` headers** (`net::ERR_FAILED` and `net::ERR_BLOCKED_BY_CLIENT`), and Twitch's clients (and upstream) send both on GQL and identity calls. `session.webRequest` doesn't see main-process `net.fetch` requests, so it can't add them either. `createNetFetch` is now built on `net.request`, which accepts Origin as its `origin` option and Referer once `referrerPolicy: 'unsafe-url'` is set. It's the same network stack, so the spec's intent (system proxy and certificate store) holds; session cookies aren't sent. Found by the e2e device-code test. `e2e/tests/network.spec.ts` asserts that `net.fetch` still refuses them, so a future Electron that allows them gets noticed.
- **E2E:** `e2e/tests/mock-twitch.ts` serves the login redirect, `/oauth2/validate`, `/oauth2/device` and `/oauth2/token`, and requires Origin and Referer on identity calls. `auth.spec.ts` covers:
  - login-window sign-in, with the token absent from every IPC reply, the DOM, cookies and web storage, and absent in plain text from `session.bin`
  - restore after a restart, then sign-out clearing `session.bin` and the login cookies
  - device-code sign-in
  - a revoked token at startup
- **Test isolation:** dev builds read `TDC_TWITCH_ENDPOINTS` (JSON; ignored when packaged). The e2e helper points every endpoint at a closed local port unless a test supplies a mock, so no test reaches the real Twitch.

## 2026-10-30 · M7 live check: device codes need the Android TV client; login window gets an address bar

- **What we found live:** the login window signed in with the Android app client (Kyle's account). Device code with the Android app client fails with `400 invalid client`, which explains why upstream's device-code function is unused. An anonymous probe showed Twitch _does_ issue device codes to the Android TV client (`ue6666qo983tsx6so1t0vnawi233wa`, from upstream's client list).
- **Decision (Kyle): keep device code, using the Android TV client.**
  - A session now belongs to the client its token was issued to: login window means the Android app, device code means the Android TV app.
  - `StoredSession.clientId` picks the profile on restore, and a saved session for an unknown client is discarded.
  - `GqlAuth.headers()` now carries the full client identity (`Client-Id`, `Origin`, `Referer`, `User-Agent`), so the GQL client no longer holds a profile.
  - The identity client sends its profile's user agent.
- **Open:** whether Twitch counts drops for Android TV client tokens is only known once the miner runs (M7b). The login window stays the primary method.
- **Activation link:** the Android TV client's `verification_uri` comes back without the code, so `activationUrl()` adds `?device-code=<code>` when missing. The "Open twitch.tv/activate" button then opens your browser with the code already filled in (Kyle's suggestion).
- **Why not your own browser for the main sign-in:** with the Android app client, the token only comes back on a redirect to `https://www.twitch.tv/#access_token=…`, which an app can't read from your browser. Twitch won't redirect to `localhost` or a custom protocol for a client we don't own, and a Twitch app we register ourselves gets tokens that can't collect drops. Device code is the browser-based option.
- **Login window trust (Kyle: mini browser bar):** the window is a `BaseWindow` with two `WebContentsView`s.
  - The top one is our own address bar: static HTML from a `data:` URL, JavaScript off, its own in-memory partition, CSP `default-src 'none'`. It shows the live host and path (never the query or `#…`, so the token never appears), plus "Secure connection" for https or "Not secure" otherwise.
  - The window title is "Sign in to Twitch (host)".
  - The account panel explains each method before you start: what opens, to check for 🔒 www.twitch.tv, and that your password goes only to Twitch.
  - Both views' webContents are closed with the window.
- **Login window follow-ups (Kyle):**
  - **Address bar restyled** like a browser's read-only field: muted fill, a 6px radius, the lock (or a red "Not secure" chip) inside the field on the left, host and path with no gap between them. The line height was fixed so descenders aren't clipped.
  - **Window locked down:** it isn't resizable, maximizable or fullscreenable, and has no menu.
  - **No DevTools:** both views have `devTools: false`.
  - **No zoom:** Electron only zooms through menu items (Ctrl+wheel just emits `zoom-changed`), so with no window menu there's no zoom path on Windows or Linux. `before-input-event` blocks the zoom and DevTools shortcuts, which also covers macOS's global app menu, and pinch zoom is pinned to 1.
  - **Tests:** e2e checks the window flags and that `openDevTools()` does nothing (it fails when the protections are removed). Unit tests cover the blocked and allowed shortcuts. An e2e Ctrl+wheel zoom check was dropped because it passed even without protection, so it proved nothing.
- **Live re-check (Kyle, 2026-10-30): both sign-in methods work against real Twitch.** The login window signs in as the Android app; the code flow signs in as the Android TV app, with the code pre-filled on twitch.tv/activate. Kyle notes that, historically, the Android TV client is the one with access to the campaign and drop GQL queries; to be confirmed when the miner first fetches the inventory (M7b).
- **Code sign-in is the only visible method (Kyle, 2026-10-30).** The account panel shows a single "Sign in with Twitch" button that runs the device-code flow (Android TV client), with the code pre-filled on twitch.tv/activate. The login-window strategy stays in core and main, reachable only through `auth:signIn { method: 'loginWindow' }`, so it can be tested later. Its e2e tests start it through IPC.
- **safeStorage moved to the async API.** The sync `isEncryptionAvailable` / `encryptString` / `decryptString` are deprecated in Electron 45 and logged warnings at startup. The session store uses `isAsyncEncryptionAvailable`, `encryptStringAsync` and `decryptStringAsync`, is created asynchronously once the app is ready, and re-saves the session when decryption reports `shouldReEncrypt` (the OS key rotated). Data written with the old API still decrypts with the new one (Electron docs).

## 2026-10-30 · M7b live probe: the Android TV session can't see campaigns

- **How:** a dev-only probe (`apps/desktop/src/main/dev/gql-probe.ts`, `TDC_DEV_GQL_PROBE=1`, ignored when packaged) runs only read-only GQL queries on a saved session and saves the raw responses under `userData/gql-probe/`. It ran on a copy of Kyle's Android TV session. Windows `safeStorage` needs the profile's `Local State` file as well as `session.bin`.
- **Results for the Android TV session:** every query returned HTTP 200 with no GQL errors, and every response matched our schemas, but:
  - `Inventory` ✅ full data for in-progress campaigns (7) and claimed rewards (904).
  - `ViewerDropsDashboard` (campaign list) ❌ `currentUser.dropCampaigns: null`, with or without `fetchRewardCampaigns`.
  - `DropCampaignDetails` ❌ `dropCampaign: null`, keyed by login or by user ID. (Upstream passes the user ID as `channelLogin`; `CampaignDetailsQuery` should follow that.)
  - `DirectoryPage_Game`, `VideoPlayerStreamInfoOverlayChannel`, `DropsHighlightService_AvailableDrops`, `DropCurrentSessionContext` and `PlaybackAccessToken` ✅.
  - `AvailableDrops` includes campaign name, game, end time and drops with benefits for live channels, but no account-link status, allow-list or start/status.
- **Meaning:** an Android TV session can watch and progress drops, but can't discover campaigns you haven't started. That's likely why upstream signs in as the Android app instead. Next step: probe an Android app session (login window) before choosing the sign-in method for good.
- **Android app session probe (Kyle signed in through the login window, separate scratch profile), 2026-10-30:** `ViewerDropsDashboard` returns 141 campaigns (120 active, 21 expired). `DropCampaignDetails` returns full data, including allow-lists (e.g. 37 channels) and the per-campaign `self.isAccountConnected`, **when `channelLogin` is the user ID** (`user: null` with the login, for either client). Inventory and every channel/watch query work as they did for the Android TV session.
  - **Conclusion:** only the Android app client (login window) can discover campaigns, as upstream does. An Android TV (device-code) session can only progress campaigns already in your inventory.
  - **Fix:** `CampaignDetailsQuery` now takes `{ campaignId, userId }` and sends the ID as `channelLogin`.
  - **Clean-up:** the copied `session.bin` files in the scratch probe profiles were deleted afterwards. The raw responses stay in the scratchpad, to be scrubbed into fixtures.
- **Sign-in follows upstream (Kyle: "do whatever the other miner does"), 2026-10-30:** the login window (Android app client) is the only visible method, under "Sign in with Twitch". The device-code strategy (Android TV client) stays in core and main, reachable through `auth:signIn { method: 'deviceCode' }`, with its e2e test starting it through IPC. This supersedes the earlier "code sign-in is the only visible method" entry.

## 2026-10-30 · M7b: live fixtures and the GQL → domain mapping

- **Fixtures:** `packages/api/fixtures/twitch/*.json`, exported as `@tdc/api/fixtures/*`. They're real Android app session responses from the probe, anonymised by a scrub script kept outside the repo. User ID → `10000001` (also inside `dropInstanceID`s), login → `test_user`, request IDs → `REQUEST`, long lists trimmed. The scrub refuses to write anything still containing the user ID, login or an IP-like value. The playback token response is excluded (signed credential with an IP). `live-fixtures.test.ts` parses every fixture with our schemas and asserts the facts we rely on.
- **What the live data showed:**
  - Detail responses have no box art and no per-drop progress (`self`).
  - Campaign-list entries carry box art and `self.isAccountConnected`.
  - Inventory entries carry progress and `dropInstanceID`.
  - Some allow-list channels have no display name.
- **Mapping (`packages/core/src/inventory/mapping.ts`):** as upstream, campaign data is merged in layers (`mergeRaw`): inventory over campaign-list entry over details. A nested object merges; a list is taken whole from the higher layer.
  - The merged object is validated with `gql.CampaignDetails`, then converted.
  - The campaigns built are those in progress plus those with details. Campaigns without a game are skipped; ones that don't validate are skipped and reported.
  - Without progress data, a drop counts as claimed when all its awarded rewards (`gameEventDrops.lastAwardedAt`) fall inside the drop's window.
  - Claimed drops count as complete.
  - Box art URLs lose their `-WxH` size suffix.
  - Unknown benefit types map to `UNKNOWN`, unknown statuses to `ACTIVE`.
- **Domain rules:**
  - A precondition drop that isn't in the campaign doesn't block (upstream would crash on it).
  - Progress updates apply the same change to every drop in the campaign, clamped to each drop's required minutes.

## 2026-10-30 · M7b: inventory, channel and watch services

- **Inventory (`createInventoryService`):**
  - `refresh()` fetches `Inventory`, then `ViewerDropsDashboard`, then `DropCampaignDetails` (batched 20 at a time, by user ID) for active and upcoming list entries, and builds campaigns with the mapping. If the campaign list is missing (an Android TV session), it warns and keeps the in-progress campaigns.
  - It also handles progress updates, estimated minutes and late claim IDs.
  - `claim()` calls `ClaimDrop` and treats `ELIGIBLE_FOR_ALL` or `DROP_INSTANCE_ALREADY_CLAIMED` as success, then marks the drop claimed and records it in the storage claim history. Other answers or GQL errors leave the drop unclaimed.
  - `claimAll()` claims every claimable drop in non-upcoming campaigns. The live inventory had three finished but unclaimed Crimson Desert drops, which the test now covers.
- **Channels (`createChannelService`):**
  - `refresh()` covers wanted, earnable-within-the-hour campaigns. Allow-listed channels are checked live in bulk (`StreamInfo`, batched), and offline ones are kept but rank last. Games without allow-lists get live, drops-enabled streams from `DirectoryPage_Game` (20 per game). Channel ID is the broadcaster's ID, not the stream's.
  - Results are ranked and capped at 199.
  - With the available-drops check on, a live channel counts as drops-enabled only if `AvailableDrops` lists a campaign we could earn there.
  - `updateStream`, `setOffline` and `setViewers` apply live events.
  - Directory slugs are built from the game name when Twitch gave none.
- **Watch (`createWatchService`):** one watch every 20s on the target channel. A progress-check event fires about 15s after each watch, if the target hasn't changed. A new target or `restart()` (after a claim) cuts the wait short. Failed watches are reported and the loop continues. Tested on the manual clock.
- **Test support:** `fakeGql` answers operations by name and validates every answer with the operation's schema, so fakes can't drift from the real response shapes. The services are tested on the live fixtures.

## 2026-10-30 · M7b: the miner

- **`createMiner` (`packages/core/src/miner/miner.ts`)** ports upstream's main loop. It's event-driven: its own actions (reload, games update, channel switch, claim, stream re-check, progress check) run one at a time through a queue, which replaces upstream's state-flag loop. Every decision uses the tested pure rules.
- **Reload:** inventory refresh, `claimAll` (each claim announced through `onClaim`), wanted games, channel refresh, PubSub topic sync for tracked channels, channel pick, and maintenance timers (campaign and drop windows within the hour, plus an hourly full reload).
- **Live events:**
  - `drop-progress` updates a drop that can be earned on the watched channel.
  - `drop-claim` records the claim ID and claims. After 4s it polls `CurrentDrop` up to 8 times, 2s apart, until Twitch moves on, then restarts watching, or reloads if the campaign is done on this channel.
  - `stream-down` takes effect at once. `stream-up` and `broadcast-settings-update` re-fetch after 120s.
  - `viewcount` updates viewers.
  - Reward notifications trigger a reload, and the notification is dismissed.
  - A failed watch re-checks the channel.
- **Progress:** when Twitch has reported nothing for 60s, the miner asks `CurrentDrop`. If that has nothing, it adds one estimated minute to the active campaign, and at the 15-minute cap it switches channel.
- **Other:** a manual channel choice wins while it's watchable. A failed task sets status `error` and retries a reload after 5 minutes. `stop()` unsubscribes everything and stops watching. The UI reads `snapshot()`: status, message, watched channel, active campaign and drop, and wanted games.
- **Tests:** 15 scenarios with in-memory service fakes, a fake PubSub and the manual clock.

## 2026-10-30 · M7b: wiring the miner into the app

- **Main → renderer events:** the contract gains `eventChannels` (`auth:state`, `miner:state`), each with a zod schema. `createEventPublisher` validates every payload before `webContents.send`, so a broken or over-full payload (a token, say) never reaches the window. The preload's `window.api.on` forwards only contract events and passes only the payload, never the IPC event object. `miner:state` is throttled to one send per 250 ms.
- **IPC:** `miner:getState`, `miner:reload` (queued; returns at once) and `miner:selectChannel` (an ID, or none to let the miner choose).
- **Mining runtime (`apps/desktop/src/main/miner/runtime.ts`):** the composition root for mining. It builds the GQL client (5 requests per second), PubSub, HLS watcher and the inventory, channel and watch services, then the miner. The miner starts on sign-in and stops on sign-out; changing mining settings calls `refreshGames`. Claims show a system notification when `trayNotifications` is on. `before-quit` stops it.
- **Views (`views.ts`):** main turns domain objects into plain view objects (dates as ISO strings, shown minutes capped at the requirement, campaigns sorted active, upcoming, then ended). The renderer never sees domain types.
- **Probe mode:** with `TDC_DEV_GQL_PROBE` set (dev builds only), mining doesn't start, so the read-only probe never claims anything.
- **Renderer:** `useLive` loads state once over IPC and then follows the events through TanStack Query's cache, which replaces the auth polling. The temporary UI gains a Mining panel on the Main tab (status, watched channel, active drop progress, wanted games, reload, channel table with manual choice) and an Inventory tab (campaigns with state, dates, account link and drops).
- **E2E:** the mock Twitch answers GQL from the anonymised fixtures, requires a valid token, and records operations and claims. The test signs in, waits for the miner to go idle, checks that the three finished Crimson Desert drops were claimed, and checks the Inventory tab.
- **Not yet:** a GQL 401 doesn't invalidate the session yet, PubSub ignores the proxy setting, and images aren't shown (the image cache comes with M10).

## 2026-10-30 · M7b: fixes from the first live run

- **Endless waits spun.** `setTimeout` turns delays above 2^31−1 ms (Infinity included) into 1 ms, so the idle watch loop's "wait until woken" fired constantly. `systemScheduler.sleep` now sets no timer for Infinity (only an abort ends it) and chains timers for longer finite delays. The kernel `Scheduler` contract says so.
- **Claims only for connected game accounts.** Twitch answered `ELIGIBLE_FOR_ALL` to claims for a game account that isn't connected, yet kept listing the drops unclaimed, so every reload claimed and announced them again. We now claim only when the campaign's account is connected (badge and emote campaigns need no connection). A finished drop waiting for a connection shows "Ready to claim: connect your game account…" in the UI (`DropView.awaitsConnection`), and the user claims it on Twitch after connecting. That way Twitch never sees automatic claims that can't succeed.
- **Each claim is asked once per run.** If Twitch confirms a claim but still lists the drop unclaimed, we don't ask again until the next start. `DROP_INSTANCE_ALREADY_CLAIMED` marks the drop claimed without recording or announcing a new claim. The claim log includes Twitch's status.
- **Saved sessions log their client** on restore, which showed the live session was an Android TV one (no campaign list).

## 2026-10-30 · No passkeys in the app

- Twitch's sign-in page offers passkeys, and inside Electron on Windows that opens a Windows Security (Windows Hello) dialog. Electron has no per-window setting for WebAuthn, so main starts Chromium with `--disable-blink-features=WebAuth`. Pages then have no `PublicKeyCredential`, and Twitch's page falls back to username and password. Our own renderer doesn't use WebAuthn, so the app-wide switch costs nothing. Checked with a probe (`PublicKeyCredential` is gone, even in a secure context; the `WebAuthentication` name does nothing) and in the login-window e2e test.

## 2026-10-30 · Claims read Twitch's account-link error

- A claim the user's browser made for the unlinked Crimson Desert account came back with `status: ELIGIBLE_FOR_ALL`, but also `isUserAccountConnected: false` and `error.code: ACCOUNT_LINK_REQUIRED`. Twitch's campaign data still called that account connected. The link is checked on the publisher's side, so only the claim answer shows the problem.
- `ClaimDrop` now uses twitch.tv's current persisted query (`3b8a08f5…`), which returns those fields; upstream's older one (`a455deea…`) answers with `status` only. Both hashes are still known to Twitch: checked without a token or claim input, so nothing was claimed (a made-up hash returns `PersistedQueryNotFound`).
- `ACCOUNT_LINK_REQUIRED` or `isUserAccountConnected: false`: the drop stays unclaimed, nothing is recorded or announced, and the campaign counts as not linked for the rest of the run, so it isn't asked again and the UI shows "Ready to claim: connect your game account…". Any other `error` is a failed claim.

## 2026-10-30 · M8: tray, close to tray, pause and resume

- **Tray (`apps/desktop/src/main/shell/`):** one tray icon, the app icon with a coloured status badge (blue loading, grey idle, green mining, red problem, amber paused; plain when stopped). Badges are painted onto the icon's bitmap at 2x, not shipped as extra image files. The tooltip and a disabled first menu line show the status ("Mining Rust on Streamer · 35/60 min"). The menu has Show/Hide window, Reload campaigns (only while the miner runs) and Quit. Clicking the icon shows or hides the window on Windows and macOS; on Linux the menu is the way in, because desktops treat clicks differently. A pure `trayContent()` decides the content, and the adapter only renders it (and skips renders when nothing changed). macOS template images are left for the UI revamp.
- **Close to tray:** a new `general.closeToTray` setting, on by default, because a miner is meant to keep running. Closing the window hides it; Quit from the tray (or quitting the app) really quits. "Start minimised when started at login" now starts in the tray. If there's no tray, closing quits as before. Invisible e2e runs create no tray, so tests don't put an icon on the developer's taskbar; those runs act as if it existed.
- **Connectivity (`packages/core/src/connectivity`):** online, offline or asleep. `net.isOnline()` is checked every 5s (Electron documents only its `false` as reliable, so it's used to detect going offline). `powerMonitor` suspend/resume covers sleep. While not online, the mining runtime stops the miner and the view says `paused` with the reason. Back online, it re-validates the saved session first, then starts the miner fresh (a full reload), as the port plan decided. Failed-request signals aren't used yet; a dead network that `net.isOnline()` misses still shows up as request errors and the miner's retry.
- **Tests:** tray content and the badge painter are unit-tested; e2e covers hiding on close, quitting when the setting is off, and pause/resume via emitted `powerMonitor` events against the mock Twitch.

## 2026-10-30 · M9: logging and crash reports

- **electron-log 5 (`electron-log/main`) in main only.** `createAppLogger` implements the kernel `Logger` on it: one file, `<profile>/logs/main.log`, rotated at 5 MB (electron-log keeps one `main.old.log`), lines `[time] [level] [scope] message {fields}`, and the console in development. The level follows the logging setting. We never call `log.initialize()`: that bridges the renderer to the logger through a preload API, and our window gets nothing beyond the typed contract.
- **Errors from every process:** `watchProcesses` logs main's uncaught exceptions and unhandled rejections (with stacks); page and helper process crashes (`render-process-gone`, `child-process-gone`, page URLs without query or fragment); preload failures; unresponsive pages; and console errors printed by the app's own window, uncaught renderer errors included. Twitch's sign-in page reports only crashes, since its console isn't ours. A crashed app window is reloaded, at most once a minute.
- **Crash reports: local only, opt-in.** The user chose to keep dumps on the computer for now; an upload service can come later. A new `general.crashReports` setting, off by default, starts Electron's crash reporter with `uploadToServer: false` before any window opens, or when turned on. Electron can't stop the reporter once started, so turning it off takes effect at the next launch; the Settings screen says so. Dumps go to `<profile>/Crashpad`.
- **Settings screen:** the crash reports checkbox and an "Open logs folder" button. That's a new `app:openLogsFolder` channel, which opens a folder fixed by main; the renderer can't name a path.
- **Tests:** e2e forces an error in main and in the window and finds both in the log file. It kills the window's renderer and sees it logged and reloaded, and crashes the main process for real (`process.crash()`): no dump without consent, a dump with it. Killing a page process doesn't produce a dump, so it can't test consent.

## 2026-10-31 · M10: packaging, fuses and the image cache

- **Packaging (`apps/desktop/electron-builder.yml`):** only `out/**` and `resources/**` (plus the generated package.json) go into `app.asar`; source maps are left out. The packaged `package.json` is named `twitch-drop-collector`, because the workspace name (`@tdc/desktop`) broke the NSIS output path. Windows builds a one-click per-user NSIS installer; macOS dmg and Linux AppImage and deb are configured but can only be built on those platforms (M11's CI). `publish` is off until M11 picks the update host. The macOS camera, microphone and folder usage strings from the template are gone: the app asks for none of them.
- **No runtime dependencies to collect.** Everything, electron-log included, is bundled by electron-vite, and storage uses `node:sqlite` (M5), so there are no native modules. electron-builder finds no `node_modules` to copy, so whether it resolves `catalog:` ranges (spec, "Unverified") stays moot.
- **Fuses**, flipped by electron-builder's `electronFuses` before signing: `runAsNode`, `enableNodeOptionsEnvironmentVariable`, `enableNodeCliInspectArguments` and `grantFileProtocolExtraPrivileges` are off. `enableEmbeddedAsarIntegrityValidation`, `onlyLoadAppFromAsar` and `enableCookieEncryption` are on. Cookie encryption is a one-way switch (it can't be turned off later without losing the cookie store); the only cookies are Twitch's in the sign-in partition. Asar integrity works on Windows and macOS, not Linux. Nothing forks with `ELECTRON_RUN_AS_NODE`; `yarn test:electron` uses the unfused `electron` package, not the packaged app.
- **Packaged smoke test (`yarn test:packaged`):** it builds the unpacked app, then `apps/desktop/scripts/smoke-packaged.mjs` checks three things. The fuses are as configured (read with `@electron/fuses`). The app starts on a fresh temporary profile (`--user-data-dir`, which the packaged app honours), migrates its database, and logs "Main window ready" with no errors. And on Windows and macOS, a copy with one byte of `app.asar` flipped refuses to start (on Windows it ends with 0x80000003). Playwright can't drive the packaged app, because it needs the inspect flags the fuse turns off, so the e2e suite keeps running against the dev build. For this test, `TDC_E2E_INVISIBLE` is now honoured in packaged builds too; it only changes how windows are shown. Passed on Windows; macOS and Linux run in M11's CI.
- **Image cache (upstream `cache.py`):** box art and reward images reach the renderer as `tdc-image://cache/?url=<remote>`. Main serves that scheme on the default session only, so the sign-in window's partition can't use it. It answers only for https URLs on `*.jtvnw.net` (Twitch's CDN), fetches over `net` (proxy setting applies), and accepts jpeg, png, gif, webp or avif up to 5 MB. Files live in `<profile>/images`, named by the SHA-256 of their URL. The index is in the database (migration 2, `images`). Images unused for 30 days are evicted, then the least recently shown while the folder is over 200 MB. A URL that failed isn't asked for again for 5 minutes, and requests for the same URL are shared. The CSP allows `img-src tdc-image:`; the renderer still can't reach any remote host. The temporary UI shows box art in the inventory and reward images next to drops.
- **Installed app (verified on Windows):** the one-click installer installs for the current user to `%LOCALAPPDATA%Programs	witch-drop-collector`, adds Start menu and desktop shortcuts and an uninstall entry, and the installed app restores the session and reaches its main window. A stale installer, built before migration 2, found the newer database and moved it aside, which led to the M11 change below.

## 2026-10-31 · M11: updates, CI and releases

- **Update settings:** a new `updates` settings section, with no settings-file version bump needed (a missing section reads as its defaults).
  - `mode` is one of three values. `auto` downloads in the background, then offers Restart now and installs on quit otherwise. `notify`, the default, offers Update now, Later or Skip this version, and downloads only when asked. `off` doesn't check by itself.
  - `prereleases` offers pre-release versions too.
  - `skippedVersion` records Skip this version. Automatic checks hide that version, `auto` mode won't download it, and a skipped version that's already downloaded doesn't install on quit (`autoInstallOnAppQuit` follows it).
  - Later hides the offer for that version until the next start or a manual check.
  - Check for updates in settings always shows what it finds, a skipped version included, and works in every mode.
  - The settings form never saves `skippedVersion`; the banner and "Offer it again" do. So a form saved after a Skip can't undo it.
  - The default is `notify` because the user asked to choose between updating and carrying on; `auto` is one click away.
- **Updater (`apps/desktop/src/main/updates/updater.ts`):** decides when to check (30 s after start, then every 4 h), what to offer and when to download. electron-updater (6.8, matching electron-builder 26) sits behind a small `UpdateEngine` adapter with its own automatic download off, so the rules run in plain Node tests.
  - The first check runs 1 s after the pre-release setting changes.
  - Main publishes `updates:state` to the window. The window shows a banner above every tab, plus a status line and Check for updates in settings. A notification goes out only while the window is hidden and notifications are on.
  - `install` sets `quitting` first, so closing to the tray doesn't swallow the quit.
  - The proxy setting applies to electron-updater's own session too.
  - Errors are shortened for the UI: a 404 reads "no published releases were found".
  - A check that finds nothing published for this build is "up to date", only logged. That covers no releases, no stable release while pre-releases are off, and a tag whose update files are still uploading (the tag reaches the feed before the build finishes). The first tagged release showed those as errors.
  - Updates are on only in packaged builds that electron-updater can update (`isUpdaterActive`: NSIS, AppImage, deb, dmg/zip), and never in invisible test runs.
- **Hosting:** GitHub Releases on `kyleshrader/twitch-drop-collector`. That repository doesn't exist yet; this checkout has no remote.
  - `generateUpdatesFilesForAllChannels` writes a feed file per channel (`latest.yml`, `beta.yml`, …), so stable builds never see pre-releases.
  - Build jobs upload into a draft release for the tag, and a last job publishes it. A version with a pre-release part is marked pre-release and not latest.
- **Newer database:** `openStorage` no longer moves aside a database from a newer schema. It throws `NewerDatabaseError`, leaves the file untouched, and main shows "Your data was saved by a newer version…" and exits. This usually means an older build was started (it happened in M10 with a stale installer), and the newer build still needs the data. Corrupt files are still moved aside.
- **CI (`.github/workflows/ci.yml`):** Windows, macOS and Linux each run `yarn check`, the e2e suite and `yarn test:packaged`; Linux also runs the formatting check.
  - Node comes from `.node-version`, and Corepack is installed explicitly.
  - Linux runs under `xvfb-run`, after allowing the unprivileged user namespaces that Ubuntu's AppArmor blocks and Chromium's sandbox needs.
  - Action versions are current majors: checkout v7, setup-node v7, upload-artifact v7.
- **Release (`.github/workflows/release.yml`):** a `v<version>` tag must match `apps/desktop/package.json`. Signing is optional per platform, so builds without credentials come out unsigned instead of failing.
  - Windows signs with Azure Trusted Signing (`win.azureSignOptions`, passed on the command line only when the Azure secrets exist). `publisherName` also goes into `app-update.yml`, so the updater checks downloads are signed by that publisher.
  - macOS uses a Developer ID certificate (`CSC_LINK`), and notarization (App Store Connect API key) is turned on only when its secrets exist.
  - macOS can only update a signed app.
- **Where M11 stands (2026-10-31):**
  - CI passes on Windows, macOS and Linux. Each job's summary has one test report, with a section per package (`tooling/vitest.config.mjs`, `tooling/scripts/test-report.mjs`).
  - `v0.1.0-beta.1` is published as a pre-release from the release workflow, unsigned, with installers and update feeds for all three platforms. The `.deb` needed a `homepage` in the app's package.json.
  - Signing is deferred by the user's choice: no Azure Trusted Signing or Apple Developer account for now. The workflow signs as soon as the secrets exist. Until then SmartScreen and Gatekeeper warn, and macOS can't apply updates.
  - Testing a second release (auto mode, Skip this version) is skipped by the user's choice; the updater's rules are unit-tested.
- **Keyring in e2e (found when CI first ran):** Playwright's Electron loader appends Chromium switches meant for browsers it drives, including `--password-store=basic`. On Linux that forces safeStorage onto its hard-coded `basic_text` key, so the app correctly kept the session in memory only, and the sign-in tests that check `session.bin` failed. Launched normally, the app found the GNOME keyring (checked in a Linux container). E2e runs set `TDC_E2E_REAL_KEYRING=1`, and a dev build then removes the switch before the app is ready. Packaged builds ignore it. Linux CI runs the suite with an unlocked GNOME keyring on a D-Bus session, and `turbo.json` passes the display, D-Bus and desktop variables through to `test:e2e`, since Turborepo's strict env mode drops undeclared variables. On macOS the same loader adds `--use-mock-keychain`, which still encrypts, so it's left alone.

## 2026-10-31 · M12: end-to-end coverage

- **Mining end to end (`e2e/tests/miner.spec.ts`):** with a game on the priority list, the app watches its most-watched live channel, shows progress and claims that arrive over PubSub, moves on to the next drop, switches channels when the stream ends, follows a manual channel pick, goes idle when the game leaves the priority list, and stops on sign-out.
- **Mock Twitch (`e2e/tests/mock-twitch.ts`):** besides login, identity and GQL it now serves Usher and the HLS playlists (segment HEAD requests are recorded as watching), and PubSub on the same port. Tests publish messages to the topics the app listens to.
  - The fixtures' dates are moved so that their capture moment (about 2026-10-30 09:00 UTC) is now. Without this the campaigns had already ended, and the existing miner test would have changed meaning as the remaining ones expired.
  - The one fixture campaign that's linked and has no allow-list (Black Desert) is the mining game. The directory fixture's streams are served as Black Desert streams for its slug.
- **Window state missed changes (found by the Linux CI run):** each screen subscribed to main's state events only while it was shown, and the cached state never goes stale, so a change made while another tab was open (saving settings, for one) didn't show until the next change. The window now follows `miner:state`, `auth:state` and `updates:state` for its whole life (`followLiveState` in `live.ts`). The mining test stays on Settings until the change has gone out, so it catches this on every platform. Faster runners had hidden it by switching back within the 250 ms event throttle.
- **Notifications in tests:** invisible e2e runs log notifications (`Notification` with title and body) instead of showing them, so claims no longer pop up on the developer's desktop. Tests check claim notifications in the log.
- **Covered elsewhere:** the updater's rules and the tray menu are unit-tested. Updates are off in unpackaged builds, so the e2e suite only checks that settings says so.

## 2026-10-31 · Priority and exclude lists: search with suggestions

- The priority and exclude lists in settings are lists edited through a search box (`GameListEditor.tsx`) instead of one-per-line text boxes. Typing filters the games that have an active or upcoming campaign, A to Z with box art. Games already on the list are left out. Enter or "Add “…”" adds any name as typed, so a game with no campaign yet can still be listed (names must match Twitch's, as before).
- It's an ARIA combobox: arrow keys, Enter and Escape work, and the suggestions are a labelled listbox, so e2e tests drive it by role.
- The priority list has ↑/↓ buttons for its order, and both lists have remove buttons.
- A game can be on only one of the two lists: each editor neither suggests nor accepts the other list's games.
- The suggestions stay open after each add (the user prefers adding several in a row). They sit in the page flow and push what follows down, so they never cover the next field, where a stray click would add a game.
- Suggestions come from the miner's campaigns, so they appear once signed in and loaded. Searching Twitch's whole game catalog would need another GQL operation, checked live first; not done.

## 2026-10-31 · Manual channel picks say when they can't work

- "Watch this" seemed broken on a live account: the list showed 199 channels (many from allow-lists), and the miner silently ignores a pick that wouldn't progress a wanted drop (offline, drops off, another game, or nothing earnable such as an unlinked campaign). That rule stays; the list now follows it.
- Each channel in the miner view carries `unwatchable` (`offline`, `dropsOff`, `otherGame`, `nothingToEarn`), from `watchBlocker` in core, which agrees with `canWatch`. The list offers "Watch this" only on channels that can be watched, says why not on the others, and shows "Watching" on the current one.
- The view also reports the pick (`selected`), shown as "(your pick)" until "Let the miner choose" clears it. The miner logs when it can't follow a pick.
- M11 check: the installed 0.0.0 build on Windows found 0.1.0-beta.1 with pre-releases on, downloaded and installed it, and restarted as 0.1.0-beta.1. That is the "older build updates to it" criterion, unsigned.

## 2026-10-31 · Inventory filters, shop-style

- Instead of upstream's row of hide checkboxes, the inventory has a filter sidebar like a shop's: categories (Status, Game, Your lists, Game account, Progress, Rewards) with an option per value and a count. Nothing ticked in a category means it doesn't filter, so by default every campaign shows. Options in a category combine with "or", categories with "and". Each count is what that option would show given the search and the other categories (`inventory-filters.ts`, unit-tested).
- Options with nothing to show are greyed out and can't be ticked. The Game category lists games with campaigns, most first, eight at a time with "Show all". There's a search box, a Clear per category, and "Clear all filters".
- Game account has a "Not needed" option: campaigns with badge or emote rewards claim without a linked account, so they don't count as not linked. The campaign view carries `badgesEmotes` for this, and the card says "No game account needed".
- "Your lists" (Priority, Excluded, Neither) follows the priority and excluded games in settings, read from the same cache the settings screen updates on save. A game on both counts as excluded, as it does for the miner. Cards also say "Priority #n" or "Excluded".
- Each card has buttons for its game: "Add to priority" and "Add to excluded" when it's on neither list, otherwise "Remove from" the one it's on. They save straight to settings (a partial `mining` patch with just that list); additions go to the end of the list.
- The filters stay while switching tabs and start empty after a restart, so nothing stays hidden by a forgotten filter.
- Upstream's Help/About tab and log console are left out, by the user's choice.

## 2026-11-01 · Invisible test windows on Linux go off-screen

- E2e runs hid the main window with `opacity: 0`. On Linux a fully transparent window gets no frames, and every Playwright click or check waited about 2 s for one, so the inventory test needed 42 s on Linux (3 s on Windows) and timed out in CI. Found by timing it in a Linux container: a visible window took 3.3 s, and of the invisible options only `opacity` mattered.
- On Linux the test window is now opaque and placed at (-32000, -32000); elsewhere it stays transparent, since macOS pulls off-screen windows back. Both stay unfocusable and off the taskbar (`invisibleWindowOptions` in `policy.ts`). The Linux e2e suite went from about 1.5 minutes to 46 s, and the mining test no longer needs a longer timeout.

## 2026-11-01 · Classic and new UI side by side

- The new UI is built in place while the classic one stays available. `general.ui` (`classic` by default, or `next`) picks which one the window shows; the window's root (`Root.tsx`) follows the cached settings, so a switch takes effect at once. Existing settings files get the default (settings are read field by field), so no migration.
- Both UIs switch through `useUiChoice` (`ui-choice.ts`): the classic settings screen has "Try the new UI", the new UI has "Back to the classic UI". The classic settings form keeps whatever UI choice is saved, so a stale draft can't undo a switch.
- The new UI lives in `apps/desktop/src/renderer/src/next/`, with its own strings, and shares only the data layer (`live.ts`, `ipc.ts`, and pure logic such as `inventory-filters.ts`). Its styles are CSS modules (class names local to each file); the classic stylesheet is global but uses only its own class names plus `:root`, so the two don't collide. Under the strict TS config, CSS-module classes are read by destructuring, not dot access.
- The e2e suite runs on the classic UI; `ui-switch.spec.ts` covers switching both ways and across a restart. The new UI's screens get their own tests as they're built.
- When the new UI is done: delete the classic screens, `main.css`, `Root.tsx`'s switch, the setting and the classic-only tests in one change.

## 2026-11-07 · The new UI's first screens, and Up next as a configurable queue

- The new UI follows the mockup in `docs/new-ui/` (the agreed design is `docs/new-ui/ui-design.md`): a top bar with Drops and Library, notifications and the account menu; the Drops page with Current, Up next, Upcoming and Completed; the Library with a page per game; Settings and App updates pages; and the signed-out box. Steam-style dark is the default theme, light is plain, and System follows the computer.
- Libraries: lucide-react 1.60.0 for icons, used only through `next/icons.ts` so any icon can be swapped in one place; `@fontsource-variable/inter` 5.3.0 bundles Inter (the CSP allows no font hosts, and the app works offline). Both are pinned to exact versions released at least two weeks earlier.
- Routing is a small hash router (`next/router.ts`): back and forward (Alt+arrows and the mouse's side buttons), deep links, and a reload keeps the page. No routing library: three pages and a game ID didn't need one.
- Up next is a queue of campaign IDs (`packages/core/src/queue/`). Cards ("pieces") are worked out from the order on every read, so splitting a game is moving its campaigns apart and pieces merge again when they meet. What Twitch does isn't settled (does one watch progress a game's other campaigns? do a campaign's drops progress together?), so each assumption is a rule in the new `queue` settings section, editable on the Settings page, documented in `docs/new-ui/queue-rules.md`. The rules change the estimates and what can be reordered; we set the defaults once we know.
- Three Up next layouts share one order: by game (the mockup), by game and channel list (creator campaigns get their own cards), and one card per campaign.
- The queue drives mining only while the new UI is on: the miner ranks channels, and picks the campaign it reports, by queue position (`CampaignRank`, optional in `selection.ts`). With the classic UI it keeps the classic rules, so nothing changes there until the switch-over.
- Pause (`queue.paused`) stops the miner and survives restarts; the miner view reports `userPaused`. Collect now ranks a campaign first (`queue.focus`), or moves it to the top of a custom order.
- Queue changes go through `settings:update` like any setting; the renderer sends a whole new order and main normalises it under the split rule. No new IPC channels.
- Not built yet: history data (first-seen and claim times, missed campaigns, new-game notices, a History page), "Bump to Up next" for one excluded campaign, manual Claim when auto-claim failed, and the in-flight "picks up neighbouring pieces" drag animation. Hidden Completed entries are remembered per device in browser storage until the history data exists.
- The settings file is written to a temp file and renamed into place. On Windows the rename sometimes failed with EPERM while another process had the file open (seen in e2e, where the test reads the file; a virus scanner or the indexer can do the same), and the change was lost. The rename now retries briefly on EPERM, EACCES and EBUSY.
- Classic UI fix found on the way: the game list editor's suggestions push the form down, and closed on blur, so pressing Save (or anything below) with them open moved the button before the press ended and the click was lost. The mining e2e test started failing once the mock's campaigns (dated relative to today) made the list long enough. The suggestions now stay until the press ends, then close. The classic settings form also stops sending the `queue` section, which it doesn't show, so it can't overwrite the queue's order or pause.
- Campaigns expand to show their drops wherever one is listed in the new UI (Up next, Upcoming, a game's table in the Library): each drop's reward, progress, state, and its own dates when they differ from the campaign's (`next/DropList.tsx`).

## 2026-11-07 · Queue rules default to what Twitch's developer guide says

- Twitch's Drops campaign guide (dev.twitch.tv/docs/drops/campaign-guide) says a campaign's drops all gain watch time at once, and that every campaign live on a channel gets the progress. So `dropProgress` and `campaignProgress` default to `together`. Since Twitch has no campaign priority, the only way to hold a campaign back is to watch channels it doesn't accept, so `split` defaults to `byChannels`.
- These three are `RECOMMENDED_QUEUE_RULES` (in @tdc/config, mirrored in @tdc/ipc-contract for the renderer, and checked equal by settings-contract.test.ts). The new UI's Settings page marks the recommended options and has "Reset to recommended", which resets only these three; the user's own preferences (`newInCustom`, `linkedFirst`) stay.
- The other choices stay because Twitch's viewer Help Center says only one campaign progresses at a time. Answers that need no setting (drops have their own thresholds; drops in a campaign can't be ordered) are written up in docs/new-ui/queue-rules.md.
- Settings files that already store the old defaults keep them (settings are read field by field); "Reset to recommended" moves them over.

## 2026-11-07 · First steps of the history: first-seen and claim times

- A new table, `campaigns_seen` (migration 3), records when each campaign was first seen, as the inventory loads. It's the start of the local history in ui-design.md. It also counts every campaign a game has had, including ones Twitch no longer lists, so the Library shows "7 campaigns seen" instead of only what's active now. The count's tooltip breaks it down (active, completed, missed, no longer listed).
- Claim times come from the app's own claim records (`claims.claimed_at`, already kept), else from Twitch's inventory, which gives each reward's last award time (`gameEventDrops.lastAwardedAt`). That's used only when it falls in the drop's window, since Twitch keeps just the latest award of a reward. The miner view carries `claimedAt` per drop, `firstSeenAt` per campaign and `seenByGame`. The runtime re-reads them only when campaigns or claims change, not on every progress update.
- Completed now lists newest claims first, with the time ("Today, 13:42").
- The Library sorts and groups by list, account, A to Z, recently seen or recently claimed. The time-based sorts use date headings: Today, Yesterday, This week, Last week, Earlier this month, Last month, Older, and "Nothing claimed yet" for games with no claims (`pages/library.ts`, unit-tested). Weeks start on Monday.
- The Library's filters are icon toggles beside the collection menu, as in Steam's library: hide excluded (eye), active campaigns (play), claimed in the last 7 days (clock), unclaimed rewards (gift).
- The Drops page's Up next, Upcoming and Completed sections collapse from their headings. Each device remembers which are collapsed, in browser storage.
- In the Library's "Recently seen" sort, games under each heading are ordered by when their campaigns end: soonest end among running or upcoming campaigns first, then games with only ended campaigns, most recently ended first.
- The new UI scrolls on a middle click, as browsers do on Windows: click to start (a marker shows; the page scrolls towards the mouse, faster further away) and click again or press Escape to stop, or hold and drag and let go to stop. Electron leaves Chromium's own autoscroll off, and turning it on takes `enableBlinkFeatures`, which the Electron security checklist advises against, so it's done in the renderer (`next/autoscroll.ts`). Middle clicks on links, buttons and fields are left alone.

## 2026-11-07 · The pickaxe is the app icon

- The app, installer, window and tray icons were Electron's defaults. They're now the new UI's brand icon, lucide's pickaxe, drawn in white on the brand's blue-to-purple tile. `yarn workspace @tdc/desktop icons` (`scripts/render-icons.mjs`) reads the pickaxe from lucide's own icon data, so the app icon and the in-app mark can't drift apart. It rasterises the icon in a hidden Electron window and writes `build/icon.svg`, `build/icon.png` (1024), `build/icon.ico` (16 to 256), `build/icon.icns` (16 to 1024) and `resources/icon.png` (512). Sizes up to 48 px use a bolder stroke and less padding, so the pickaxe stays readable in the tray.
- The window takes the icon on Windows as well as Linux, so dev builds show it in the taskbar too.
- The new UI's top bar puts Library before Drops; Drops stays the home page.
- A game's page in the Library no longer shows a "First seen" column. The first-seen time is only used by the "Recently seen" sort.
- The main window can't be made smaller than 920 × 400, measured with the frame and title bar (Electron's `minWidth`/`minHeight` without `useContentSize`); that leaves about 904 × 361 for the page on Windows, where the new UI fits without scrolling sideways. It opens at 1100 × 720, up from 900 × 670, which was below the new minimum width.
- Long names in the Drops page lists (Up next campaigns and games, Upcoming and Completed rows, a campaign's drops) end in "…" when they don't fit; hovering a cut-off name shows it in full in the app's tooltip (`Truncated` in `next/parts.tsx`). In Up next the chevron and name share a line and the channel chip moves below, so short names are never cut.
- Popovers stay inside the window (`next/placement.ts`, unit-tested): one opens above its button when it fits better there, flips its alignment rather than run off a side, and scrolls inside when it fits on neither side. At the minimum window size the Up next sort menu, for one, opened past the bottom.
- The new UI's scrollbars are slim rounded thumbs in the theme's colours (a `--scroll` token per theme) on a clear track, without arrow buttons, styled with `::-webkit-scrollbar`. The standard `scrollbar-color` is deliberately not set, since Chromium would then ignore the rest.
- Text in the new UI can't be selected by default, as in a desktop app; text worth copying opts in with the `selectable` class (`Truncated` takes `selectable`): campaign and drop names, rewards, a drop's own dates, warnings, "progresses together" notes, why a campaign isn't mined, channel lists and a Completed drop's details. Game names, buttons, chips, counts and times stay unselectable.

## 2026-11-07 · Library search finds any Twitch game; the keyboard

- An ended campaign with some drops claimed shows "Partly claimed" on a game's page, not "Missed"; "Missed" means none were.
- Searching the Library also searches Twitch's games (categories), so a game with no drops can go on the priority or excluded list. Twitch's own clients don't persist this search under a hash we know, so `SearchGames` (`@tdc/api`) sends GQL query text (`searchCategories`) instead of a persisted-query hash; `GqlOperation` takes either. It goes through `games:search` (main validates a 1 to 100 character query) with the signed-in session, after typing pauses for 300 ms and from two characters. Results already in the Library are left out; the rest show under "On Twitch". A game opened from there gets a page with its list control. Once on a list, it stays in the Library (games on a list without campaigns are Library games, `name:<game>` in the address). Lists hold names only, so its box art lasts until the app restarts.
- A game's page has "View on Twitch": its category page (`twitch.tv/directory/category/<slug>`), or a category search for its name when the slug isn't known. Campaigns now carry the game's slug, and search results do too.
- Library headings collapse with the −/+ before them; clicking the name shows just that heading's games (`#/library/group/<key>`). The heading is one row, highlighted as a whole on hover; the half not under the mouse dims a little.
- Keyboard (`next/keyboard.ts`): Ctrl+F goes to the search (the Library's, from a page without one); F1 opens the account menu; Alt+1 and Alt+2 open Library and Drops; Alt+←/→ and mouse buttons 4/5 go back and forward; Ctrl+R and F5 refresh the campaigns. Shortcuts are declared with `aria-keyshortcuts` on their control, which screen readers announce too. Ctrl+R and F5 are handled in main (`before-input-event`, `isRefreshKey` in policy.ts), since electron-toolkit's shortcut handler swallows Ctrl+R in production and a reload would only restart the page.
- Lists marked `data-keys` take the arrow keys: the Library sidebar, the tiles, a game's campaign table, segmented buttons and the filter buttons are one Tab stop each, moved through with the arrows, Home and End. In Up next, Upcoming and Completed, ↑/↓ move to the same control in the card above or below, and Tab still goes through each card. In a popover, ↑/↓ move between items, and opening one from the keyboard focuses its first item.
- Focus outlines are drawn inside the element (`outline-offset: -2px`), so a scrolling or clipping parent, or the button beside it, can't cut them off. A field drawn as a box with icons (the Library search) shows the outline on the whole box. Library tiles have room, so theirs goes outside, clear of the cover and the name.
- A notification opens the Drops page at its campaign or drop (`#/drops/<id>`): the page scrolls to it, focuses it and highlights it briefly. The address then goes back to `#/drops`, so the same notification works again.
- Channel names (the one being watched, and the "Only on" lists) open the channel on Twitch in the browser. Campaigns now carry the logins of the channels they allow, since display names don't always match a channel's address.
- Game info is saved and kept current (`main/miner/game-info.ts`, table `games` from migration 4): Twitch's ID, the game's address (slug) and its box art, by name. Campaigns bring it for their games. Games on a list without one, and campaign games missing an address or art, are looked up by name (`GameByName`, GQL query text with `game(name:)`, batched). Saved info is looked up again after 7 days, checked every 6 hours and whenever the lists change. A game Twitch doesn't find is retried only after those 7 days. The miner view carries it (`games`), and a campaign missing box art or an address gets the saved one, so a game page keeps its picture and a working "View on Twitch" across restarts. Before this, a game known only from a search lost its address on restart, so "View on Twitch" fell back to a search.
- The account menu shows the account's Twitch profile picture (`UserAvatar`, fetched once per sign-in, served through the image cache), over the initials until it loads.

## 2026-11-09 · Watching for Twitch API changes

- Every Twitch response is checked against what the app expects, as it arrives: there's no separate test suite, so a change on Twitch's side is caught the first time it shows up. `@tdc/api` reports what it finds to an `ApiMonitor` (`packages/api/src/monitor.ts`): a GQL response that doesn't match its schema, an error message we don't know, a field Twitch failed to resolve, `PersistedQueryNotFound` (an outdated hash) and unexpected HTTP statuses (except 401, an ended session, and 429, rate limiting). The same applies to the identity endpoints, and to PubSub: frames and payloads that aren't JSON, unknown frame types, `ERR_BADTOPIC`, and payloads of the event types the miner uses (`video-playback-by-id`, `drop-progress`/`drop-claim`, `onsite-notifications`). Event types we don't use aren't checked, since Twitch sends many.
- For each difference the report gives the path, what was expected (that place in the schema, as JSON Schema from zod's `toJSONSchema`, without `additionalProperties`) and what came back. Reporting never breaks a request: a monitor that throws is ignored.
- Main keeps the issues (`main/api-issues/`): the same kind of mismatch at the same places, whatever the array index, is one issue with a count. Issues are saved in `api-issues.json` (at most 200), and written to their own log, `logs/twitch-api.log`: JSON lines with the expected and actual values. A repeat is written again at most hourly. The log moves to `twitch-api.old.log` at 2 MB.
- Everything is redacted before it's kept, shown or reported: values under keys that look secret (tokens, signatures, `value`, drop instance IDs, emails) are dropped. The signed-in user's ID and login are replaced with `<you>` wherever they appear. Identity responses keep only their shape. Long strings and lists are trimmed.
- A new issue raises one desktop notification with the error and warning counts, at most every 30 minutes, if notifications are on. Clicking it opens the logs folder. The bell has one notice with the counts, which opens the Twitch API page (`#/twitch-api`). That page isn't in the top bar; it's reached from the bell and from Settings. It lists the issues; one opens its expected vs actual view. "Report on GitHub" opens a new issue on the repository, filled in from main's redacted copy, for the user to read over and submit. Dismissing hides an issue until it happens again a day or more later. "Pause all activity" is the app's pause, which now also stops the game info look-ups, so a paused app sends nothing to Twitch. Its Test calls section lists the read-only requests the app uses (no claims, no watching); each can be run on its own, or all at once, showing whether it passed, how long it took and the response, redacted as above. A request that needs a campaign or a channel is listed only when there is one to ask about.
- "Simulate a change" checks a made-up avatar response against the real schema and reports it like a real mismatch, marked as a demo, so the log, the notification and the page can be tried without Twitch changing anything. Nothing is sent to Twitch. A demo always notifies (skipping the 30-minute limit) and comes back as soon as it is simulated again, even after being dismissed.

## 2026-11-10 · Up next groups by game or campaign; the queue rules are fixed; History

- Up next's grouping is now "Group by: Game | Campaign". The third layout, one card per game and channel list, is gone: every card now says which channels count, once in the header when all its campaigns accept the same ones ("Any channel", or "Only on a, b, c and 2 more"), otherwise on each campaign. With that shown, a channel-list grouping only repeated what the split rule does. A saved `layout: channels` falls back to `games` (settings are read field by field).
- The sort menu explains each sort in a line, marks the current one, and shows Custom as the state a drag or a move starts (it can't be picked; picking a sort replaces it). The button says "Sort: Priority". The two preferences that shape the sorts, "Linked games first" (`linkedFirst`) and "New campaigns in a custom order" (`newInCustom`), moved there from Settings.
- The queue rules Twitch's Drops campaign guide settled (2026-11-07) are no longer settings: `split` is `byChannels`, `dropProgress` and `campaignProgress` are `together`, as `TWITCH_QUEUE_RULES` in `packages/core/src/queue/queue.ts`. The queue still handles the other values, and its tests cover them, in case Twitch ever behaves as its viewer Help Center says. Settings files that still hold them are read without them. Settings' "Queue rules" section and "Reset to recommended" are gone.
- A History page (`#/history`, Alt+3, the top bar's third link), written up in `docs/new-ui/history.md`. Migration 5 adds what it needs: each claim's picture and whether its time is the app's or Twitch's, how each campaign stood when last seen (so an ended campaign shows as completed, part-done, missed, or not earnable), and watch sessions, counted a minute at a time while the miner watches. Claims Twitch's inventory shows with an award time are now recorded too, so they stay in the history after the campaign is gone. Main builds the timeline (`history:get`); the page filters by range, kind, text and game, with totals that double as filters.
- History also shows new games in the Library (a game's first campaigns, after the first load), campaigns starting (seen while upcoming), list changes, accounts linked, Pause and Continue, and app updates. Migration 6 adds a small event log (`events`: kind, time, JSON data) for the ones nothing else records. List changes are read from the settings, whichever screen made them. A link is noticed when a campaign that needed a linked account at the last look no longer does. The app version is recorded at a start where it changed.

## 2026-11-10 · Trailer, screenshots and a GitHub Pages site

- The README is now for visitors: a branded header, the trailer as a GIF, the features with screenshots, getting started and questions. Building, testing and the project's rules moved to `docs/DEVELOPMENT.md`.
- A project site in `site/` (plain HTML and CSS, Inter bundled with its OFL licence, nothing loaded from elsewhere), published to GitHub Pages by `.github/workflows/pages.yml` on pushes that touch it. Actions looked up on 2026-11-10: checkout v7, configure-pages v6, upload-pages-artifact v5, deploy-pages v5.
- The trailer and screenshots are generated from the app (`media/trailer/`, script in `SCRIPT.md`). They show the maintainer's own history: `demo-data.mjs` copies the database with `VACUUM INTO`, empties the cache and image index (they can hold account details), and keeps only the game lists from the settings. It never copies `session.bin`. The account is a demo one (the mock Twitch's `login`), and the live parts come from the mock Twitch. Watch sessions and events are made up from the real claims, since the app only started recording them on 2026-11-10.
- Scenes are recorded from the invisible window through Chromium's screencast (`e2e/media/`, `yarn workspace @tdc/e2e media`), with a drawn cursor. Overlays are HTML rendered to PNG in an offscreen Electron window. ffmpeg (installed with winget, Gyan.FFmpeg) composes them, with transitions on the bar lines. The music is April Showers by HoliznaCC0 (CC0 1.0, from Free Music Archive), downloaded by `music.mjs` and not committed. It's credited bottom right in the trailer, and on the site and in the README. A beat synthesised in code came first, and was replaced.
- Found on the way, in the app: an unpackaged build reports Electron's version from `app.getVersion()`, so History showed "Updated to 45.1.0". The version event is now recorded only in packaged builds. The Library showed "0 campaigns" for games on a list without a current campaign, because the history counts by Twitch's game ID and those games only had a name. It now looks the ID up in the saved game info.

## 2026-11-10 · Release builds share one draft, made before them

- v0.1.0-beta.2's three builds each looked for the tag's draft release and, finding none, created one. Two did so at the same moment, so the Windows installer and `latest.yml` went into a second draft. The published release had no Windows download or update feed, so Windows users on beta.1 weren't offered the update. The files were copied into the published release (their SHA-512 checked against `latest.yml`) and the extra draft deleted.
- The release workflow's `version` job now creates the draft for the tag before the builds start. electron-builder uploads into an existing draft with the same tag (`getOrCreateRelease` in electron-publish), so every platform lands in it.
- Before publishing, the workflow checks that the release has every installer the site and README link to (`-setup.exe`, `.dmg`, `.AppImage`, `.deb`) and every update feed (`latest.yml`, `latest-mac.yml`, `latest-linux.yml`), and fails if one is missing, instead of publishing an incomplete release.

## 2026-11-14 · The app keeps a full copy of every campaign

- Until now a campaign Twitch stopped listing was only counted: the Library's game page listed what Twitch reported at the moment, plus "Campaigns Twitch no longer lists are counted, but their details aren't kept yet." The app kept a campaign's name, first-seen time, dates, drop counts and the drops you claimed, but not the campaign itself.
- Now the runtime saves a full copy of every campaign (migration 7, `campaign_snapshots`): the campaign as the app shows it (`CampaignView`), with its picture, dates, channels, every drop with its rewards, required minutes, progress and claim. It saves whenever campaigns or claims change, and at least every 10 minutes while progress moves, replacing each campaign's previous copy.
- `library:pastCampaigns` returns the copies of campaigns Twitch no longer lists (`archived`, with `lastSeenAt`, and shown as ended whatever their end date said). A copy that no longer fits the view's shape is left out. The Library merges them with the current campaigns: a game's page lists them with their drops, marked "No longer listed" with when they were last seen, and its "listed by Twitch now" count leaves them out.
- Campaigns that disappeared before this change have no copy. They're still counted, and the game page says how many ("only their count is known").

## 2026-11-14 · A pass on the app's text

- The UI's text says only what a user needs, in plain, consistent terms: notes that repeated their label, lead paragraphs that explained the page, and text about how the app works inside are gone or a few words long (the Settings and History leads, the sort menu's footnote, the Up next estimate note, the Library's collection note, the logs row's note, the Twitch API page's long notes).
- One word for each thing: Pause and Resume (not Continue), "Couldn’t" (not "Could not"), "link" a game account (not "connect"), "Partly claimed" (not "part-done"), "No problems" for an empty Twitch API list, and curly apostrophes in the Twitch API issue summaries too. US spelling ("Grayed-out").
- The sample Twitch API issue is labelled "Sample" (was "Demo"). The README and site no longer say the screenshots come from the maintainer's own history.

## 2026-11-14 · The classic UI is gone

- The app has one UI, the one built in `renderer/src/next/`. The classic screens (main, account, mining, inventory, settings, updates, the game list editor) and the UI switch are removed, and so is the `general.ui` setting. A settings file that still has it is read without it (settings are read field by field). The miner always ranks by the Up next queue.
- What only the classic UI could set now has a place: Settings has Network (the proxy, checked as you type and saved when valid; connection quality), Diagnostics (log detail, keeping crash reports, the logs folder, the Twitch API checks), Updates, and "Confirm drops on each channel" (the available-drops check: one extra request per check that confirms a campaign you can earn runs on each live channel, for when a stream's drops tag is wrong; off by default). A Priority game's page in the Library shows its place in the list and moves it up or down.
- Updates: two switches, "Install updates automatically" (on by default now: download in the background, install on quit; off asks first) and "Get beta versions". The "never check" mode stays valid in the settings file but isn't offered.
- The device-code sign-in, still only reachable through IPC, shows its code and the activation link on the sign-in screen.
- `core` keeps its fallback ranking without a queue (priority list and `priorityMode`): the app no longer uses it, but it's covered by the miner and selection tests; removing it is a separate cleanup.
- The e2e tests that drove the classic screens now drive the new UI: the miner (claims, the idle state, Priority from the Library, progress and claims over PubSub, a stream ending, the channel menu, sign-out), settings (saved as they change, restart, a bad proxy, Priority order), sign-in (the account menu, the device code) and the smaller checks. The classic inventory and UI-switch tests are gone with their screens.

## 2026-12-27 · Upstream review; Twitch outages told apart from API changes

- Reviewed DevilXD/TwitchDropsMiner since `99d12fd`: one commit, Hungarian translations (`3548b67`). Nothing to port.
- "Confirm drops on each channel" (`availableDropsCheck`) is removed, with its query (`DropsHighlightService_AvailableDrops`). Adding it to the new UI was a mistake: upstream's maintainer says Twitch's answer became unreliable and can report drops as off on nearly every channel, which stops mining (upstream issue 1217). A settings file that still has it is read without it.
- An outage is no longer reported as a possible API change. "service error", timeouts, gateway errors ("502: Bad Gateway") and HTTP 5xx mean Twitch is having trouble (`isOutageError` in `packages/api/src/monitor.ts`), so they raise no issue or notification. On 2026-12-16 a half-hour outage had raised both. Shape mismatches, unknown errors and unknown persisted queries are still issues.
- The Twitch API page shows the last 30 days: the share of requests Twitch answered, a square per day, and when it was probably down. Kept in `api-health.json` (`apps/desktop/src/main/api-issues/api-health.ts`). Failures that a retry didn't get past, at most 15 minutes apart and spanning at least a minute, are one outage. This computer being offline isn't counted, and neither are an ended session or rate limiting.
- One request that fails with "service error" forever, while others work, would show there as an ongoing outage naming that request, not as an API issue.
- Left as they are: the progress check that can put the miner in its error state for one bad answer (it recovers by itself), the Upcoming section (Twitch no longer lists campaigns early, but it may again), and the hourly reload.

## 2026-12-27 · The Library's Drops view; History's New, Claimed and Missed views

- The Library has two views, for every game and on each game's page: Campaigns (as before) and Drops, a gallery of every claimed drop with its picture. The view is part of the address (`#/library/drops`, `#/library/<id>/drops`), so it stays while moving between games.
- `library:collected` returns the claim history plus drops the saved campaigns show as claimed without a time. A claim without a picture takes it from its campaign's copy, or from another claim of the same item when that item has only one picture.
- Repeats are one tile with a count. An item is a game, a name and a picture: games reuse names such as "2 Hour Reward" for different things. Clicking a tile shows the picture larger, with each campaign it came from and when it was claimed.
- The gallery follows the sidebar's search and filters, has its own search, and groups by date (of the latest claim) or game.
- History's Show control has New, Claimed, Missed and Completed as views of their own. Missed and Completed are strictly those outcomes: partly claimed campaigns, and ones the account couldn't earn, stay under Campaigns. The totals for completed and missed campaigns open the matching view, so their counts agree with the list.

## 2026-12-27 · Item views: videos of claimed Rust items

- The gallery shows a video of a claimed item turning, when the game's official site has one. Each game is a file in `apps/desktop/src/main/item-views/` (its page, its video host, how to read the page), listed in `sources.ts`. Rust is the first.
- Rust has no official 3D models or viewer. Facepunch's drops pages (twitch.facepunch.com and kick.facepunch.com, which list different items) have a short looping MP4 of each skin in the current round. Community copies of the game's files aren't used: they aren't official, and showing them would need a 3D renderer.
- The page lists only the current round, so the app saves each video when it's claimed and keeps it (`item-views/` in the user data folder, not part of the image cache's cleanup). The December 2026 team round, already off the page, is listed in `rust.ts`: its videos are still on Facepunch's server.
- A site is contacted only when the user has claimed one of its game's items and has no video of it. The page is read at most every 12 hours for the same items, and only for claims from the last 30 days; a site that couldn't be reached is tried again after 5 minutes. Videos come only from the source's own host, up to 10 MB, and must be MP4 files.
- Items are matched by name: the same words, or all the words of one name inside the other ("Team hJune" for "Team hJune Turret"). A name that fits several items gets no video.
- Main serves the saved files on `tdc-video://` (the only `media-src` in the content policy), with ranges so they loop. Video is still, with controls, when the system asks for reduced motion.
- `TDC_ITEM_VIEWS_ORIGIN` points tests at a mock site; ignored in packaged builds.

## 2026-12-27 · Kick beside Twitch (test branch)

- A Twitch / Kick switch in the top bar. Both use the same pages; the platform is the first part of the address (`#/kick/library`), and Twitch's addresses are unchanged. What differs between them is in `next/platform.ts`.
- Kick has its own session (`kick-session.bin`), database (`kick.db`) and settings sections (`kickMining`, `kickQueue`). Theme, tray, notifications, network and updates are shared. The Twitch miner isn't touched: Kick's is `packages/core/src/kick`, and both can run at once.
- Nothing contacts Kick until the user opens it or has a saved Kick session. Its campaigns are public, so they show before signing in.
- Sign-in is Kick's own form in a window whose cookies stay in memory. Kick has no login page (`/login` is the homepage, and the form is a dialog behind a button hidden in narrow windows), so the app presses that button and hides the homepage until the form shows. Its Google and Apple sign-in pages are allowed in that window. The app takes the `session_token` cookie once Kick says whose it is, and stores it encrypted.
- Watching is a viewer socket that names the livestream every two minutes; no video is played. Kick's reward ids repeat between campaigns, so a drop's id is the campaign's and the reward's.
- Checked live: campaigns, live channels, channel details, the watch interval, and how each request answers when signed out. **Not checked against a real account:** sign-in, progress, claims and the viewer socket, which follow the open-source kickdropsminer.
- A bot check (an answer that isn't JSON) is reported as an error. The app doesn't try to get past it.
- Kick's search needs more than a public request, so on Kick the Library finds only games with campaigns. The Twitch API page has no Kick counterpart yet.
- `yarn workspace @tdc/desktop build:test-app` builds a separate app, "Drop Collector Kick Test", with its own data and no updates, to try the branch beside the real one.
- `TDC_KICK_ORIGIN` points tests at a mock Kick (`e2e/tests/mock-kick.ts`); ignored in packaged builds.

## 2026-12-28 · One UI for Twitch and Kick; priority groups (Kick branch)

- The platform switch is gone: both platforms share every page, with a player for each along the bottom. The design is in docs/new-ui/ui-design.md, "One UI for both platforms". Addresses no longer start with a platform.
- **Priority groups** replace the single priority list. `settings.lists` holds the groups, the excluded games, and games collected on one platform only. It is the one place they're kept: `mining` and `kickMining` get their `priority` and `exclude` from it (`packages/config/src/lists.ts`), so neither miner changed, and settings updates can't set those two directly.
- Settings are version 2. A version 1 file is converted when read: the Twitch priority list becomes a group named Priority, followed by Kick's games that weren't on it. An older build that opens a version 2 file keeps the priority order and the excluded games, and loses the groups.
- Priority isn't a tab. It opens from the Library and Settings, belongs to the Library in the top bar, and has a tile view and a list view (remembered in browser storage, like other view choices).
- Games are matched between platforms by name, ignoring case, accents and punctuation (`gameKey`). Twitch's spelling is saved once it's known, because the miners match exact names.
- Kick's public campaigns load when the app starts, so they show before signing in. This replaces "nothing contacts Kick until the user opens it" from 2026-12-27; signed out, that list is the only thing requested.
- Group by (Game or Campaign) is removed from Up next: it shows games, and the panel shows each campaign. The setting stays in the file, unused by the UI.
- History merges both databases in the renderer. Campaign totals and list changes count per platform; a change to a shared list shows once.
- Archivo (`@fontsource-variable/archivo` 5.3.1, OFL) for headings.
- The site and README show the new UI. The trailer still shows the old one, and its recorder (`e2e/media/trailer.spec.ts`) needs new scenes.
- Checked with a real Kick account on 2026-12-27: sign-in, watching, progress, and six drops claimed by themselves, about an hour apart.
- Released in 0.1.0-beta.4.

## 2026-12-28 · New installs collect every game

- `priorityMode` now defaults to `endingSoonest` on both platforms, so games in no group ("Not set") are collected after the priority groups. Signing in is enough to start; before, nothing was collected until a game was added to a group.
- The starting groups are unchanged: an empty Priority, and Excluded, which is never collected. Unlinked games are still skipped.
- A saved choice stays as it is. "Mine Not set games" in Settings turns it off.

## 2026-12-28 · Stream Drop Collector: new name, app ID and data folder

- The app is renamed from Twitch Drop Collector, starting with 1.0.0. Names used by the main process are in `apps/desktop/src/main/identity.ts`; a test checks them against the build configuration.
- **App ID:** `com.github.kyleshrader.streamdropcollector`. The Windows installer finds the version it replaces by a GUID that electron-builder made from the old ID, so `nsis.guid` now names that GUID and must never change. Tried with two small apps set up the same way: the new installer closed the running old one and replaced it, shortcuts included. An upgraded install stays in its old program folder.
- **Data folder:** always `stream-drop-collector` (`stream-drop-collector-dev` in development), set in code. Electron's default is the product name, a folder that another app of the same name uses and empties when removed.
- **Moving the data:** the first start copies the old folder's data (`migration/data-folder.ts`) before anything opens a file. It includes `Local State`, which holds the key to the saved sign-ins on Windows, and leaves browser caches behind. The old folder isn't changed. If the old app is running, or the copy fails, the app says so and closes; the next start tries again.
- That the move is done is a hidden setting, `internal.dataMigration`. **Alternative:** a file of its own; the settings already had a place for it.
- The old "start at login" entry is removed, since Windows and Linux file it under the old ID and name. The Debian package replaces the old one.

## 2026-12-28 · Update notes in the app

- Every version has an entry in `apps/desktop/src/renderer/src/app/notes/versions.ts`. The popup, Settings → Update notes and the GitHub release all come from it, so the whole history works offline. **Alternative:** load the notes from GitHub.
- The popup opens once, the first time the window opens after an update. If versions were skipped it shows each of them, newest first. The last version shown is a hidden setting, `internal.notesSeen`; a new install starts with its own version there, so it gets no popup. Versions before 1.0.0 didn't keep track, so coming from one shows the newest only.
- **To release a version,** add its entry at the top with the release day. A test fails when the app's version has no entry. `scripts/release-notes.mjs` writes the GitHub text with the download links, and stops the release when the entry or its date is missing.

## 2026-12-28 · New website, user guide, README and trailer

- The site is two plain pages, `site/index.html` and `site/guide.html` (served at `/guide`), in the app's own look: Archivo and Inter, flat color, purple for Twitch and green for Kick. No build step. **Alternative:** a site generator; two pages don't need one.
- Search: each page has its own title, description, canonical address and link preview, and structured data for the app and the questions. `site/sitemap.xml` lists both. There's no `robots.txt`, because search engines only read one at the root of a domain.
- The download links point at the version the page was published with. `site.js` replaces them with the newest release's files, a finished one before a pre-release, and puts the visitor's system on the main button.
- The screenshots and the trailer show a made-up account (`e2e/media/demo.ts`). **Before:** a cleaned copy of the maintainer's own database, which nobody else could remake. The screenshots are WebP, about a quarter of the PNGs' size, and the README has a dark and a light set.

## 2026-12-29 · The Library keeps its list

- The Library is a list of every game beside the covers, as it was before the Kick redesign, in the current look. With hundreds of games, covers alone meant a lot of scrolling and no quick way from one game to the next. **Alternative:** a covers/list switch like Priority's; the list is useful next to both the covers and a game's page, so there is nothing to switch.
- Each group shows its first 24 covers, then "Show all", so one long group doesn't bury the rest.
- History's most watched games are single bars on a track again, split by platform. Dropdowns are drawn by the app (`Select` in `parts.tsx`): the system's arrow sat against the edge.

## 2026-12-29 · Up next as a timeline

- The Timeline from the redesign's first round is a second view of Up next: it goes above the list. It uses the queue's own estimates, so the two always agree; each entry now also says when it finishes (`finishesInMinutes`). **Alternative:** a page of its own; it shows the same games and needs the same sort, so it's a view.
- The times are estimates. Drops of one campaign count together, unless the campaign needs longer than its longest drop. Finishing within five minutes of a campaign's end counts as in time.

## 2026-12-29 · Up next is a list again, with its items in view

- The covers hid each game's items and progress behind a click, the game being collected most of all. Rows show them all, as Up next did before Kick, and Collect now and Link account are on each campaign. The covers and the side panel are gone from this page. **Alternative:** covers as a third view; it would show less than the list and need the panel back.
- Games that need a linked account are a section of their own, Not linked, which says that linking them adds them to the queue.

## 2026-12-30 · Items turn everywhere, not only in the large dialog

- Clips are now saved for unclaimed drops of listed campaigns too (excluded games skipped). `itemViews:get` maps a drop's picture to its clip, so only `ui/DropArt.tsx` looks it up; a picture that leads to two clips gets none.
- Small pictures play sprite sheets (90 frames of 96 px, 60 of 160 px) by stepping `background-position`, as the design does; large ones play the clip. Sliding the sheet with transforms instead clipped the last column at 2x scale. The renderer makes each sheet once from a canvas and main keeps it beside the clip. **Alternative:** ffmpeg in the app; a large dependency for two pictures per item.
- `tdc-video:` is CORS-enabled for the app's own origin only, so the canvas isn't tainted, and is allowed in `img-src`. Responses need `Content-Length`, or Chromium can't seek the clip.

## 2026-12-30 · Mini player

- A frameless window of its own on the same renderer page (`index.html?window=mini`), opened only from the button on Drops. `main/shell/mini-player.ts` owns it: place, size and keep on top are saved in `userData/mini-player.json`. **Alternative:** a section in the settings file; these are window state, not settings.
- The page reports its height over IPC and main sets the whole bounds, keeping the window on screen. The smallest size is moved by main following the pointer: an app-region drag would swallow the hover that shows Larger and Close.
- Main now sends events to every open app window, and pushes settings on every change. A window holds a pushed change while its own save is on the way (`live.ts`).
- With close to tray off, the mini player keeps the app running after the main window is closed, and closing it then quits.

## 2026-12-30 · Kick's categories can be searched

- `kick:searchGames` asks `kick.com/api/search`, which needs no sign-in. The site's newer `/api/v1/categories/search` on `web.kick.com` answered 400 to every request tried. **Alternative:** paging through every subcategory; hundreds of requests.
- Kick matches exact punctuation, has no order or limit, refuses fewer than three letters and fails on very broad words. `packages/api/src/kick/search.ts` puts the best match first and asks again with the longest word when a phrase finds nothing; a failed search isn't retried.
- The page gets up to 200 of Kick's results so a game Twitch found is marked as on both, and adds at most 12 that only Kick found. Each platform's results show as soon as it answers.

## 2026-12-30 · Steam games, main process side

- The account’s games are kept in `userData/steam.json`: names, app IDs and minutes played, no tokens, SteamID or profile address. How they are read from Steam isn’t decided yet, so `main/steam/steam-library.ts` only takes a list. **Alternative:** the settings file; thousands of games would be sent to the windows on every settings change.
- Games imported without a group go in `lists.added` (they show under Not set), and a list holds up to 5,000. It doesn’t change what is collected.
- Which platforms have a game is asked by name (Twitch in batches, Kick three at a time, pausing for five minutes when Kick refuses) and cached in `game-platforms.json`: a yes for 30 days, a no for 7. A question that failed has no answer rather than a no. **Alternative:** downloading every category; hundreds of requests for Kick alone.

## 2026-12-30 · Import from Steam, the window

- It lists every Steam game, and adds them to a group called My Steam Games just above Not set. The design listed only games outside the library, under "New", and added them to Not set; both were changed at the maintainer’s request. Games already in a group or Excluded start unticked, so an import doesn’t move them.
- Only the rows in view are drawn and asked about, since an account can have 20,000 games. A group takes the most played 5,000; the rest stay where they were.
- Connecting an account isn’t built, so the buttons that need one stay disabled. Steam gives no official way to read a private list of owned games: its OAuth is for cloud saves and Workshop, and its OpenID returns only who the user is.

## 2026-12-30 · A small service reads Steam's games

- `services/steam-games` runs on Vercel. It holds a Steam Web API key, has the user sign in on Steam's own page (OpenID, which only says who they are) in their normal browser, and returns their name and game list to the app over `127.0.0.1`. The list must be public in Steam; it can be made public for one import. Nothing about it is stored. **Why:** Steam gives no official way to read a private list, and the key can't ship in a public app.
- **Alternatives:** the key inside the app, where anyone could take it and Steam would withdraw it; each user getting their own key, a chore that asks for a domain name; and Steam's sign-in page inside the app, which the maintainer turned down.
- A shared key needs protecting: limits that grow with each strike, per address and per SteamID, and a daily budget for Steam calls, all in Redis. Without Redis, game lists are refused.
- Each request logs its time, step, result, timing, country, SteamID and a keyed hash of the address, for 7 days, so the maintainer can ban either by adding a Redis key. **Why keyed:** there are few enough IPv4 addresses to reverse a plain hash by trying them all. Responses are not logged. Hourly request counts are kept with the daily ones, for good since they are tiny and name nobody; only what happened is stored, so an absent count, hour or day means none.
- The folder has no dependencies and deploys alone, so lint rule 9 keeps workspace and npm imports out of it, and its scripts use the root's TypeScript and Vitest.

## 2026-12-30 · The shell for the second design

- Quitting while something is collected asks in the main window (`main/shell/quit-guard.ts`). It only ever stops one try: a second quit, a system shutdown and an update install go through, as does a quit when the page is gone. With the mini player open, closing the main window hides it rather than destroying it, so it can still ask.
- Desktop notifications are decided in `main/shell/notifications.ts`; what was said about links is kept in `notifications.json`. The notification about a Twitch API change was removed: the design lists none, and the bell has it.
- Kick checks watch the Kick client’s HTTP requests and compare answers with the client’s own schemas (`KICK_SHAPES`), so the client didn’t need a monitor of its own.
- Games are looked up with Steam’s public store search and app details, one request at a time, kept in `steam-lookup.json` for 30 days. **Alternative:** the games-list service; a lookup needs no key or sign-in.
- Test connection sends one `HEAD` to each site through a session of its own (`network-test`), so the settings in use don’t change.

## 2026-12-30 · The engine for the second design

- A move is forgotten when its campaign ends, is fully claimed or is skipped, not when it starts being collected; dropping it then would send the miner straight back. A move whose target has gone is pointed at what followed it.
- Collect now keeps the campaign it stopped in `queue.interrupted`, so it comes next, also after canceling. Arranging the queue by hand clears it.
- A campaign that can't give any more drops is left out of the miner's ranking. Watch time counts for another campaign of the same game only when the channel is known to count for both.
- After Link account, Twitch is asked with one campaign-list request every 30 seconds for 3 minutes and when the window gets the focus. Kick runs its normal check.
- With nothing live, Kick channels are looked for every 5 minutes and progress isn't asked for, to keep requests few; Check now looks at once. The design says every minute, so Kick's text says "Checking every 5 minutes". Twitch is still checked every minute. Kick has no loading counts: its campaigns come in one request.
- Each account's name and picture address are kept in the renderer's own storage (`app/faces.ts`), so the top bar shows them before a session has been checked. Signing out removes them. Nothing secret is stored there.
- Signing out clears the saved session first. If that fails, the account stays signed in and the message bar says so.
- Steam's Select all skips games already in a group or in Excluded: importing doesn't move them unless they're ticked one by one.
- The Steam service sends `error=failed` when Steam didn't confirm the sign-in, and `error=unreachable` when it couldn't ask Steam.
- The hours timeline on Drops leaves off drops that would finish after their campaign ends (`timelineOf`), as the engine moves on after the last one it can finish. An upcoming campaign that can finish none has no block; Up next still lists it. The current campaign says how many next to its end time.
- "Collect campaigns that can’t finish" (`enableUnfinishable`, on by default) covers both platforms. On, a campaign no drop of which can finish is watched only when nothing else is left. Off, it's left out of the queue with its reason. It judges by watching from now, so a campaign that is only late in line isn't left out.
- A drop that needs 10 hours or more shows its progress in whole hours everywhere, not only in the lane (`progressText`), so the same drop never reads two ways.

## 2026-12-31 · License

- The project is under the [MIT license](../LICENSE), Kyle's choice. The site already called it open source, but it had no license.
