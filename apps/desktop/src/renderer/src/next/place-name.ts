import { EXCLUDED, NOT_SET, type Lists, type Place } from './lists'
import { strings } from './strings'

/** What a place on the lists is called: the group's own name, Not set or Excluded. */
export function placeName(lists: Lists, place: Place): string {
  if (place === NOT_SET) return strings.list.notSet
  if (place === EXCLUDED) return strings.list.excluded
  return lists.groups.find((g) => g.id === place)?.name ?? strings.list.notSet
}
