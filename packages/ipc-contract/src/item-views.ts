// Turning 3D items: which clip goes with a drop's picture, and the sprite sheets the renderer
// makes from it once (main keeps them beside the clip).
import { z } from 'zod'

/** A sheet's frame size and grid, read row by row: one full turn of the clip. */
export const ITEM_SHEETS = {
  tile: { size: 96, cols: 10, rows: 9 },
  card: { size: 160, cols: 10, rows: 6 }
} as const
export type ItemSheetKind = keyof typeof ITEM_SHEETS

export const MAX_SHEET_BYTES = 4 * 1024 * 1024
export const MAX_CLIP_SECONDS = 60

export const ItemView = z.object({
  /** The drop picture this goes with, as drops give it. */
  imageUrl: z.string(),
  /** Absent while the clip is still downloading. */
  videoUrl: z.string().optional(),
  /** The clip is on its way: the still picture says so until it's here. */
  downloading: z.boolean().optional(),
  /** Absent until the sheets are made. */
  tileUrl: z.string().optional(),
  cardUrl: z.string().optional(),
  /** The clip's length, known once a sheet is made. */
  seconds: z.number().optional()
})
export type ItemView = z.infer<typeof ItemView>

export const ItemViewList = z.array(ItemView)

export const SaveItemSheetInput = z.strictObject({
  /** The clip's file name, the end of its address. */
  file: z.string().regex(/^[0-9a-f]{64}\.mp4$/),
  kind: z.enum(['tile', 'card']),
  seconds: z.number().positive().max(MAX_CLIP_SECONDS),
  data: z.instanceof(Uint8Array).refine((data) => data.byteLength <= MAX_SHEET_BYTES, 'Too large')
})
export type SaveItemSheetInput = z.infer<typeof SaveItemSheetInput>
