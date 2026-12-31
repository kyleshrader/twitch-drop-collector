import { EXCLUDED, NOT_SET, type Lists } from '../lists'
import { strings as app } from '../strings'
import type { SectionKey } from './model'
import { strings } from './strings'

export function headingOf(by: SectionKey, lists: Lists): string {
  switch (by.kind) {
    case 'group':
      if (by.place === NOT_SET) return app.groups.notSet
      if (by.place === EXCLUDED) return app.groups.excluded
      return lists.groups.find((g) => g.id === by.place)?.name ?? app.groups.notSet
    case 'recent':
      return strings.recent[by.bucket]
    case 'unseen':
      return strings.unseen
    case 'never':
      return strings.never
    case 'next24':
      return strings.next24
    case 'thisWeek':
      return strings.thisWeek
    case 'later':
      return strings.later
    case 'nothing':
      return strings.nothingRunningHeading
    case 'notLinked':
      return strings.notLinked
    case 'linked':
      return strings.linked
    case 'all':
      return strings.allGames
  }
}
