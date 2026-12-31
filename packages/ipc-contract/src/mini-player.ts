// The mini player: a small window of its own. Main owns the window; the renderer only asks.
import { z } from 'zod'

export const MiniPlayerView = z.object({
  open: z.boolean(),
  /** The smallest size: a row per platform. */
  compact: z.boolean(),
  onTop: z.boolean(),
  /** Remembered between starts. */
  upNextOpen: z.boolean().optional()
})
export type MiniPlayerView = z.infer<typeof MiniPlayerView>

export const MiniPlayerChangeInput = z.strictObject({
  compact: z.boolean().optional(),
  onTop: z.boolean().optional(),
  upNextOpen: z.boolean().optional()
})

/** The height the content wants; main keeps it on screen. */
export const MiniPlayerHeightInput = z.strictObject({ height: z.int().min(1).max(2000) })

/** Moving the smallest size by a row: main follows the pointer until told to stop. */
export const MiniPlayerDragInput = z.strictObject({ dragging: z.boolean() })
