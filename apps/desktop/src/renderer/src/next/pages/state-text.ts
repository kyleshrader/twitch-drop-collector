// A game's state in words, for the Library's tiles and the Priority list.
import { relativeStart } from '../format'
import { strings } from '../strings'
import type { TileState } from './library'

const t = strings.library.tile

export function stateText(state: TileState, now: number): string {
  switch (state.kind) {
    case 'active':
    case 'unclaimed':
      return t[state.kind](state.count)
    case 'starts':
      return t.starts(relativeStart(state.at, now))
    default:
      return t[state.kind]
  }
}
