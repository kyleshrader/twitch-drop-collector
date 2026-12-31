// The signed-out page's text.
export const text = {
  brand: 'Stream Drop Collector',
  heading: 'Sign in',
  lead: 'Twitch, Kick or both',
  signInWith: (platform: string): string => `Sign in with ${platform}`,
  waiting: (platform: string): string => `Waiting for ${platform}…`,
  showWindow: (platform: string): string => `Show the ${platform} window`,
  cancel: 'Cancel',
  closed: (platform: string): string => `The ${platform} window was closed.`,
  failed: (platform: string): string => `${platform} didn’t sign you in. Try again.`,
  unreachable: (platform: string): string => `Can’t reach ${platform}.`,
  checkNetwork: 'Check the network settings',
  signOut: 'Sign out',
  signOutOf: (platform: string): string => `Sign out of ${platform}`,
  cancelSignIn: (platform: string): string => `Cancel signing in to ${platform}`,
  start: 'Start',
  network: {
    title: 'Network settings',
    close: 'Close',
    proxy: 'Proxy',
    proxyNote: 'HTTP or SOCKS. Leave empty to connect directly.',
    proxyPlaceholder: 'socks5://127.0.0.1:1080',
    proxyInvalid: 'That isn’t a proxy address. Example: socks5://127.0.0.1:1080',
    quality: 'Connection quality',
    qualityNote: 'Choose a slower setting if requests time out.',
    level: (n: number): string => (n === 1 ? '1 (fast)' : n === 6 ? '6 (slow)' : String(n)),
    test: 'Test connection',
    trying: 'Trying…',
    ok: (ms: number | undefined): string => (ms === undefined ? 'OK' : `OK, ${Math.round(ms)} ms`),
    noAnswer: 'No answer',
    done: 'Done'
  }
}
