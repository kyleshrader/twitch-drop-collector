import { describe, expect, it } from 'vitest'
import { parseRoute, routeHref, type Route } from './router'

describe('Library addresses', () => {
  it.each<[string, Route]>([
    ['#/library', { page: 'library' }],
    ['#/library/drops', { page: 'library', view: 'drops' }],
    ['#/library/263490', { page: 'library', gameId: '263490' }],
    ['#/library/263490/drops', { page: 'library', gameId: '263490', view: 'drops' }],
    ['#/library/name%3Adrops', { page: 'library', gameId: 'name:drops' }],
    ['#/library/group/notSet', { page: 'library', group: 'notSet' }],
    ['#/library/group/g1/drops', { page: 'library', group: 'g1', view: 'drops' }],
    ['#/priority', { page: 'priority' }],
    ['#/update-notes', { page: 'updateNotes' }],
    ['#/library/new', { page: 'newGames' }],
    ['#/twitch-api', { page: 'twitchApi' }],
    ['#/kick-api/a%20b', { page: 'kickApi', issueId: 'a b' }]
  ])('%s', (hash, route) => {
    expect(parseRoute(hash)).toEqual(route)
    expect(routeHref(route)).toBe(hash)
  })

  it('still opens the Drops page', () => {
    expect(parseRoute('#/drops')).toEqual({ page: 'drops' })
    expect(parseRoute('#/drops/abc')).toEqual({ page: 'drops', target: 'abc' })
  })

  it('opens What’s new for the address App updates had', () => {
    expect(parseRoute('#/updates')).toEqual({ page: 'updateNotes' })
  })

  it('opens the same page for an address Kick’s pages had', () => {
    expect(parseRoute('#/kick/history')).toEqual({ page: 'history' })
    expect(parseRoute('#/kick')).toEqual({ page: 'drops' })
  })
})
