import Image from 'next/image'
import { DRINK_AVATARS, type DrinkAvatarId } from '@/src/lib/avatars'

export function DrinkCharacter({
  avatarId,
  size = 96,
  className,
}: {
  avatarId: DrinkAvatarId
  size?: number
  className?: string
}) {
  const avatar = DRINK_AVATARS.find(item => item.id === avatarId) ?? DRINK_AVATARS[0]

  return (
    <Image
      className={className}
      src={avatar.image}
      width={size}
      height={size}
      alt={`${avatar.drink} character ${avatar.name}`}
      unoptimized
      style={{ objectFit: 'contain' }}
    />
  )
}
