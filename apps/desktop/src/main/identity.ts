// The app's names, in one place. electron-builder.yml and package.json repeat them for the builds;
// identity.test.ts checks that they agree.

export const APP_NAME = 'Stream Drop Collector'
/** File and folder names: the program, the data folder, packages. */
export const APP_SLUG = 'stream-drop-collector'
/** Windows ties notifications, the taskbar and launch at login to it; on macOS it's the bundle. */
export const APP_ID = 'com.github.kyleshrader.streamdropcollector'
export const REPO_URL = 'https://github.com/kyleshrader/stream-drop-collector'

/** Its names before 1.0.0. Still needed to find old data and to clean up what the old app left. */
export const FORMER_NAME = 'Twitch Drop Collector'
export const FORMER_SLUG = 'twitch-drop-collector'
export const FORMER_ID = 'com.github.twitchdropcollector'
