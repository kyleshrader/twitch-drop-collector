// What the message bar says, kept outside React so anything can say it.
import { strings } from '../strings'

export interface Message {
  id: number
  kind: 'undo' | 'failed'
  text: string
  action?: { label: string; run: () => void } | undefined
}

/** How long an undo stays. */
export const UNDO_MS = 10_000

let current: Message | undefined
let lastId = 0
const listeners = new Set<() => void>()

function show(next: Message | undefined): void {
  current = next
  listeners.forEach((listener) => listener())
}

export const messages = {
  undo(text: string, undo: () => void): void {
    show({ id: ++lastId, kind: 'undo', text, action: { label: strings.message.undo, run: undo } })
  },
  failed(text: string, retry?: () => void): void {
    const action = retry && { label: strings.message.tryAgain, run: retry }
    show({ id: ++lastId, kind: 'failed', text, action })
  },
  close(): void {
    show(undefined)
  }
}

export const currentMessage = (): Message | undefined => current

/** `undo(text, run)` after an action; `failed(text, retry)` when one didn't work. */
export function useMessage(): typeof messages {
  return messages
}

export const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
