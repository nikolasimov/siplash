'use client'

import {
  advanceFromRoundResults,
  advanceReveal,
  addPlayer,
  createLobbyState,
  finishAnswering,
  playAgain,
  setConnected,
  startGame,
  tick,
  applyPlayerMessage,
  GameError,
} from '../engine/engine'
import { toHostView, toPlayerView } from '../engine/views'
import { DEFAULT_DRINK_AVATAR } from '../avatars'
import type { HostView, PlayerView, RoomState, Side } from '../engine/types'
import {
  HostMessage,
  PlayerMessage,
  normalizeName,
  codePointLength,
  PlayerMessageSchema,
  PROTOCOL_VERSION,
  RejectionCode,
} from '../transport/protocol'
import { generateRoomCode, joinHostRoom } from '../transport/trystero'
import type { MessageAction } from 'trystero'

type HostRoom = ReturnType<typeof joinHostRoom>

export interface HostSessionOptions {
  baseCode?: string
  rng?: () => number
  tickMs?: number
}

export class HostSession {
  private room: HostRoom | null = null
  private hostAction: MessageAction<HostMessage> | null = null
  private playerAction: MessageAction<PlayerMessage> | null = null
  private interval: ReturnType<typeof setInterval> | null = null
  private listeners: Array<() => void> = []
  private cancelled = false
  private rng: () => number
  private tickMs: number
  private hostViewCache: HostView | null = null
  private hostViewCacheRevision = -1
  private hostPlayerViewCache: PlayerView | null = null
  private hostPlayerViewCacheRevision = -1
  private hostPlayerId: string | null = null

  state: RoomState | null = null
  hostId: string | null = null
  roomId: string | null = null
  error: string | null = null
  ready = false

  private listenersSet = new Set<() => void>()

  constructor(private options: HostSessionOptions = {}) {
    this.rng = options.rng ?? Math.random
    this.tickMs = options.tickMs ?? 750
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listenersSet.add(listener)
    return () => this.listenersSet.delete(listener)
  }

  private notify(): void {
    for (const listener of this.listenersSet) listener()
  }

  getHostView(): HostView | null {
    if (!this.state) return null
    if (!this.hostViewCache || this.hostViewCacheRevision !== this.state.revision) {
      this.hostViewCache = toHostView(this.state, Date.now())
      this.hostViewCacheRevision = this.state.revision
    }
    return this.hostViewCache
  }

  getHostPlayerView(): PlayerView | null {
    if (!this.state || !this.hostPlayerId || !this.state.players[this.hostPlayerId]) return null
    if (!this.hostPlayerViewCache || this.hostPlayerViewCacheRevision !== this.state.revision) {
      this.hostPlayerViewCache = toPlayerView(this.state, this.hostPlayerId, Date.now())
      this.hostPlayerViewCacheRevision = this.state.revision
    }
    return this.hostPlayerViewCache
  }

  joinAsPlayer(name: string): boolean {
    if (!this.state || !this.hostId || this.hostPlayerId) return false
    const playerId = `host-player:${this.hostId}`
    try {
      addPlayer(this.state, {
        userId: playerId,
        name,
        now: Date.now(),
        avatarId: DEFAULT_DRINK_AVATAR,
      })
      this.hostPlayerId = playerId
      this.notify()
      void this.publish()
      return true
    } catch {
      return false
    }
  }

  submitPlayerAnswer(promptId: string, text: string): boolean {
    return this.applyHostPlayerMessage({ type: 'submit_answer', promptId, text })
  }

  voteAsPlayer(battleId: string, choice: Side): boolean {
    return this.applyHostPlayerMessage({ type: 'vote', battleId, choice })
  }

  private applyHostPlayerMessage(
    message: Exclude<PlayerMessage, { type: 'hello' }>,
  ): boolean {
    if (!this.state || !this.hostPlayerId) return false
    try {
      applyPlayerMessage(this.state, this.hostPlayerId, message, Date.now(), this.rng)
      this.notify()
      void this.publish()
      return true
    } catch {
      return false
    }
  }

  async connect(): Promise<void> {
    if (this.ready || this.room) return
    const baseCode = this.options.baseCode ?? generateRoomCode()
    const room = joinHostRoom(baseCode)
    this.room = room

    const self = await room.getSelf()
    if (this.cancelled) {
      await room.leave()
      return
    }
    if (self.roomId !== `${baseCode}~${self.userId}`) {
      throw new Error('Trystero returned an unexpected host room identity')
    }

    this.hostId = self.userId
    this.roomId = self.roomId
    this.state = createLobbyState({
      baseCode,
      roomId: self.roomId,
      hostId: self.userId,
      now: Date.now(),
    })

    const hostAction = room.makeAction<HostMessage>('host', { roles: ['admin'] })
    const playerAction = room.makeAction<PlayerMessage>('player')
    this.hostAction = hostAction
    this.playerAction = playerAction

    this.listeners.push(
      room.onUserJoin(context => {
        if (!this.state) return
        const player = this.state.players[context.userId]
        if (player) {
          try {
            setConnected(this.state, context.userId, true)
            this.publish()
          } catch {
            // Presence-only updates should not replace a valid room state.
          }
        }
      }),
      room.onUserLeave(context => {
        if (!this.state) return
        if (this.state.players[context.userId]) {
          try {
            setConnected(this.state, context.userId, false)
            this.notify()
            void this.publish()
          } catch {
            // Unknown or stale presence events are ignored.
          }
        }
      }),
      room.onError(error => {
        this.error = error.code === 'room-full'
          ? 'This room is full. A joining player was turned away.'
          : error.message
        this.notify()
      }),
      playerAction.onMessage((raw, context) => {
        const parsed = PlayerMessageSchema.safeParse(raw)
        if (!parsed.success) {
          if (raw && typeof raw === 'object' && 'type' in raw && raw.type === 'hello') {
            const issuePaths = parsed.error.issues.map(issue => issue.path[0])
            if (context.userId === this.hostId) {
              void this.sendRejected(
                context.userId,
                'host_cannot_play',
                'The host cannot join as a player.',
              )
            } else if (issuePaths.includes('avatarId')) {
              void this.sendRejected(context.userId, 'avatar_invalid', 'Choose a valid avatar.')
            } else if (issuePaths.includes('name')) {
              void this.sendRejected(context.userId, 'name_invalid', 'Name must contain 2–20 characters.')
            } else {
              void this.sendRejected(context.userId, 'protocol', 'This room uses a different or invalid protocol.')
            }
          }
          return
        }
        void this.handlePlayerMessage(context.userId, parsed.data)
      }),
    )

    await room.ready
    if (this.cancelled) {
      await this.disconnect()
      return
    }
    this.ready = true
    this.interval = setInterval(() => this.tick(), this.tickMs)
    this.notify()
  }

  private async sendRejected(
    userId: string,
    code: RejectionCode,
    message: string,
  ): Promise<void> {
    try {
      await this.hostAction?.send({ type: 'rejected', code, message }, { target: userId })
    } catch {
      // A rejection is best-effort.
    }
  }

  private async sendActionError(userId: string, error: unknown): Promise<void> {
    const code = error instanceof GameError ? error.code : 'invalid_message'
    const gameErrorMessages: Record<GameError['code'], string> = {
      room_full: 'This room is full.',
      not_lobby: 'This action is only available in the lobby.',
      not_enough_players: 'At least two connected players are needed to start.',
      too_many_players: 'This room has reached its player limit.',
      unknown_player: 'Your player session could not be found. Rejoin the room.',
      host_cannot_play: 'The host cannot join as a player.',
      invalid_name: 'Name must contain 2–20 characters.',
      invalid_avatar: 'Choose a valid avatar.',
      name_taken: 'That name is already taken.',
      player_exists: 'You already joined this room. Reconnect to restore your seat.',
      wrong_phase: 'That action is not available in the current game phase.',
      answer_locked: 'That answer is already locked.',
      invalid_answer: 'Enter a valid answer within the character limit.',
      prompt_not_assigned: 'That prompt is not assigned to you.',
      vote_not_allowed: 'You are not allowed to vote in this battle.',
      already_voted: 'You have already voted in this battle.',
      not_current_battle: 'That battle is no longer active.',
      invalid_vote: 'That vote is not valid.',
      invalid_message: 'That message could not be processed.',
      prompt_configuration: 'The game could not prepare its prompts. Please restart the room.',
    }
    const message = error instanceof GameError
      ? gameErrorMessages[error.code]
      : error instanceof Error
        ? error.message
        : code
    try {
      await this.hostAction?.send({ type: 'action_error', code, message }, { target: userId })
    } catch {
      // The state remains authoritative even if the error cannot be delivered.
    }
  }

  private async handlePlayerMessage(userId: string, message: PlayerMessage): Promise<void> {
    if (!this.state || !this.hostId) return
    if (message.type === 'hello') {
      if (userId === this.hostId) {
        await this.sendRejected(userId, 'host_cannot_play', 'The host cannot join as a player.')
        return
      }
      if (message.protocol !== PROTOCOL_VERSION) {
        await this.sendRejected(userId, 'protocol', 'This room uses a different protocol.')
        return
      }

      const known = this.state.players[userId]
      if (known) {
        setConnected(this.state, userId, true)
        this.notify()
        await this.publish()
        return
      }
      if (this.state.phase !== 'lobby') {
        await this.sendRejected(userId, 'in_progress', 'This game already started.')
        return
      }
      const name = normalizeName(message.name)
      if (codePointLength(name) < 2 || codePointLength(name) > 20) {
        await this.sendRejected(userId, 'name_invalid', 'Name must contain 2–20 characters.')
        return
      }
      try {
        addPlayer(this.state, {
          userId,
          name,
          now: Date.now(),
          avatarId: message.avatarId ?? DEFAULT_DRINK_AVATAR,
        })
        this.notify()
        await this.publishToUser(userId)
        await this.publish()
      } catch (error) {
        const rejectionByError: Partial<
          Record<GameError['code'], { code: RejectionCode; message: string }>
        > = {
          invalid_name: {
            code: 'name_invalid',
            message: 'Name must contain 2–20 characters.',
          },
          invalid_avatar: {
            code: 'avatar_invalid',
            message: 'Choose a valid avatar.',
          },
          name_taken: {
            code: 'name_taken',
            message: 'That name is already taken.',
          },
          player_exists: {
            code: 'player_exists',
            message: 'You already joined this room. Reconnect to restore your seat.',
          },
          room_full: {
            code: 'room_full',
            message: 'This room is full.',
          },
        }
        const rejection = error instanceof GameError ? rejectionByError[error.code] : undefined
        if (rejection) {
          await this.sendRejected(userId, rejection.code, rejection.message)
        } else {
          await this.sendActionError(userId, error)
        }
      }
      return
    }

    if (!this.state.players[userId]) return
    try {
      applyPlayerMessage(this.state, userId, message, Date.now(), this.rng)
      this.notify()
      await this.publish()
    } catch (error) {
      await this.sendActionError(userId, error)
    }
  }

  private async publishToUser(userId: string): Promise<void> {
    if (!this.state || !this.hostAction) return
    const view = toPlayerView(this.state, userId, Date.now())
    try {
      await this.hostAction.send({
        type: 'snapshot',
        revision: this.state.revision,
        hostNow: Date.now(),
        view,
      }, { target: userId })
    } catch {
      // Targeted delivery failure is recovered by a later revision or reconnect.
    }
  }

  async publish(): Promise<void> {
    if (!this.state) return
    await Promise.all(
      this.state.order
        .filter(userId =>
          userId !== this.hostPlayerId && this.state?.players[userId]?.connected,
        )
        .map(userId => this.publishToUser(userId)),
    )
  }

  private tick(now = Date.now()): void {
    if (!this.state) return
    const before = this.state.revision
    tick(this.state, now)
    if (before !== this.state.revision) {
      this.notify()
      void this.publish()
    }
  }

  startGame(): boolean {
    if (!this.state) return false
    try {
      this.tick()
      startGame(this.state, { now: Date.now(), rng: this.rng })
      this.notify()
      void this.publish()
      return true
    } catch {
      return false
    }
  }

  finishAnsweringNow(): boolean {
    if (!this.state) return false
    try {
      finishAnswering(this.state, Date.now())
      this.notify()
      void this.publish()
      return true
    } catch {
      return false
    }
  }

  skipReveal(): boolean {
    if (!this.state) return false
    try {
      advanceReveal(this.state, Date.now())
      this.notify()
      void this.publish()
      return true
    } catch {
      return false
    }
  }

  advanceRound(): boolean {
    if (!this.state) return false
    try {
      advanceFromRoundResults(this.state, { now: Date.now(), rng: this.rng })
      this.notify()
      void this.publish()
      return true
    } catch {
      return false
    }
  }

  playAgain(): boolean {
    if (!this.state) return false
    try {
      playAgain(this.state, Date.now())
      this.notify()
      void this.publish()
      return true
    } catch {
      return false
    }
  }

  async endRoom(): Promise<void> {
    await this.disconnect()
  }

  async disconnect(): Promise<void> {
    this.cancelled = true
    if (this.interval) clearInterval(this.interval)
    this.interval = null
    for (const unsubscribe of this.listeners) unsubscribe()
    this.listeners = []
    if (this.room) await this.room.leave()
    this.room = null
    this.ready = false
  }
}

export async function acquireHostTabLock(): Promise<(() => void) | null> {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) return () => undefined

  let release: (() => void) | null = null
  await new Promise<void>((resolve, reject) => {
    void navigator.locks.request(
      'siplash-host',
      { ifAvailable: true },
      lock => {
        if (!lock) {
          resolve()
          return
        }
        let unlock: () => void = () => {}
        const holdLock = new Promise<void>(done => {
          unlock = done
        })
        release = () => unlock()
        resolve()
        return holdLock
      },
    ).catch(reject)
  })
  return release
}

export function installBeforeUnloadGuard(): () => void {
  if (typeof window === 'undefined') return () => undefined
  const handler = (event: BeforeUnloadEvent) => {
    event.preventDefault()
    event.returnValue = ''
  }
  window.addEventListener('beforeunload', handler)
  return () => window.removeEventListener('beforeunload', handler)
}

export async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return null
  try {
    return await navigator.wakeLock.request('screen')
  } catch {
    return null
  }
}
