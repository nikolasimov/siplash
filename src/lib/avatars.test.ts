import { describe, expect, it } from 'vitest'
import { DRINK_AVATARS, DRINK_AVATAR_IDS, isDrinkAvatarId } from './avatars'

describe('drink avatar roster', () => {
  it('includes the revised unbranded lineup and excludes the retired character', () => {
    expect(DRINK_AVATARS.map(avatar => avatar.name)).toEqual([
      'Beer Mug',
      'Wine Bottle',
      'Champagne',
      'Margarita',
      'Whiskey Flask',
      'Tequila / Mezcal',
      'Rum Pirate',
      'Sake / Jug',
      'Vodka Ice',
      'Herbal Liqueur',
    ])
    expect(DRINK_AVATARS.map(avatar => avatar.id)).toEqual(DRINK_AVATAR_IDS)
    expect(isDrinkAvatarId('absinthe-fairy')).toBe(false)
  })
})
