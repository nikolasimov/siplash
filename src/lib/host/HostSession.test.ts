import { describe, expect, it, vi } from 'vitest'
import {
  addPlayer,
  advanceReveal,
  createLobbyState,
  finishBattle,
  submitAnswer,
} from '../engine/engine'
import { joinHostRoom } from '../transport/trystero'
import { HostSession } from './HostSession'

const { joinHostRoomMock } = vi.hoisted(() => ({
  joinHostRoomMock: vi.fn(),
}))

vi.mock('../transport/trystero', () => ({
  generateRoomCode: () => 'ABC123',
  joinHostRoom: joinHostRoomMock,
}))

const HOST_ID = '1234567890123456789012'

function createConnectedSession() {
  type MessageHandler = (raw: unknown, context: { userId: string }) => void
  let messageHandler: MessageHandler = () => {}
  let errorHandler: ((error: { code: string; message: string }) => void) | null = null
  const hostSend = vi.fn(async (...args: unknown[]) => {
    void args
  })
  const room = {
    getSelf: async () => ({ userId: HOST_ID, roomId: `ABC123~${HOST_ID}` }),
    makeAction: (name: string) => name === 'host'
      ? { send: hostSend }
      : {
          send: vi.fn(async () => {}),
          onMessage: (handler: MessageHandler) => {
            messageHandler = handler
            return () => {}
          },
        },
    onUserJoin: () => () => {},
    onUserLeave: () => () => {},
    onError: (handler: typeof errorHandler) => {
      errorHandler = handler
      return () => {}
    },
    ready: Promise.resolve(),
    leave: async () => {},
  }
  joinHostRoomMock.mockReturnValue(room as unknown as ReturnType<typeof joinHostRoom>)
  const session = new HostSession({ baseCode: 'ABC123', tickMs: 60_000 })
  return {
    session,
    hostSend,
    sendPlayerMessage: (raw: unknown, userId = 'player-id') =>
      messageHandler(raw, { userId }),
    reportRoomError: (error: { code: string; message: string }) => errorHandler?.(error),
  }
}

describe('HostSession host view snapshots', () => {
  it('returns a stable object until the engine revision changes', () => {
    const session = new HostSession()
    session.state = createLobbyState({
      baseCode: 'ABC123',
      roomId: 'ABC123~1234567890123456789012',
      hostId: '1234567890123456789012',
      now: 1,
    })

    const initial = session.getHostView()
    expect(session.getHostView()).toBe(initial)

    addPlayer(session.state, {
      userId: 'player-id',
      name: 'Dana',
      now: 2,
    })
    expect(session.getHostView()).not.toBe(initial)
    expect(session.getHostView()).toBe(session.getHostView())
  })
})

describe('HostSession local player seat', () => {
  it('lets the host join the roster and submit answers from the host screen', async () => {
    const { session } = createConnectedSession()
    await session.connect()
    addPlayer(session.state!, { userId: 'player-one', name: 'Dana', now: 1 })
    addPlayer(session.state!, { userId: 'player-two', name: 'Alex', now: 2 })

    expect(session.joinAsPlayer('Host')).toBe(true)
    expect(session.getHostPlayerView()?.you.name).toBe('Host')
    expect(session.getHostView()?.lobby?.connectedCount).toBe(3)
    expect(session.startGame()).toBe(true)

    const prompt = session.getHostPlayerView()?.answering?.prompts[0]
    expect(prompt).toBeDefined()
    if (!prompt) throw new Error('Host player was not assigned a prompt')
    expect(session.submitPlayerAnswer(prompt.promptId, 'A host answer')).toBe(true)
    expect(session.getHostPlayerView()?.answering?.prompts[0]?.submitted).toBe(true)

    const hostPlayerId = session.getHostPlayerView()?.selfId
    if (!hostPlayerId) throw new Error('Host player seat was not created')
    let now = Date.now()
    for (const playerId of session.state!.order) {
      const prompts = Object.values(session.state!.answers)
        .filter(answer => answer.authorId === playerId && answer.submittedAt === null)
      for (const assigned of prompts) {
        if (playerId === hostPlayerId) {
          expect(session.submitPlayerAnswer(assigned.promptId, `Host ${assigned.promptId}`)).toBe(true)
        } else {
          submitAnswer(session.state!, {
            userId: playerId,
            promptId: assigned.promptId,
            rawText: `Answer ${assigned.promptId}`,
            now: now++,
          })
        }
      }
    }

    let hostVoteBattleId: string | null = null
    while (session.state!.phase === 'battle_vote' && !hostVoteBattleId) {
      const battleId = session.state!.battleOrder[session.state!.battleIndex]
      const battle = session.state!.battles[battleId]
      if (battle.authorIds.A !== hostPlayerId && battle.authorIds.B !== hostPlayerId) {
        hostVoteBattleId = battleId
      } else {
        finishBattle(session.state!, now++)
        advanceReveal(session.state!, now++)
      }
    }
    expect(hostVoteBattleId).not.toBeNull()
    if (!hostVoteBattleId) throw new Error('Host player was never eligible to vote')
    expect(session.voteAsPlayer(hostVoteBattleId, 'A')).toBe(true)
    expect(session.state!.battles[hostVoteBattleId].votes[hostPlayerId]).toBe('A')

    await session.disconnect()
  })
})

describe('HostSession player message handling', () => {
  it('rejects unsupported protocol versions explicitly', async () => {
    const { session, hostSend, sendPlayerMessage } = createConnectedSession()
    await session.connect()

    sendPlayerMessage({ type: 'hello', protocol: 2, name: 'Dana' })

    expect(hostSend).toHaveBeenCalledWith(
      {
        type: 'rejected',
        code: 'protocol',
        message: 'This room uses a different protocol.',
      },
      { target: 'player-id' },
    )
    await session.disconnect()
  })

  it('rejects malformed hello messages and engine-normalized invalid names', async () => {
    const { session, hostSend, sendPlayerMessage } = createConnectedSession()
    await session.connect()

    sendPlayerMessage({
      type: 'hello',
      protocol: 1,
      name: 'Dana',
      avatarId: 'unknown',
    })
    expect(hostSend).toHaveBeenLastCalledWith(
      {
        type: 'rejected',
        code: 'avatar_invalid',
        message: 'Choose a valid avatar.',
      },
      { target: 'player-id' },
    )

    sendPlayerMessage({ type: 'hello', protocol: 1, name: 'A\u0085' })
    expect(hostSend).toHaveBeenLastCalledWith(
      {
        type: 'rejected',
        code: 'name_invalid',
        message: 'Name must contain 2–20 characters.',
      },
      { target: 'player-id' },
    )
    await session.disconnect()
  })

  it('publishes the connected roster to every player when a player reconnects', async () => {
    const { session, hostSend, sendPlayerMessage } = createConnectedSession()
    await session.connect()
    addPlayer(session.state!, { userId: 'player-id', name: 'Dana', now: 1 })
    addPlayer(session.state!, { userId: 'other-player', name: 'Alex', now: 2 })
    session.state!.players['player-id'].connected = false
    hostSend.mockClear()

    sendPlayerMessage({ type: 'hello', protocol: 1, name: 'Dana' })
    await vi.waitFor(() => {
      expect(hostSend).toHaveBeenCalledTimes(2)
    })

    expect(hostSend.mock.calls.map(([, options]) =>
      (options as { target: string }).target,
    )).toEqual(expect.arrayContaining(['player-id', 'other-player']))
    await session.disconnect()
  })

  it('translates engine action errors without changing their machine-readable code', async () => {
    const { session, hostSend, sendPlayerMessage } = createConnectedSession()
    await session.connect()
    addPlayer(session.state!, { userId: 'player-id', name: 'Dana', now: 1 })

    sendPlayerMessage({
      type: 'submit_answer',
      promptId: 'prompt',
      text: 'answer',
    })

    expect(hostSend).toHaveBeenCalledWith(
      {
        type: 'action_error',
        code: 'wrong_phase',
        message: 'That action is not available in the current game phase.',
      },
      { target: 'player-id' },
    )
    await session.disconnect()
  })

  it('reports transport-level room-full errors with a clear host message', async () => {
    const { session, reportRoomError } = createConnectedSession()
    await session.connect()

    reportRoomError({ code: 'room-full', message: 'room full' })

    expect(session.error).toBe('This room is full. A joining player was turned away.')
    await session.disconnect()
  })
})
