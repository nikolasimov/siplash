import { describe, expect, it, vi } from 'vitest'
import {
  ANSWER_MS,
  BASE_ANSWER_POINTS,
  BATTLE_WIN_BONUS,
  MIN_PLAYERS,
  ROUND_COUNT,
  VOTE_POINTS,
  VOTE_MS,
} from './constants'
import { PROMPTS, validatePromptPack } from './assign'
import {
  addPlayer,
  advanceFromRoundResults,
  advanceReveal,
  castVote,
  createLobbyState,
  finishAnswering,
  finishBattle,
  playAgain,
  setConnected,
  startGame,
  submitAnswer,
  tick,
} from './engine'
import { GameError } from './game-errors'
import { toHostView, toPlayerView } from './views'
import type { RoomState, Rng, Side } from './types'

function seededRng(seed = 17): Rng {
  let value = seed
  return () => {
    value = (value * 48271) % 2147483647
    return value / 2147483647
  }
}

function makeLobby(count = 3): RoomState {
  const state = createLobbyState({
    baseCode: 'ROOM01',
    roomId: 'ROOM01~host-user',
    hostId: 'host-user',
    now: 1_000,
  })
  for (let index = 0; index < count; index += 1) {
    addPlayer(state, {
      userId: `p${index + 1}`,
      name: `Player ${index + 1}`,
      now: 1_001 + index,
    })
  }
  return state
}

function expectCode(action: () => unknown, code: string): void {
  try {
    action()
    throw new Error(`Expected GameError ${code}`)
  } catch (error) {
    expect(error).toBeInstanceOf(GameError)
    expect((error as GameError).code).toBe(code)
  }
}

function start(state: RoomState, now = 2_000): void {
  startGame(state, { now, rng: seededRng() })
}

function submitAll(state: RoomState, initialNow = 2_001): number {
  let now = initialNow
  for (const id of state.order) {
    const prompts = Object.values(state.answers)
      .filter(answer => answer.authorId === id)
      .map(answer => answer.promptId)
    for (const promptId of prompts) {
      submitAnswer(state, {
        userId: id,
        promptId,
        rawText: `answer-${id}-${promptId}`,
        now: now++,
      })
    }
  }
  return now
}

function finishCurrentRound(state: RoomState, initialNow: number): number {
  let now = submitAll(state, initialNow)
  while (state.phase === 'battle_vote') {
    const battleId = state.battleOrder[state.battleIndex]
    const battle = state.battles[battleId]
    const eligible = state.order.filter(id =>
      id !== battle.authorIds.A && id !== battle.authorIds.B,
    )
    for (const voter of eligible) {
      if (state.phase !== 'battle_vote') break
      castVote(state, { userId: voter, battleId, choice: 'A', now: now++ })
    }
    expect(state.phase).toBe('battle_reveal')
    advanceReveal(state, now++)
  }
  expect(state.phase).toBe('round_results')
  return now
}

describe('prompt pack', () => {
  it('contains 100 unique prompts per tier with exactly one blank each', () => {
    expect(PROMPTS).toHaveLength(300)
    expect(() => validatePromptPack(PROMPTS)).not.toThrow()
    for (const tier of [1, 2, 3]) {
      expect(PROMPTS.filter(prompt => prompt.tier === tier)).toHaveLength(100)
    }
    expect(new Set(PROMPTS.map(prompt => prompt.id)).size).toBe(300)
    expect(new Set(PROMPTS.map(prompt => prompt.text)).size).toBe(300)
    for (const prompt of PROMPTS) {
      expect((prompt.text.match(/\{blank\}/g) ?? [])).toHaveLength(1)
      expect(prompt.text.replace('{blank}', '').trim()).not.toBe('')
    }
  })

  it('fails fast for malformed prompt data', () => {
    const malformed = PROMPTS.map(prompt => ({ ...prompt }))
    malformed[0].id = 'W01'
    expectCode(() => validatePromptPack(malformed), 'prompt_configuration')
  })
})

describe('engine runtime boundary', () => {
  it('runs deterministic game mutations without making network requests', () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    try {
      const state = makeLobby()
      start(state)
      const now = submitAll(state)
      finishBattle(state, now + 1)
    } finally {
      fetch.mockRestore()
    }

    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('lobby and assignment', () => {
  it('enforces name normalization, uniqueness, and player bounds', () => {
    const state = makeLobby(0)
    const player = addPlayer(state, {
      userId: 'p1',
      name: '  Zoë \n Doe ',
      now: 5,
      avatarId: 'vodka',
    })
    expect(player.name).toBe('Zoë Doe')
    expect(player.avatarId).toBe('vodka')
    expect(toHostView(state, 6).players[0]?.avatarId).toBe('vodka')
    expect(toPlayerView(state, 'p1', 6).you.avatarId).toBe('vodka')
    expectCode(() => addPlayer(state, { userId: 'p2', name: ' zoë   doe ', now: 6 }), 'name_taken')
    expectCode(() => addPlayer(state, { userId: 'p2', name: 'x', now: 6 }), 'invalid_name')
    expectCode(() => addPlayer(state, { userId: 'host-user', name: 'Host', now: 6 }), 'host_cannot_play')

    const boundaries = makeLobby(0)
    expect(addPlayer(boundaries, { userId: 'p1', name: '🙂a', now: 7 }).name).toBe('🙂a')
    expect(addPlayer(boundaries, { userId: 'p2', name: 'x'.repeat(20), now: 8 }).name).toHaveLength(20)
    expectCode(() => addPlayer(boundaries, { userId: 'p3', name: '🙂', now: 9 }), 'invalid_name')
    expectCode(() => addPlayer(boundaries, { userId: 'p3', name: 'x'.repeat(21), now: 9 }), 'invalid_name')
    expect(addPlayer(boundaries, { userId: 'p3', name: '<b>A</b>', now: 9 }).name).toBe('<b>A</b>')
  })

  it.each([3, 4, 5, 6, 7, 8])('assigns a valid two-answer cycle for %i players', count => {
    const state = makeLobby(count)
    start(state)
    expect(state.phase).toBe('answering')
    expect(state.phaseEndsAt).toBe(2_000 + ANSWER_MS)
    expect(state.battleOrder).toHaveLength(count)
    expect(state.roundPrompts).toHaveLength(count)
    expect(new Set(state.roundPrompts).size).toBe(count)
    expect(state.roundPrompts.every(id => PROMPTS.find(prompt => prompt.id === id)?.tier === 1)).toBe(true)

    const appearances = new Map(state.order.map(id => [id, 0]))
    for (const battle of Object.values(state.battles)) {
      expect(battle.authorIds.A).not.toBe(battle.authorIds.B)
      expect(battle.promptId).toBeTruthy()
      appearances.set(battle.authorIds.A, (appearances.get(battle.authorIds.A) ?? 0) + 1)
      appearances.set(battle.authorIds.B, (appearances.get(battle.authorIds.B) ?? 0) + 1)
      expect(state.answers[battle.answerIds.A].authorId).toBe(battle.authorIds.A)
      expect(state.answers[battle.answerIds.B].authorId).toBe(battle.authorIds.B)
    }
    expect([...appearances.values()]).toEqual(Array(count).fill(2))
    for (const id of state.order) {
      expect(Object.values(state.answers).filter(answer => answer.authorId === id)).toHaveLength(2)
    }
  })

  it('prunes disconnected lobby seats at game start and rejects too few players', () => {
    const tooSmall = makeLobby(3)
    setConnected(tooSmall, 'p3', false)
    const before = structuredClone(tooSmall)
    expectCode(() => startGame(tooSmall, { now: 10, rng: seededRng() }), 'not_enough_players')
    expect(tooSmall).toEqual(before)

    const valid = makeLobby(4)
    setConnected(valid, 'p4', false)
    start(valid)
    expect(valid.order).toEqual(['p1', 'p2', 'p3'])
    expect(valid.players.p4).toBeUndefined()
    expect(valid.order).toHaveLength(MIN_PLAYERS)
    expect(valid.order).toHaveLength(3)

    const colors = makeLobby(4)
    setConnected(colors, 'p2', false)
    start(colors)
    expect(colors.order).toEqual(['p1', 'p3', 'p4'])
    expect(colors.order.map(id => colors.players[id].color)).toEqual([0, 1, 2])
  })
})

describe('answering and voting', () => {
  it('locks normalized answers, rejects invalid/late inputs, and awards base points once', () => {
    const state = makeLobby()
    start(state)
    const answer = Object.values(state.answers).find(item => item.authorId === 'p1')!
    const initialRevision = state.revision
    expectCode(() => submitAnswer(state, {
      userId: 'p1',
      promptId: 'wrong-prompt',
      rawText: 'answer',
      now: 2_009,
    }), 'prompt_not_assigned')
    submitAnswer(state, {
      userId: 'p1',
      promptId: answer.promptId,
      rawText: '  hi\n  there  ',
      now: 2_010,
    })
    expect(state.answers[answer.id].text).toBe('hi there')
    expect(state.revision).toBe(initialRevision + 1)
    expectCode(() => submitAnswer(state, {
      userId: 'p1', promptId: answer.promptId, rawText: 'again', now: 2_011,
    }), 'answer_locked')

    const other = Object.values(state.answers).find(item => item.authorId === 'p2')!
    const before = structuredClone(state)
    expectCode(() => submitAnswer(state, {
      userId: 'p2',
      promptId: other.promptId,
      rawText: 'x'.repeat(121),
      now: 2_012,
    }), 'invalid_answer')
    expect(state).toEqual(before)
    expectCode(() => submitAnswer(state, {
      userId: 'p2',
      promptId: other.promptId,
      rawText: 'late',
      now: state.phaseEndsAt!,
    }), 'wrong_phase')

    finishAnswering(state, 2_020)
    const submitted = Object.values(state.answers).find(item => item.authorId === 'p1')!
    expect(submitted.basePoints).toBe(100)
    expect(state.players.p1.roundPoints).toBe(100)
    expect(state.phase).toBe('battle_vote')
    expect(state.phaseEndsAt).toBe(2_020 + VOTE_MS)
    expectCode(() => finishAnswering(state, 2_021), 'wrong_phase')
    expect(state.players.p1.roundPoints).toBe(100)
  })

  it('turns unanswered slots into zero-point forfeits at timeout', () => {
    const state = makeLobby()
    start(state)
    tick(state, state.phaseEndsAt!)
    expect(state.phase).toBe('battle_vote')
    expect(Object.values(state.answers).every(answer => answer.forfeit && answer.text === '')).toBe(true)
    expect(Object.values(state.answers).every(answer => answer.basePoints === 0)).toBe(true)
    expect(state.players.p1.score).toBe(0)
    expect(Object.values(state.answers).length).toBe(6)
  })

  it('rejects self votes, duplicate votes, wrong battles, and closes when eligible votes arrive', () => {
    const state = makeLobby()
    start(state)
    const now = submitAll(state)
    const battleId = state.battleOrder[0]
    const battle = state.battles[battleId]
    const author = battle.authorIds.A
    const voter = state.order.find(id => id !== battle.authorIds.A && id !== battle.authorIds.B)!
    expectCode(() => castVote(state, { userId: author, battleId, choice: 'A', now }), 'vote_not_allowed')
    expectCode(() => castVote(state, { userId: voter, battleId: 'wrong', choice: 'A', now }), 'not_current_battle')
    castVote(state, { userId: voter, battleId, choice: 'A', now })
    expect(state.phase).toBe('battle_reveal')
    expectCode(() => castVote(state, { userId: voter, battleId, choice: 'B', now: now + 1 }), 'wrong_phase')
    expect(state.battles[battleId].votes[voter]).toBe('A')
    expect(state.battles[battleId].revealed).toBe(true)
  })

  it('rejects a vote for a non-current battle without recording it', () => {
    const state = makeLobby()
    start(state)
    const now = submitAll(state)
    const currentBattleId = state.battleOrder[state.battleIndex]
    const currentBattle = state.battles[currentBattleId]
    const voter = state.order.find(id =>
      id !== currentBattle.authorIds.A && id !== currentBattle.authorIds.B,
    )!
    const wrongBattleId = state.battleOrder[state.battleIndex + 1]

    expectCode(() => castVote(state, {
      userId: voter,
      battleId: wrongBattleId,
      choice: 'A',
      now,
    }), 'not_current_battle')
    expect(state.battles[currentBattleId].votes).toEqual({})
    expect(state.phase).toBe('battle_vote')
  })

  it('resolves a vote timeout as a zero-vote tie', () => {
    const state = makeLobby()
    start(state)
    const now = submitAll(state)
    const battleId = state.battleOrder[0]
    const battle = state.battles[battleId]
    const answerIds = Object.values(battle.answerIds)
    tick(state, now + VOTE_MS)

    expect(state.phase).toBe('battle_reveal')
    expect(battle.winner).toBe('tie')
    expect(answerIds.map(id => state.answers[id].votes)).toEqual([0, 0])
    expect(answerIds.map(id => state.answers[id].votePoints)).toEqual([0, 0])
    expect(answerIds.map(id => state.answers[id].winBonus)).toEqual([0, 0])
  })

  it('awards no points to a missing answer when its battle gets zero votes', () => {
    const state = makeLobby()
    start(state)
    const battle = state.battles[state.battleOrder[0]]
    const missingAuthor = battle.authorIds.A
    for (const id of state.order.filter(playerId => playerId !== missingAuthor)) {
      for (const answer of Object.values(state.answers).filter(item => item.authorId === id)) {
        submitAnswer(state, {
          userId: id,
          promptId: answer.promptId,
          rawText: `answer-${id}`,
          now: 2_010,
        })
      }
    }
    finishAnswering(state, 2_020)
    const missingAnswerId = Object.values(battle.answerIds).find(id =>
      state.answers[id].authorId === missingAuthor,
    )!

    finishBattle(state, 2_021)

    const answer = state.answers[missingAnswerId]
    expect(answer.forfeit).toBe(true)
    expect(answer.basePoints).toBe(0)
    expect(answer.votes).toBe(0)
    expect(answer.votePoints).toBe(0)
    expect(answer.winBonus).toBe(0)
    expect(state.players[missingAuthor].score).toBe(0)
    expect(state.players[missingAuthor].totalVotes).toBe(0)
    expect(state.players[missingAuthor].battleWins).toBe(0)
  })

  it('uses the round vote count, not points, for the shot list and handles all ties', () => {
    const state = makeLobby()
    start(state)
    for (const player of Object.values(state.players)) {
      player.roundVotes = 2
    }
    const revision = state.revision
    finishAnswering(state, 2_100)
    expect(state.revision).toBe(revision + 1)
    const battle = state.battles[state.battleOrder[0]]
    finishBattle(state, 2_101)
    advanceReveal(state, 2_102)
    while (state.phase === 'battle_vote') {
      finishBattle(state, 2_103)
      advanceReveal(state, 2_104)
    }
    expect(state.phase).toBe('round_results')
    expect(state.roundShotList).toEqual([])
    expect(state.allTiedShotList).toBe(true)
    expect(battle.winner).toBe('tie')
  })

  it('includes every player tied for the minimum vote count on the shot list', () => {
    const state = makeLobby()
    start(state)
    finishAnswering(state, 2_100)

    while (state.phase === 'battle_vote') {
      finishBattle(state, 2_101)
      if (state.battleIndex + 1 === state.battleOrder.length) {
        state.players.p1.roundVotes = 0
        state.players.p2.roundVotes = 0
        state.players.p3.roundVotes = 1
      }
      advanceReveal(state, 2_102)
    }

    expect(state.roundShotList).toEqual(['p1', 'p2'])
    expect(state.allTiedShotList).toBe(false)
  })

  it('awards vote points using the configured vote-point value', () => {
    const state = makeLobby()
    start(state)
    const now = submitAll(state)
    const battleId = state.battleOrder[0]
    const battle = state.battles[battleId]
    const voter = state.order.find(id =>
      id !== battle.authorIds.A && id !== battle.authorIds.B,
    )!
    castVote(state, { userId: voter, battleId, choice: 'A', now })

    const answerA = state.answers[battle.answerIds.A]
    const answerB = state.answers[battle.answerIds.B]
    expect(answerA.votePoints).toBe(VOTE_POINTS)
    expect(answerB.votePoints).toBe(0)
    expect(state.players[answerA.authorId].score)
      .toBe(2 * BASE_ANSWER_POINTS + VOTE_POINTS + BATTLE_WIN_BONUS)
    expect(state.players[answerB.authorId].score).toBe(2 * BASE_ANSWER_POINTS)
  })

  it('matches the four-player worked scoring example', () => {
    const state = makeLobby(4)
    start(state)
    let now = submitAll(state)
    const fourth = 'p4'
    const nonFourthBattles = Object.values(state.battles)
      .filter(battle => battle.authorIds.A !== fourth && battle.authorIds.B !== fourth)
    const nonFourthAppearances = new Map(state.order.slice(0, 3).map(id => [id, 0]))
    for (const battle of nonFourthBattles) {
      nonFourthAppearances.set(battle.authorIds.A, (nonFourthAppearances.get(battle.authorIds.A) ?? 0) + 1)
      nonFourthAppearances.set(battle.authorIds.B, (nonFourthAppearances.get(battle.authorIds.B) ?? 0) + 1)
    }
    const centralPlayer = [...nonFourthAppearances]
      .find(([, battleCount]) => battleCount === 2)![0]

    while (state.phase === 'battle_vote') {
      const battleId = state.battleOrder[state.battleIndex]
      const battle = state.battles[battleId]
      const winnerId = battle.authorIds.A === fourth
        ? battle.authorIds.B
        : battle.authorIds.B === fourth
          ? battle.authorIds.A
          : centralPlayer
      const winningSide: Side = battle.authorIds.A === winnerId ? 'A' : 'B'
      const voters = state.order.filter(id =>
        id !== battle.authorIds.A && id !== battle.authorIds.B,
      )
      for (const voter of voters) {
        castVote(state, { userId: voter, battleId, choice: winningSide, now: now++ })
      }
      advanceReveal(state, now++)
    }

    expect(state.players[centralPlayer].score).toBe(1_000)
    expect(state.order.filter(id => id !== centralPlayer && id !== fourth)
      .every(id => state.players[id].score === 600)).toBe(true)
    expect(state.players[fourth].score).toBe(200)
    expect(state.order.reduce((sum, id) => sum + state.players[id].score, 0)).toBe(2_400)
    expect(state.players[centralPlayer].totalVotes).toBe(4)
    expect(state.players[fourth].totalVotes).toBe(0)
    expect(state.roundShotList).toEqual([fourth])
    expect(Object.values(state.answers).reduce((sum, answer) => sum + answer.votePoints, 0))
      .toBe(Object.values(state.answers).reduce((sum, answer) => sum + answer.votes * VOTE_POINTS, 0))
  })
})

describe('privacy-filtered views', () => {
  it('only includes a player’s own prompts and answers while answering', () => {
    const state = makeLobby(4)
    start(state)
    submitAnswer(state, {
      userId: 'p1',
      promptId: Object.values(state.answers).find(answer => answer.authorId === 'p1')!.promptId,
      rawText: 'private-sentinel-p1',
      now: 2_010,
    })
    submitAnswer(state, {
      userId: 'p2',
      promptId: Object.values(state.answers).find(answer => answer.authorId === 'p2')!.promptId,
      rawText: 'private-sentinel-p2',
      now: 2_011,
    })

    const p1View = toPlayerView(state, 'p1', 2_012)
    const serialized = JSON.stringify(p1View)
    expect(serialized).toContain('private-sentinel-p1')
    expect(serialized).not.toContain('private-sentinel-p2')
    expect(p1View.answering?.prompts).toHaveLength(2)
    const ownPrompts = new Set(Object.values(state.answers)
      .filter(answer => answer.authorId === 'p1')
      .map(answer => answer.promptId))
    expect(new Set(p1View.answering?.prompts.map(prompt => prompt.promptId))).toEqual(ownPrompts)
    const hostView = toHostView(state, 2_012)
    expect(JSON.stringify(hostView)).not.toContain('private-sentinel')
    expect(hostView.answering).toEqual({ answersReceived: 2, answersTotal: 8 })
  })

  it('hides authors and tally details before reveal, then exposes only the current result', () => {
    const state = makeLobby(4)
    start(state)
    submitAll(state)
    const battleId = state.battleOrder[0]
    const battle = state.battles[battleId]
    const currentAnswers = new Set(Object.values(battle.answerIds))
    const futureAnswer = Object.values(state.answers)
      .find(answer => !currentAnswers.has(answer.id))!
    const voter = state.order.find(id =>
      id !== battle.authorIds.A && id !== battle.authorIds.B,
    )!
    castVote(state, { userId: voter, battleId, choice: 'A', now: 3_000 })

    const hostVote = toHostView(state, 3_001)
    const playerVote = toPlayerView(state, voter, 3_001)
    expect(hostVote.battleVote?.options).toHaveLength(2)
    expect(hostVote.battleVote?.options[0]).not.toHaveProperty('authorId')
    expect(hostVote.battleVote?.options[0]).not.toHaveProperty('authorName')
    expect(hostVote.battleVote?.options[0]).not.toHaveProperty('votes')
    expect(playerVote.battleVote?.options[0]).not.toHaveProperty('authorId')
    expect(playerVote.battleVote?.options[0]).not.toHaveProperty('authorName')
    expect(playerVote.battleVote?.options[0]).not.toHaveProperty('votes')
    expect(JSON.stringify(playerVote)).not.toContain(futureAnswer.text)
    expect(JSON.stringify(hostVote)).not.toContain(futureAnswer.text)
    expect(hostVote.battleVote?.options.every(option =>
      !('authorId' in option) && !('authorName' in option) && !('votes' in option),
    )).toBe(true)
    expect(JSON.stringify(playerVote)).not.toContain('"votes":')
    expect(hostVote.battleVote?.votesCast).toBe(1)
    expect(state.battles[battleId].votes).toEqual({ [voter]: 'A' })

    tick(state, state.phaseEndsAt!)
    expect(state.phase).toBe('battle_reveal')
    const reveal = toPlayerView(state, voter, state.phaseEndsAt!)
    expect(reveal.battleReveal?.options).toHaveLength(2)
    expect(reveal.battleReveal?.options.every(option => option.authorName && option.votes >= 0)).toBe(true)
    expect(reveal.battleReveal?.options.some(option => option.authorId === battle.authorIds.A)).toBe(true)
  })
})

describe('full game and rematch', () => {
  it('runs three rounds, reaches game over, ranks players, and retains only connected players', () => {
    const state = makeLobby(4)
    start(state)
    let now = finishCurrentRound(state, 2_010)
    expect(state.round).toBe(1)
    expect(toPlayerView(state, 'p1', now).roundResults?.nextLabel).toBe('Next round')
    expect(toHostView(state, now).roundResults?.nextLabel).toBe('Next round')
    advanceFromRoundResults(state, { now: now++, rng: seededRng(18) })
    expect(state.round).toBe(2)
    expect(state.roundPrompts.every(id => PROMPTS.find(prompt => prompt.id === id)?.tier === 2)).toBe(true)
    now = finishCurrentRound(state, now)
    advanceFromRoundResults(state, { now: now++, rng: seededRng(19) })
    expect(state.round).toBe(3)
    expect(state.roundPrompts.every(id => PROMPTS.find(prompt => prompt.id === id)?.tier === 3)).toBe(true)
    now = finishCurrentRound(state, now)
    expect(state.round).toBe(ROUND_COUNT)
    expect(toPlayerView(state, 'p1', now).roundResults?.nextLabel).toBe('Final results')
    expect(toHostView(state, now).roundResults?.nextLabel).toBe('Final results')
    advanceFromRoundResults(state, { now: now++, rng: seededRng(20) })
    expect(state.phase).toBe('game_over')
    expect(state.finishedAt).toBe(now - 1)
    const gameView = toPlayerView(state, 'p1', now)
    expect(gameView.gameOver?.standings).toHaveLength(4)
    expect(gameView.gameOver?.championId).toBe(gameView.gameOver?.standings[0].id)
    expect(gameView.gameOver?.youPlace).toBeGreaterThan(0)

    setConnected(state, 'p2', false)
    playAgain(state, now + 1)
    expect(state.phase).toBe('lobby')
    expect(state.round).toBe(0)
    expect(state.order).toEqual(['p1', 'p3', 'p4'])
    expect(state.players.p2).toBeUndefined()
    expect(state.order.map(id => state.players[id].color)).toEqual([0, 1, 2])
    addPlayer(state, { userId: 'p5', name: 'Player 5', now: now + 2 })
    expect(state.players.p5.color).toBe(3)
    expect(new Set(state.order.map(id => state.players[id].color)).size).toBe(state.order.length)
    expect(Object.values(state.players).every(player => player.score === 0 && player.totalVotes === 0)).toBe(true)
    expect(state.phaseEndsAt).toBeNull()
  })

  it('completes a full eight-player game with six eligible voters per battle', () => {
    const state = makeLobby(8)
    start(state)
    const usedPrompts = new Set<string>()
    let now = 3_000
    for (let round = 1; round <= 3; round += 1) {
      now = finishCurrentRound(state, now)
      for (const promptId of state.roundPrompts) {
        expect(usedPrompts.has(promptId)).toBe(false)
        usedPrompts.add(promptId)
      }
      if (round < 3) {
        advanceFromRoundResults(state, { now: now++, rng: seededRng(30 + round) })
      } else {
        advanceFromRoundResults(state, { now: now++, rng: seededRng(33) })
      }
    }
    expect(state.phase).toBe('game_over')
    expect(Object.keys(state.battles)).toHaveLength(8)
    expect(usedPrompts.size).toBe(24)
    expect(Object.values(state.players).every(player => player.score >= 0)).toBe(true)
    expect(toHostView(state, now).gameOver?.standings).toHaveLength(8)
  })

  it('does not transition multiple phases in one late tick', () => {
    const state = makeLobby()
    start(state)
    const lateNow = state.phaseEndsAt! + ANSWER_MS * 10
    tick(state, lateNow)
    expect(state.phase).toBe('battle_vote')
    expect(state.phaseEndsAt).toBe(lateNow + VOTE_MS)
  })
})

