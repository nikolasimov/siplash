import { describe, expect, it } from 'vitest'
import { HelloSchema } from './protocol'

describe('hello avatar validation', () => {
  it('accepts a known drink character and legacy hello messages', () => {
    expect(HelloSchema.safeParse({
      type: 'hello',
      protocol: 1,
      name: 'Pint',
      avatarId: 'beer',
    }).success).toBe(true)
    expect(HelloSchema.safeParse({
      type: 'hello',
      protocol: 1,
      name: 'Player',
    }).success).toBe(true)
  })

  it('rejects unknown character ids', () => {
    expect(HelloSchema.safeParse({
      type: 'hello',
      protocol: 1,
      name: 'Player',
      avatarId: 'unknown',
    }).success).toBe(false)
  })

  it('parses unsupported protocol versions so the host can reject them explicitly', () => {
    expect(HelloSchema.safeParse({
      type: 'hello',
      protocol: 2,
      name: 'Player',
    }).success).toBe(true)
    expect(HelloSchema.safeParse({
      type: 'hello',
      protocol: '2',
      name: 'Player',
    }).success).toBe(false)
  })
})
