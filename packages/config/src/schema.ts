// User settings: one zod schema per section, the defaults, and the patch shape for updates.
import { z } from 'zod'

export const SETTINGS_VERSION = 3

export const PRIORITY_MODES = ['priorityOnly', 'endingSoonest', 'lowAvailabilityFirst'] as const
export const THEMES = ['system', 'light', 'dark'] as const
export const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const

const GameName = z.string().trim().min(1).max(200)
const GameNames = z.array(GameName).max(5000)
/** The most entries in `lists.skipOn`. */
const MAX_SKIPS = 2000
/** The most games a platform leaves out: the excluded ones and the ones skipped there. */
export const MAX_LEFT_OUT = 5000 + MAX_SKIPS

export const GeneralSettings = z.object({
  launchAtLogin: z.boolean(),
  /** When launched at login, start in the tray instead of showing the window. */
  startMinimized: z.boolean(),
  /** Closing the window hides it to the tray and keeps mining; Quit is in the tray menu. */
  closeToTray: z.boolean(),
  trayNotifications: z.boolean(),
  theme: z.enum(THEMES),
  /** Consent to keep crash dumps (on this computer only). Off until the user turns it on. */
  crashReports: z.boolean(),
  /** Quitting while something is being collected asks first. */
  askBeforeQuit: z.boolean()
})

export const PLATFORMS = ['twitch', 'kick'] as const

/**
 * The user's game lists, shared by Twitch and Kick: groups in order, and the games in each in
 * order. What each platform mines (`priority` and `exclude` below) follows from these.
 */
export const ListSettings = z.object({
  groups: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().trim().min(1).max(60),
        games: GameNames
      })
    )
    .max(100),
  /** Games never mined. */
  exclude: GameNames,
  /** Games put in the library without a group: they show under Not set. */
  added: GameNames,
  /**
   * Games not collected on a platform. A game can be here for both, which isn't the same as
   * excluded: it keeps its group and its place.
   */
  skipOn: z.array(z.object({ game: GameName, platform: z.enum(PLATFORMS) })).max(MAX_SKIPS),
  /** "Never link this game": its campaigns there aren't collected, and it isn't asked about. */
  neverLink: z.array(z.object({ game: GameName, platform: z.enum(PLATFORMS) })).max(MAX_SKIPS),
  /** New games the user chose a place for (a group, Not set or Excluded), and when (ISO). */
  sorted: z.array(z.object({ game: GameName, at: z.string().max(40) })).max(5000)
})
export type ListSettings = z.infer<typeof ListSettings>

export const MiningSettings = z.object({
  /** Game names in priority order. Worked out from `lists`; not set directly. */
  priority: GameNames,
  /** Game names never mined. Worked out from `lists` too. */
  exclude: z.array(GameName).max(MAX_LEFT_OUT),
  priorityMode: z.enum(PRIORITY_MODES),
  /** Mine campaigns whose rewards are badges or emotes (they need no account link). */
  enableBadgesEmotes: z.boolean(),
  /** Collect campaigns whose game account isn't linked. Claiming them still needs the link. */
  enableUnlinked: z.boolean(),
  /** Collect campaigns no drop of which can finish before they end, when nothing else is left. */
  enableUnfinishable: z.boolean()
})

export const NetworkSettings = z.object({
  /** Empty string for no proxy. */
  proxy: z.union([z.literal(''), z.url({ protocol: /^(https?|socks5?)$/ })]),
  /** 1 (fast) to 6 (slow); scales request timeouts. */
  connectionQuality: z.number().int().min(1).max(6)
})

export const LoggingSettings = z.object({
  level: z.enum(LOG_LEVELS)
})

/**
 * auto: download updates in the background and install them on quit (or on Restart now).
 * notify: say an update is out, and download it only when asked.
 * off: never check by itself; Check for updates still works.
 */
export const UPDATE_MODES = ['auto', 'notify', 'off'] as const
/** A release version, as the update feed names it. */
const Version = z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/)

export const UpdateSettings = z.object({
  mode: z.enum(UPDATE_MODES),
  /** Offer pre-release versions too. */
  prereleases: z.boolean(),
  /** A version the user chose to skip; automatic checks don't offer it. Empty for none. */
  skippedVersion: z.union([z.literal(''), Version])
})

/** How the new UI's Drops page groups Up next into cards (docs/new-ui/queue-rules.md). */
export const QUEUE_LAYOUTS = ['games', 'campaigns'] as const
export const QUEUE_SORTS = ['priority', 'ending', 'spare', 'custom'] as const
export const QUEUE_AUTO_SORTS = ['priority', 'ending', 'spare'] as const
export const NEW_IN_CUSTOM_RULES = ['byTimeRemaining', 'end'] as const

const CampaignId = z.string().min(1).max(100)

/** One-off move in an automatic sort: `id` goes directly before `above`, or after it with `after`. */
export const QueueMove = z.object({
  id: CampaignId,
  above: CampaignId,
  after: z.boolean().optional()
})
export type QueueMove = z.infer<typeof QueueMove>
/** The most moves a queue keeps. */
export const MAX_QUEUE_MOVES = 200

/**
 * The Up next queue: how it's shown and sorted, and the user's own order. What Twitch does with
 * watch time is settled (Twitch's Drops campaign guide), so it's fixed in @tdc/core, not a setting.
 */
export const QueueSettings = z.object({
  layout: z.enum(QUEUE_LAYOUTS),
  sort: z.enum(QUEUE_SORTS),
  /** The automatic sort a custom order started from ("Reset to …"). */
  baseSort: z.enum(QUEUE_AUTO_SORTS),
  /** Campaign IDs in the user's order; used when sort is custom. */
  order: z.array(CampaignId).max(2000),
  /** Collect now in an automatic sort: this campaign goes first until it's done. Empty: none. */
  focus: z.union([z.literal(''), CampaignId]),
  /** "Move above …" in an automatic sort, applied in order on top of it; ignored when custom. */
  moves: z.array(QueueMove).max(MAX_QUEUE_MOVES),
  /** "Skip this campaign": left out until the user includes it again. */
  skipped: z.array(CampaignId).max(2000),
  /** The campaign Collect now stopped: next in line after `focus`. Kept by main. Empty: none. */
  interrupted: z.union([z.literal(''), CampaignId]),
  /** Mining paused by the user (survives restarts). */
  paused: z.boolean(),
  newInCustom: z.enum(NEW_IN_CUSTOM_RULES)
})
export type QueueSettings = z.infer<typeof QueueSettings>

/** What the app remembers about itself. Kept with the settings, but not shown and not patchable. */
export const InternalSettings = z.object({
  /** The last one-time data move this folder has been through (0: none yet). */
  dataMigration: z.number().int().min(0),
  /** The last version whose update notes were shown. Empty: not known. */
  notesSeen: z.string().max(100)
})

export type InternalSettings = z.infer<typeof InternalSettings>

export const Settings = z.object({
  general: GeneralSettings,
  lists: ListSettings,
  mining: MiningSettings,
  network: NetworkSettings,
  logging: LoggingSettings,
  updates: UpdateSettings,
  queue: QueueSettings,
  /** Kick's own mining options and queue; the sections above are Twitch's. */
  kickMining: MiningSettings,
  kickQueue: QueueSettings,
  internal: InternalSettings
})
export type Settings = z.infer<typeof Settings>
export type SettingsSection = keyof Settings

const DEFAULT_MINING: z.infer<typeof MiningSettings> = {
  priority: [],
  exclude: [],
  // Not set games are collected too, after the priority groups, so a new user has nothing to set up.
  priorityMode: 'endingSoonest',
  enableBadgesEmotes: false,
  enableUnlinked: true,
  enableUnfinishable: true
}
const DEFAULT_QUEUE: QueueSettings = {
  layout: 'campaigns',
  sort: 'priority',
  baseSort: 'priority',
  order: [],
  focus: '',
  moves: [],
  skipped: [],
  interrupted: '',
  paused: false,
  newInCustom: 'byTimeRemaining'
}

export const DEFAULT_SETTINGS: Settings = {
  general: {
    launchAtLogin: false,
    startMinimized: false,
    closeToTray: true,
    trayNotifications: true,
    theme: 'system',
    crashReports: false,
    askBeforeQuit: true
  },
  lists: {
    groups: [{ id: 'priority', name: 'Priority', games: [] }],
    exclude: [],
    added: [],
    skipOn: [],
    neverLink: [],
    sorted: []
  },
  mining: DEFAULT_MINING,
  network: {
    proxy: '',
    connectionQuality: 1
  },
  logging: {
    level: 'info'
  },
  updates: {
    mode: 'auto',
    prereleases: false,
    skippedVersion: ''
  },
  queue: DEFAULT_QUEUE,
  kickMining: DEFAULT_MINING,
  kickQueue: DEFAULT_QUEUE,
  internal: { dataMigration: 0, notesSeen: '' }
}

/** Which games are mined comes from `lists`, so a patch can't set it here. */
const MiningPatch = z.strictObject(
  MiningSettings.omit({ priority: true, exclude: true }).partial().shape
)

/** A partial update: any subset of fields in any subset of sections. Unknown keys are rejected. */
export const SettingsPatch = z.strictObject({
  general: z.strictObject(GeneralSettings.partial().shape).optional(),
  lists: z.strictObject(ListSettings.partial().shape).optional(),
  mining: MiningPatch.optional(),
  network: z.strictObject(NetworkSettings.partial().shape).optional(),
  logging: z.strictObject(LoggingSettings.partial().shape).optional(),
  updates: z.strictObject(UpdateSettings.partial().shape).optional(),
  queue: z.strictObject(QueueSettings.partial().shape).optional(),
  kickMining: MiningPatch.optional(),
  kickQueue: z.strictObject(QueueSettings.partial().shape).optional()
})
export type SettingsPatch = z.infer<typeof SettingsPatch>
