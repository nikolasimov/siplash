import { describe, expect, it } from 'vitest'
import {
  getRoomSnapshotForRoom,
  resolveInitialAvatarId,
  type PlayerRoomSnapshot,
} from './usePlayerRoom'
import { DEFAULT_DRINK_AVATAR } from '../avatars'

describe('player room snapshot reset', () => {
  it('hides a previous room rejection as soon as the room changes', () => {
    const previous: PlayerRoomSnapshot = {
      view: null,
      connectionStatus: 'rejected',
      rejection: { code: 'name_taken', message: 'That name is already taken.' },
      localError: null,
      clockOffset: 125,
    }

    expect(getRoomSnapshotForRoom('new-room', 'old-room', previous)).toEqual({
      view: null,
      connectionStatus: 'connecting',
      rejection: null,
      localError: null,
      clockOffset: 0,
    })
  })

  it('clears prior connection details when the player leaves the room', () => {
    const previous: PlayerRoomSnapshot = {
      view: null,
      connectionStatus: 'connection_error',
      rejection: { code: 'room_full', message: 'This room is full.' },
      localError: 'A prior connection failed.',
      clockOffset: 125,
    }

    expect(getRoomSnapshotForRoom(null, 'old-room', previous)).toEqual({
      view: null,
      connectionStatus: 'invalid_room',
      rejection: null,
      localError: null,
      clockOffset: 0,
    })
  })
})

describe('saved player avatar', () => {
  it('restores a valid saved avatar when no explicit avatar is supplied', () => {
    expect(resolveInitialAvatarId(undefined, 'wine')).toBe('wine')
  })

  it('prefers an explicit avatar and safely falls back for invalid stored values', () => {
    expect(resolveInitialAvatarId('beer', 'wine')).toBe('beer')
    expect(resolveInitialAvatarId(undefined, 'unknown')).toBe(DEFAULT_DRINK_AVATAR)
  })
})
