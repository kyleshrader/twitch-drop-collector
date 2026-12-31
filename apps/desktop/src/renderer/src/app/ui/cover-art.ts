// The letter cover of a game without box art: its first letter on a gradient picked from the
// name, so it stays the same everywhere (the design's sample data).
const GRADIENTS = [
  '#3d5f9e,#20304f',
  '#7a4a9e,#33204f',
  '#2f7a6d,#163a38',
  '#a35a3a,#4a2418',
  '#8a7a2f,#3d3614',
  '#3f8a4a,#1c3f24',
  '#9e3d6a,#4a1c33',
  '#5a6a7d,#2a333e'
] as const

export function letterCover(name: string): { letter: string; background: string } {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 9973
  return {
    letter: name.replace(/^The /i, '').slice(0, 1),
    background: `linear-gradient(165deg,${GRADIENTS[hash % GRADIENTS.length]})`
  }
}
