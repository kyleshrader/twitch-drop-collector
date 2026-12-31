// Signing out, from wherever it was asked. One that fails is said in the message bar.
import { CALLS, PLATFORM_INFO, type Platform } from './platform'
import { strings } from './strings'
import { messages } from './ui/message-store'

export function signOutOf(platform: Platform): void {
  CALLS[platform].signOut().catch(() => {
    messages.failed(strings.message.couldntSignOut(PLATFORM_INFO[platform].name), () =>
      signOutOf(platform)
    )
  })
}
