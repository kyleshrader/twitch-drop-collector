// The app update as the design words it: which state, and what its button does. Shared by the card
// in What's new and the App updates row in Settings, so both say the same.
import type { UpdateView } from '@tdc/ipc-contract'
import { whenLabel } from '../format'
import type { IconName } from '../ui/Icon'
import type { ButtonVariant } from '../ui/button-class'
import { text } from './text'
import type { VersionNotes } from './versions'

const t = text.update

export type UpdateState =
  | 'upToDate'
  | 'notChecked'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'failed'
  | 'checkFailed'
  | 'skipped'
  | 'off'

export type UpdateChannel =
  | 'updates:check'
  | 'updates:download'
  | 'updates:cancelDownload'
  | 'updates:skip'
  | 'updates:install'

export interface UpdateButton {
  label: string
  channel: UpdateChannel
  variant: ButtonVariant
}

export function updateState(u: UpdateView): UpdateState {
  switch (u.status) {
    case 'unsupported':
      return 'off'
    case 'idle':
      return 'notChecked'
    case 'available':
      return u.skipped ? 'skipped' : 'available'
    case 'error':
      return u.failedAt === 'download' ? 'failed' : 'checkFailed'
    default:
      return u.status
  }
}

/** The newer version there is, for the list of versions. */
export function offeredVersion(u: UpdateView): string | undefined {
  const state = updateState(u)
  const offered = ['available', 'downloading', 'ready', 'failed', 'skipped'].includes(state)
  return offered ? u.version : undefined
}

/** The notes its release came with, as this build writes its own. */
export const offeredNotes = (version: string, notes: UpdateView['notes']): VersionNotes => ({
  version,
  intro: '',
  ...(notes?.date ? { date: notes.date } : {}),
  highlights: (notes?.highlights ?? []).map((h) => ({ ...h, art: 'gift' })),
  changes: notes?.changes ?? [],
  fixed: notes?.fixed ?? []
})

const button = (
  label: string,
  channel: UpdateChannel,
  variant: ButtonVariant = 'plain'
): UpdateButton => ({ label, channel, variant })

export function updateButtons(state: UpdateState): UpdateButton[] {
  switch (state) {
    case 'upToDate':
    case 'notChecked':
      return [button(t.check, 'updates:check')]
    case 'available':
      return [button(t.skip, 'updates:skip', 'ghost'), button(t.download, 'updates:download')]
    case 'downloading':
      return [button(t.cancel, 'updates:cancelDownload', 'ghost')]
    case 'ready':
      return [button(t.restart, 'updates:install', 'go')]
    case 'failed':
      return [button(t.retry, 'updates:download')]
    case 'checkFailed':
      return [button(t.retry, 'updates:check')]
    case 'skipped':
      return [button(t.anyway, 'updates:download')]
    default:
      return []
  }
}

/** "today, 9:12 AM", inside a sentence. */
export const checkedWhen = (at: number, now: number): string =>
  whenLabel(new Date(at).toISOString(), now).replace(/^(Today|Yesterday)/, (day) =>
    day.toLowerCase()
  )

export function updateCard(
  u: UpdateView,
  now: number
): { title: string; detail?: string; icon?: IconName; tone?: 'good' | 'accent' | 'error' } {
  const state = updateState(u)
  const v = u.version ?? ''
  const have = u.currentVersion
  const when = u.lastChecked === undefined ? undefined : checkedWhen(u.lastChecked, now)
  switch (state) {
    case 'upToDate':
      return {
        title: t.upToDate,
        detail: when ? t.versionChecked(have, when) : text.version(have),
        icon: 'check',
        tone: 'good'
      }
    case 'notChecked':
      return { title: t.notChecked, detail: text.version(have), icon: 'info' }
    case 'checking':
      return { title: t.checking, detail: text.version(have) }
    case 'available':
      return {
        title: t.available(v),
        detail: when ? t.have(have, when) : t.haveOnly(have),
        icon: 'download',
        tone: 'accent'
      }
    case 'downloading':
      return { title: t.downloading(v), icon: 'download', tone: 'accent' }
    case 'ready':
      return { title: t.ready(v), detail: t.installs, icon: 'download', tone: 'good' }
    case 'failed':
      return {
        title: t.failed(v),
        ...(u.error ? { detail: u.error } : {}),
        icon: 'circleX',
        tone: 'error'
      }
    case 'checkFailed':
      return {
        title: t.checkFailed,
        ...(when ? { detail: t.lastChecked(when) } : {}),
        icon: 'circleX',
        tone: 'error'
      }
    case 'skipped':
      return { title: t.skipped(v), detail: t.skippedNote(have), icon: 'ban' }
    case 'off':
      return { title: t.off, detail: text.version(have), icon: 'info' }
  }
}

/** The one line under App updates in Settings. */
export function updateLine(u: UpdateView, now: number): string {
  const state = updateState(u)
  const v = u.version ?? ''
  switch (state) {
    case 'upToDate':
      return u.lastChecked === undefined ? t.upToDate : t.checked(checkedWhen(u.lastChecked, now))
    case 'notChecked':
      return t.notChecked
    case 'checking':
      return t.checking
    case 'available':
      return t.available(v)
    case 'downloading':
      return t.downloadingAt(v, Math.round(u.percent ?? 0))
    case 'ready':
      return t.readyRow(v)
    case 'failed':
      return t.failed(v)
    case 'checkFailed':
      return t.checkFailed
    case 'skipped':
      return t.skipped(v)
    case 'off':
      return t.off
  }
}
