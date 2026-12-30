const ROOM_ID_PATTERN = /^[A-Za-z0-9]{6}~[A-Za-z0-9]{22}$/

export function extractRoomId(input: string): string | null {
  const value = input.trim()
  if (!value) return null

  let roomId = value
  try {
    const url = new URL(value, 'https://siplash.invalid')
    roomId = url.searchParams.get('room') ?? value
  } catch {
    // A raw room ID is not a URL; validate it below.
  }

  return ROOM_ID_PATTERN.test(roomId) ? roomId : null
}
