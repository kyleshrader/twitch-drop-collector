// Transport copy of @tdc/config's settings schema. ipc-contract may depend only on zod (rule 7),
// so it can't import config. apps/desktop/src/main/ipc/settings-contract.test.ts fails the
// typecheck if the two ever drift apart.
import { z } from 'zod'

const GameName = z.string().trim().min(1).max(200)
const GameNames = z.array(GameName).max(5000)

const General = z.object({
  launchAtLogin: z.boolean(),
  startMinimized: z.boolean(),
  closeToTray: z.boolean(),
  trayNotifications: z.boolean(),
  theme: z.enum(['system', 'light', 'dark']),
  crashReports: z.boolean(),
  askBeforeQuit: z.boolean()
})

const Lists = z.object({
  groups: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().trim().min(1).max(60),
        games: GameNames
      })
    )
    .max(100),
  exclude: GameNames,
  /** Games put in the library without a group: they show under Not set. */
  added: GameNames,
  /** Games not collected on a platform; one on neither still keeps its group. */
  skipOn: z.array(z.object({ game: GameName, platform: z.enum(['twitch', 'kick']) })).max(2000),
  /** "Never link this game": not collected there, and not asked about. */
  neverLink: z.array(z.object({ game: GameName, platform: z.enum(['twitch', 'kick']) })).max(2000),
  /** New games the user chose a place for, and when (ISO). */
  sorted: z.array(z.object({ game: GameName, at: z.string().max(40) })).max(5000)
})

const Mining = z.object({
  priority: GameNames,
  exclude: z.array(GameName).max(7000),
  priorityMode: z.enum(['priorityOnly', 'endingSoonest', 'lowAvailabilityFirst']),
  enableBadgesEmotes: z.boolean(),
  enableUnlinked: z.boolean(),
  enableUnfinishable: z.boolean()
})

const Network = z.object({
  proxy: z.union([z.literal(''), z.url({ protocol: /^(https?|socks5?)$/ })]),
  connectionQuality: z.number().int().min(1).max(6)
})

const Logging = z.object({
  level: z.enum(['error', 'warn', 'info', 'debug'])
})

const Updates = z.object({
  mode: z.enum(['auto', 'notify', 'off']),
  prereleases: z.boolean(),
  skippedVersion: z.union([z.literal(''), z.string().regex(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/)])
})

const CampaignId = z.string().min(1).max(100)

const Queue = z.object({
  layout: z.enum(['games', 'campaigns']),
  sort: z.enum(['priority', 'ending', 'spare', 'custom']),
  baseSort: z.enum(['priority', 'ending', 'spare']),
  order: z.array(CampaignId).max(2000),
  focus: z.union([z.literal(''), CampaignId]),
  /** `id` goes directly before `above`, or directly after it with `after`. */
  moves: z
    .array(z.object({ id: CampaignId, above: CampaignId, after: z.boolean().optional() }))
    .max(200),
  /** Campaigns left out with "Skip this campaign". */
  skipped: z.array(CampaignId).max(2000),
  /** The campaign Collect now stopped: next after `focus`. Set by main. */
  interrupted: z.union([z.literal(''), CampaignId]),
  paused: z.boolean(),
  newInCustom: z.enum(['byTimeRemaining', 'end'])
})

export const SettingsView = z.object({
  general: General,
  /** The user's groups of games, shared by both platforms. */
  lists: Lists,
  mining: Mining,
  network: Network,
  logging: Logging,
  updates: Updates,
  queue: Queue,
  /** Kick's own mining options and queue. */
  kickMining: Mining,
  kickQueue: Queue,
  /** The app's own notes, such as which one-time steps are done. Not for display. */
  internal: z.object({
    dataMigration: z.number().int().min(0),
    notesSeen: z.string().max(100)
  })
})
export type SettingsView = z.infer<typeof SettingsView>

const MiningPatch = z.strictObject(Mining.omit({ priority: true, exclude: true }).partial().shape)

export const SettingsPatchInput = z.strictObject({
  general: z.strictObject(General.partial().shape).optional(),
  lists: z.strictObject(Lists.partial().shape).optional(),
  mining: MiningPatch.optional(),
  network: z.strictObject(Network.partial().shape).optional(),
  logging: z.strictObject(Logging.partial().shape).optional(),
  updates: z.strictObject(Updates.partial().shape).optional(),
  queue: z.strictObject(Queue.partial().shape).optional(),
  kickMining: MiningPatch.optional(),
  kickQueue: z.strictObject(Queue.partial().shape).optional()
})
export type SettingsPatchInput = z.infer<typeof SettingsPatchInput>
