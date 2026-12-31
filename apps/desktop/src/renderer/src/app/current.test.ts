import { describe, expect, it } from 'vitest'
import { dropMinutes } from './current'

const drop = (minutes: number, requiredMinutes: number) => ({ minutes, requiredMinutes })

describe('minutes of one drop', () => {
  const drops = [drop(98, 60), drop(98, 120), drop(98, 180)]
  const campaign = { drops: drops as never }

  it('counts from where the drop before it ends', () => {
    expect(dropMinutes(campaign, drops[1]!)).toEqual({ watched: 38, needed: 60, left: 22 })
  })

  it('stays between none and all of it', () => {
    expect(dropMinutes(campaign, drops[0]!)).toEqual({ watched: 60, needed: 60, left: 0 })
    expect(dropMinutes(campaign, drops[2]!)).toEqual({ watched: 0, needed: 60, left: 60 })
  })
})
