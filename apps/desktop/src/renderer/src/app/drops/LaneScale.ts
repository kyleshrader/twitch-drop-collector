// The scale of a lane's axis, and how a drop on it is named.
import { clockTime, hoursMinutes, progressText } from '../format'
import { strings } from '../strings'
import { laneText } from './lane-text'
import { isOwed } from './LaneModel'
import type { PicDrop } from './LanePic'
import type { Lane, LaneDrop } from './model'

const t = strings.drops

export interface Scale {
  /** Pixels from the time now to the right edge, and the minutes they stand for. */
  track: number
  span: number
  now: number
  compact: boolean
}

export const at = (scale: Scale, minutes: number): number => (minutes / scale.span) * scale.track
export const percent = (scale: Scale, minutes: number): string =>
  `${((minutes / scale.span) * 100).toFixed(3)}%`
export const clock = (scale: Scale, minutes: number): string =>
  clockTime(scale.now + minutes * 60_000, scale.now)

/** Under a picture only the time, with no weekday: the axis already says how far off it is. */
export const axisClock = (scale: Scale, minutes: number): string => {
  const when = scale.now + minutes * 60_000
  return clockTime(when, when)
}

/** A drop as its picture and popover name it. */
export function picOf(scale: Scale, lane: Lane, d: LaneDrop, halted: boolean): PicDrop {
  const current = d.drop.id === lane.current
  const status = d.drop.claimed
    ? t.claimed
    : isOwed(d)
      ? laneText.linkToClaim
      : current
        ? halted
          ? t.paused
          : t.left(hoursMinutes(d.needed - d.watched))
        : halted
          ? hoursMinutes(d.due)
          : t.due(clock(scale, d.due))
  return {
    id: d.drop.id,
    name: d.drop.name,
    imageUrl: d.drop.imageUrl,
    status,
    minutes: progressText(d.watched, d.needed)
  }
}
