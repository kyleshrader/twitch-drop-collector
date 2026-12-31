// Quitting while something is being collected asks first (SPEC "Quitting"). Only a question: it
// never stops the system shutting down, an update installing, or a second try at quitting.
import type { QuitQuestion } from '@tdc/ipc-contract'
import type { Logger } from '@tdc/kernel'

export interface QuitGuard {
  /** For before-quit: true when the quit should be stopped because the user is being asked. */
  holds(): boolean
  /** The user's answer from the window; true when the app is now quitting. */
  answer(answer: { quit: boolean; dontAskAgain: boolean }): boolean
  /** From here on nothing is asked: the system is shutting down, or an update is installing. */
  allow(): void
}

export function createQuitGuard(deps: {
  /** The games being collected right now. */
  collecting: () => string[]
  askBeforeQuit: () => boolean
  stopAsking: () => void
  /** Shows the main window and asks. False when there is no window that can. */
  ask: (question: QuitQuestion) => boolean
  quit: () => void
  logger: Logger
}): QuitGuard {
  let allowed = false
  let asked = false

  return {
    holds() {
      // Asked already: trying again means it, also when the window never showed the question.
      if (allowed || asked) return false
      try {
        if (!deps.askBeforeQuit()) return false
        const games = deps.collecting()
        if (games.length === 0) return false
        asked = deps.ask({ games })
      } catch (error) {
        deps.logger.error('Could not ask before quitting', { error })
        asked = false
      }
      return asked
    },
    answer({ quit, dontAskAgain }) {
      asked = false
      if (!quit) return false
      if (dontAskAgain) deps.stopAsking()
      allowed = true
      deps.quit()
      return true
    },
    allow() {
      allowed = true
    }
  }
}
