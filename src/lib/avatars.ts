export const DRINK_AVATAR_IDS = [
  'beer', 'wine', 'champagne', 'margarita', 'whiskey',
  'tequila', 'rum-pirate', 'sake', 'vodka', 'herbal-liqueur',
] as const

export const DRINK_AVATARS = [
  { id: 'beer', name: 'Beer Mug', drink: 'Beer', image: '/characters/beer-mug.png' },
  { id: 'wine', name: 'Wine Bottle', drink: 'Wine', image: '/characters/wine-bottle.png' },
  { id: 'champagne', name: 'Champagne', drink: 'Champagne', image: '/characters/champagne-pop.png' },
  { id: 'margarita', name: 'Margarita', drink: 'Margarita', image: '/characters/margarita.png' },
  { id: 'whiskey', name: 'Whiskey Flask', drink: 'Whiskey', image: '/characters/whiskey-flask.png' },
  { id: 'tequila', name: 'Tequila / Mezcal', drink: 'Agave spirit', image: '/characters/tequila-mezcal.png' },
  { id: 'rum-pirate', name: 'Rum Pirate', drink: 'Rum', image: '/characters/rum-pirate.png' },
  { id: 'sake', name: 'Sake / Jug', drink: 'Sake', image: '/characters/sake-jug.png' },
  { id: 'vodka', name: 'Vodka Ice', drink: 'Vodka', image: '/characters/vodka.png' },
  { id: 'herbal-liqueur', name: 'Herbal Liqueur', drink: 'Herbal spirit', image: '/characters/herbal-liqueur.png' },
] as const

export type DrinkAvatarId = typeof DRINK_AVATAR_IDS[number]
export const DEFAULT_DRINK_AVATAR: DrinkAvatarId = 'beer'

export function isDrinkAvatarId(value: unknown): value is DrinkAvatarId {
  return DRINK_AVATARS.some(avatar => avatar.id === value)
}
