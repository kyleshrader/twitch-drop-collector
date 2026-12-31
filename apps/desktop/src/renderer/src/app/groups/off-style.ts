/** A mark drawn as an outline: the platform is off. */
const OFF = {
  background: 'none',
  boxShadow: 'inset 0 0 0 1.5px var(--text-muted)',
  opacity: 0.65
} as const

export const offStyle = (on: boolean): { style?: typeof OFF } => (on ? {} : { style: OFF })
