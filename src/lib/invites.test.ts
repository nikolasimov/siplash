import { describe, expect, it } from 'vitest'
import { extractRoomId } from './invites'

const ROOM_ID = 'ABC123~1234567890123456789012'

describe('invite parsing', () => {
  it('accepts a raw full room ID and a complete invite URL', () => {
    expect(extractRoomId(ROOM_ID)).toBe(ROOM_ID)
    expect(extractRoomId(`https://party.example/join?room=${encodeURIComponent(ROOM_ID)}`))
      .toBe(ROOM_ID)
  })

  it('rejects short room codes and unrelated URLs', () => {
    expect(extractRoomId('ABC123')).toBeNull()
    expect(extractRoomId('https://party.example/')).toBeNull()
    expect(extractRoomId('')).toBeNull()
  })
})
