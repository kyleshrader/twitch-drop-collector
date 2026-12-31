import { EXCLUDED, NOT_SET, type Lists } from '../lists'
import { strings } from '../strings'

/** Every group a game can be in, in order. */
export const groupOptions = (lists: Lists): { id: string; name: string }[] => [
  ...lists.groups,
  { id: NOT_SET, name: strings.groups.notSet },
  { id: EXCLUDED, name: strings.groups.excluded }
]
