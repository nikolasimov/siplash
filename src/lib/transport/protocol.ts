import { z } from 'zod'
import type { PlayerView } from '../engine/types'
import { DRINK_AVATAR_IDS } from '../avatars'

export const PROTOCOL_VERSION = 1

export function normalizeName(input: string): string {
  return input.trim().replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
}

export function codePointLength(input: string): number {
  return [...input].length
}

const printableId = z.string().min(1).max(80).regex(/^[^\u0000-\u001f\u007f]+$/)

export const HelloSchema = z.object({
  type: z.literal('hello'),
  protocol: z.number().int().nonnegative(),
  name: z.string().max(80),
  avatarId: z.enum(DRINK_AVATAR_IDS).optional(),
}).strict()

export const SubmitAnswerSchema = z.object({
  type: z.literal('submit_answer'),
  promptId: printableId,
  text: z.string().max(240),
}).strict()

export const VoteSchema = z.object({
  type: z.literal('vote'),
  battleId: printableId,
  choice: z.enum(['A', 'B']),
}).strict()

export const PlayerMessageSchema = z.discriminatedUnion('type', [
  HelloSchema,
  SubmitAnswerSchema,
  VoteSchema,
])

export type HelloMessage = z.infer<typeof HelloSchema>
export type SubmitAnswerMessage = z.infer<typeof SubmitAnswerSchema>
export type VoteMessage = z.infer<typeof VoteSchema>
export type PlayerMessage = z.infer<typeof PlayerMessageSchema>

export const RejectionCodeSchema = z.enum([
  'room_full',
  'in_progress',
  'name_invalid',
  'avatar_invalid',
  'name_taken',
  'player_exists',
  'protocol',
  'host_cannot_play',
  'not_host',
])

export const RejectedSchema = z.object({
  type: z.literal('rejected'),
  code: RejectionCodeSchema,
  message: z.string(),
}).strict()

export const ActionErrorSchema = z.object({
  type: z.literal('action_error'),
  code: z.string(),
  message: z.string(),
}).strict()

export const SnapshotSchema = z.object({
  type: z.literal('snapshot'),
  revision: z.number().int().nonnegative(),
  hostNow: z.number().finite(),
  view: z.unknown(),
}).strict()

export const HostMessageSchema = z.discriminatedUnion('type', [
  SnapshotSchema,
  RejectedSchema,
  ActionErrorSchema,
])

export type RejectionCode = z.infer<typeof RejectionCodeSchema>
export type SnapshotHostMessage = {
  type: 'snapshot'
  revision: number
  hostNow: number
  view: PlayerView
}
export type RejectedHostMessage = z.infer<typeof RejectedSchema>
export type ActionErrorHostMessage = z.infer<typeof ActionErrorSchema>
export type HostMessage =
  | SnapshotHostMessage
  | RejectedHostMessage
  | ActionErrorHostMessage

