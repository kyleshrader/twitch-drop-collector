/**
 * One key per game, whatever the spelling: Twitch and Kick differ in case, accents and
 * punctuation. `@tdc/ipc-contract` has a copy for the renderer; settings-contract.test.ts
 * keeps the two in step.
 */
export function gameKey(name: string): string {
  const key = name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
  return key || name.trim().toLowerCase()
}
