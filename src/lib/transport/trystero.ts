import { joinRoom, roles } from 'trystero'
import { MAX_PLAYERS } from '../engine/constants'

export const APP_ID =
  process.env.NEXT_PUBLIC_TRYSTERO_APP_ID ?? 'siplash.local'

const MAX_ROOM_USERS = MAX_PLAYERS + 1

export const ROOM_CODE_PATTERN = /^[A-Za-z0-9]{6}$/
export const USER_ID_PATTERN = /^[A-Za-z0-9]{22}$/

export function generateRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint32Array(6)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 4_294_967_296)
    }
  }
  let code = ''
  for (let i = 0; i < 6; i++) code += alphabet[bytes[i] % alphabet.length]
  return code
}

export function parseHostId(fullRoomId: string): string {
  if (typeof fullRoomId !== 'string') throw new Error('invalid room id')
  const separator = fullRoomId.lastIndexOf('~')
  if (separator <= 0 || separator === fullRoomId.length - 1) {
    throw new Error('invalid room id')
  }
  const base = fullRoomId.slice(0, separator)
  const hostId = fullRoomId.slice(separator + 1)
  if (!ROOM_CODE_PATTERN.test(base) || !USER_ID_PATTERN.test(hostId)) {
    throw new Error('invalid room id')
  }
  return hostId
}

export function joinHostRoom(baseCode: string) {
  return joinRoom(
    {
      appId: APP_ID,
      use: [roles({ selfAsAdmin: true })],
      maxUsers: MAX_ROOM_USERS,
    },
    baseCode,
  )
}

export function joinPlayerRoom(fullRoomId: string) {
  parseHostId(fullRoomId)
  return joinRoom(
    {
      appId: APP_ID,
      use: [roles()],
      maxUsers: MAX_ROOM_USERS,
    },
    fullRoomId,
  )
}
