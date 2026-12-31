// Asking the main window to show something, quitting, and trying the network settings.
import { z } from 'zod'

/** What the main window should show: from the mini player, the tray or a desktop notification. */
export const ShowInput = z.discriminatedUnion('page', [
  z.object({ page: z.literal('drops'), campaignId: z.string().max(100).optional() }),
  /** Drops, scrolled to Link to claim. */
  z.object({ page: z.literal('linkToClaim') }),
  z.object({ page: z.literal('game'), game: z.string().min(1).max(200) }),
  z.object({ page: z.literal('settings') }),
  z.object({ page: z.literal('updateNotes') })
])
export type ShowInput = z.infer<typeof ShowInput>

/** Quit was asked for while these games are being collected; the window asks the user. */
export const QuitQuestion = z.object({ games: z.array(z.string()) })
export type QuitQuestion = z.infer<typeof QuitQuestion>
export const QuitAnswerInput = z.strictObject({ quit: z.boolean(), dontAskAgain: z.boolean() })

export const NetworkTestInput = z.strictObject({
  proxy: z.string().max(500),
  connectionQuality: z.number().int().min(1).max(6)
})
const SiteAnswer = z.object({ ok: z.boolean(), ms: z.number().min(0).optional() })
export const NetworkTestResult = z.object({ twitch: SiteAnswer, kick: SiteAnswer })
export type NetworkTestResult = z.infer<typeof NetworkTestResult>
