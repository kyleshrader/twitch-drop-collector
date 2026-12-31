// The signed-out page's text.
export const text = {
  brand: 'Stream Drop Collector',
  heading: 'Sign in',
  lead: 'Twitch, Kick or both',
  signInWith: (platform: string): string => `Sign in with ${platform}`,
  signingIn: 'Finish in the sign-in window',
  cancel: 'Cancel',
  signOut: 'Sign out',
  signOutOf: (platform: string): string => `Sign out of ${platform}`,
  cancelSignIn: (platform: string): string => `Cancel signing in to ${platform}`,
  start: 'Start'
}
