/** "demo_viewer" → "DV"; one word gives its first two letters. */
export function initials(name: string): string {
  const parts = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const letters = parts.length > 1 ? parts[0]!.slice(0, 1) + parts[1]!.slice(0, 1) : name
  return letters.slice(0, 2).toUpperCase()
}
