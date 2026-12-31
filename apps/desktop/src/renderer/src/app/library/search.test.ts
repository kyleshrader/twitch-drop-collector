import { describe, expect, it } from 'vitest'
import { besideTwitch } from '../data'
import { mergeResults } from './search'

const game = (name: string) => ({ id: name, name, boxArtUrl: `https://art/${name}` })

describe('searching both platforms', () => {
  it('shows a game on both once, in Twitch’s spelling, then Kick’s own', () => {
    const found = mergeResults({
      twitch: [game('Guild Wars'), game('Guild Wars Reforged')],
      kick: [game('Guild Wars: Reforged'), game('Guild Quest')]
    })
    expect(found.map((f) => [f.name, f.platforms])).toEqual([
      ['Guild Wars', ['twitch']],
      ['Guild Wars Reforged', ['twitch', 'kick']],
      ['Guild Quest', ['kick']]
    ])
  })

  it('keeps the best of Kick’s many, and every one Twitch has too', () => {
    const many = Array.from({ length: 50 }, (_, i) => game(`War ${i}`))
    const kept = besideTwitch([game('WAR 40')], many).map((g) => g.name)
    expect(kept).toHaveLength(13)
    expect(kept.slice(-2)).toEqual(['War 11', 'War 40'])
  })
})
