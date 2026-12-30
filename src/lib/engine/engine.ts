import {
  ANSWER_MAX_CHARS,
  ANSWER_MS,
  BATTLE_WIN_BONUS,
  BASE_ANSWER_POINTS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  NAME_MAX_CHARS,
  NAME_MIN_CHARS,
  PLAYER_COLORS,
  REVEAL_MS,
  ROUND_COUNT,
  VOTE_POINTS,
  VOTE_MS,
} from './constants'
import { createRoundAssignments, promptById } from './assign'
import { fail, GameError } from './game-errors'
import { DEFAULT_DRINK_AVATAR, DRINK_AVATARS, isDrinkAvatarId } from '../avatars'
import type { DrinkAvatarId } from '../avatars'
import type {
  Player,
  PlayerMessage,
  Prompt,
  RoomState,
  RoundNumber,
  Rng,
  Side,
} from './types'

export { GameError }

export function normalizeName(input: string): string {
  return input.replace(/[\p{Cc}]/gu, '').trim().replace(/\s+/gu, ' ')
}

export function normalizeAnswer(input: string): string {
  return input.replace(/[\p{Cc}]/gu, ' ').trim().replace(/\s+/gu, ' ')
}

function codePointLength(value: string): number {
  return [...value].length
}

function requirePhase(state: RoomState, phase: RoomState['phase']): void {
  if (state.phase !== phase) fail('wrong_phase')
}

function incrementRevision(state: RoomState): void {
  state.revision += 1
}

function compactPlayerColors(state: RoomState): void {
  state.order.forEach((id, index) => {
    state.players[id].color = index
  })
}

export function createLobbyState(input: {
  baseCode: string
  roomId: string
  hostId: string
  now: number
}): RoomState {
  return {
    baseCode: input.baseCode,
    roomId: input.roomId,
    hostId: input.hostId,
    phase: 'lobby',
    round: 0,
    revision: 0,
    createdAt: input.now,
    startedAt: null,
    finishedAt: null,
    players: {},
    order: [],
    roundPrompts: [],
    roundShotList: [],
    allTiedShotList: false,
    answers: {},
    battles: {},
    battleOrder: [],
    battleIndex: 0,
    phaseEndsAt: null,
  }
}

export function addPlayer(
  state: RoomState,
  input: { userId: string; name: string; now: number; avatarId?: DrinkAvatarId },
): Player {
  requirePhase(state, 'lobby')
  if (input.userId === state.hostId) fail('host_cannot_play')
  if (state.players[input.userId]) fail('player_exists')
  if (state.order.length >= MAX_PLAYERS) fail('room_full')

  const name = normalizeName(input.name)
  const nameLength = codePointLength(name)
  if (nameLength < NAME_MIN_CHARS || nameLength > NAME_MAX_CHARS) {
    fail('invalid_name')
  }
  const normalizedName = name.toLowerCase()
  if (state.order.some(id => state.players[id].name.toLowerCase() === normalizedName)) {
    fail('name_taken')
  }
  if (input.avatarId !== undefined && !isDrinkAvatarId(input.avatarId)) {
    fail('invalid_avatar')
  }
  const usedColors = new Set(state.order.map(id => state.players[id].color))
  const color = PLAYER_COLORS.findIndex((_, index) => !usedColors.has(index))
  if (color < 0) fail('room_full')

  const player: Player = {
    id: input.userId,
    name,
    avatarId: input.avatarId ?? DRINK_AVATARS[state.order.length % DRINK_AVATARS.length]?.id ?? DEFAULT_DRINK_AVATAR,
    color,
    joinedAt: input.now,
    connected: true,
    score: 0,
    totalVotes: 0,
    battleWins: 0,
    roundVotes: 0,
    roundPoints: 0,
  }
  state.players[input.userId] = player
  state.order.push(input.userId)
  incrementRevision(state)
  return player
}

export function setConnected(state: RoomState, userId: string, connected: boolean): void {
  const player = state.players[userId]
  if (!player) fail('unknown_player')
  if (player.connected === connected) return
  player.connected = connected
  incrementRevision(state)
}

function prepareRound(
  state: RoomState,
  round: RoundNumber,
  rng: Rng,
  prompts?: readonly Prompt[],
) {
  return createRoundAssignments(state, round, rng, prompts)
}

function applyRoundSetup(
  state: RoomState,
  round: RoundNumber,
  now: number,
  assignment: ReturnType<typeof createRoundAssignments>,
): void {
  state.round = round
  for (const id of state.order) {
    const player = state.players[id]
    player.roundVotes = 0
    player.roundPoints = 0
  }
  state.roundPrompts = assignment.roundPrompts
  state.answers = assignment.answers
  state.battles = assignment.battles
  state.battleOrder = assignment.battleOrder
  state.battleIndex = 0
  state.roundShotList = []
  state.allTiedShotList = false
  state.phase = 'answering'
  state.phaseEndsAt = now + ANSWER_MS
}

export function startGame(
  state: RoomState,
  input: { now: number; rng: Rng; prompts?: readonly Prompt[] },
): void {
  requirePhase(state, 'lobby')
  const connectedOrder = state.order.filter(id => state.players[id].connected)
  if (connectedOrder.length < MIN_PLAYERS) fail('not_enough_players')
  if (connectedOrder.length > MAX_PLAYERS) fail('too_many_players')

  const assignment = prepareRound({ ...state, order: connectedOrder }, 1, input.rng, input.prompts)
  const active = new Set(connectedOrder)
  for (const id of state.order) {
    if (!active.has(id)) delete state.players[id]
  }
  state.order = connectedOrder
  compactPlayerColors(state)
  for (const id of state.order) {
    const player = state.players[id]
    player.score = 0
    player.totalVotes = 0
    player.battleWins = 0
  }
  state.startedAt = input.now
  state.finishedAt = null
  applyRoundSetup(state, 1, input.now, assignment)
  incrementRevision(state)
}

function currentBattle(state: RoomState) {
  const battleId = state.battleOrder[state.battleIndex]
  const battle = battleId ? state.battles[battleId] : undefined
  if (!battle) fail('not_current_battle')
  return battle
}

function eligibleVoters(state: RoomState, battle: ReturnType<typeof currentBattle>): string[] {
  return state.order.filter(id =>
    id !== battle.authorIds.A && id !== battle.authorIds.B,
  )
}

function finishAnsweringInternal(state: RoomState, now: number): void {
  for (const answer of Object.values(state.answers)) {
    if (answer.submittedAt === null) {
      answer.forfeit = true
      answer.text = ''
      continue
    }
    if (answer.basePoints === 0) {
      answer.basePoints = BASE_ANSWER_POINTS
      const author = state.players[answer.authorId]
      author.score += BASE_ANSWER_POINTS
      author.roundPoints += BASE_ANSWER_POINTS
    }
  }
  state.phase = 'battle_vote'
  state.battleIndex = 0
  state.phaseEndsAt = now + VOTE_MS
}

export function submitAnswer(
  state: RoomState,
  input: { userId: string; promptId: string; rawText: string; now: number },
): void {
  requirePhase(state, 'answering')
  if (!state.players[input.userId]) fail('unknown_player')
  if (state.phaseEndsAt !== null && input.now >= state.phaseEndsAt) fail('wrong_phase')

  const answer = Object.values(state.answers).find(
    candidate => candidate.authorId === input.userId && candidate.promptId === input.promptId,
  )
  if (!answer) fail('prompt_not_assigned')
  if (answer.submittedAt !== null) fail('answer_locked')

  const text = normalizeAnswer(input.rawText)
  const length = codePointLength(text)
  if (length < 1 || length > ANSWER_MAX_CHARS) fail('invalid_answer')

  answer.text = text
  answer.submittedAt = input.now
  if (Object.values(state.answers).every(candidate => candidate.submittedAt !== null)) {
    finishAnsweringInternal(state, input.now)
  }
  incrementRevision(state)
}

export function finishAnswering(state: RoomState, now: number): void {
  requirePhase(state, 'answering')
  finishAnsweringInternal(state, now)
  incrementRevision(state)
}

export function castVote(
  state: RoomState,
  input: { userId: string; battleId: string; choice: Side; now: number },
): void {
  requirePhase(state, 'battle_vote')
  const battle = currentBattle(state)
  if (input.battleId !== battle.id) fail('not_current_battle')
  if (!state.players[input.userId]) fail('unknown_player')
  if (input.choice !== 'A' && input.choice !== 'B') fail('invalid_vote')
  if (input.userId === battle.authorIds.A || input.userId === battle.authorIds.B) {
    fail('vote_not_allowed')
  }
  if (Object.hasOwn(battle.votes, input.userId)) fail('already_voted')
  if (state.phaseEndsAt !== null && input.now >= state.phaseEndsAt) fail('wrong_phase')

  battle.votes[input.userId] = input.choice
  const eligible = eligibleVoters(state, battle)
  if (eligible.every(id => Object.hasOwn(battle.votes, id))) {
    finishBattleInternal(state, input.now)
  }
  incrementRevision(state)
}

function finishBattleInternal(state: RoomState, now: number): void {
  const battle = currentBattle(state)
  const countA = Object.values(battle.votes).filter(side => side === 'A').length
  const countB = Object.values(battle.votes).filter(side => side === 'B').length
  const answerA = state.answers[battle.answerIds.A]
  const answerB = state.answers[battle.answerIds.B]

  for (const [answer, votes] of [[answerA, countA], [answerB, countB]] as const) {
    answer.votes = votes
    answer.votePoints = votes * VOTE_POINTS
    const author = state.players[answer.authorId]
    author.score += answer.votePoints
    author.roundPoints += answer.votePoints
    author.totalVotes += votes
    author.roundVotes += votes
  }

  if (countA > countB) {
    battle.winner = 'A'
    answerA.winBonus = BATTLE_WIN_BONUS
    state.players[answerA.authorId].score += BATTLE_WIN_BONUS
    state.players[answerA.authorId].roundPoints += BATTLE_WIN_BONUS
    state.players[answerA.authorId].battleWins += 1
  } else if (countB > countA) {
    battle.winner = 'B'
    answerB.winBonus = BATTLE_WIN_BONUS
    state.players[answerB.authorId].score += BATTLE_WIN_BONUS
    state.players[answerB.authorId].roundPoints += BATTLE_WIN_BONUS
    state.players[answerB.authorId].battleWins += 1
  } else {
    battle.winner = 'tie'
  }

  battle.revealed = true
  state.phase = 'battle_reveal'
  state.phaseEndsAt = now + REVEAL_MS
}

export function finishBattle(state: RoomState, now: number): void {
  requirePhase(state, 'battle_vote')
  finishBattleInternal(state, now)
  incrementRevision(state)
}

function computeShotList(state: RoomState): void {
  if (state.order.length === 0) {
    state.roundShotList = []
    state.allTiedShotList = false
    return
  }
  const lowestVotes = Math.min(...state.order.map(id => state.players[id].roundVotes))
  const lowest = state.order.filter(id => state.players[id].roundVotes === lowestVotes)
  state.allTiedShotList = lowest.length === state.order.length
  state.roundShotList = state.allTiedShotList ? [] : lowest
}

function advanceRevealInternal(state: RoomState, now: number): void {
  if (state.battleIndex + 1 < state.battleOrder.length) {
    state.battleIndex += 1
    state.phase = 'battle_vote'
    state.phaseEndsAt = now + VOTE_MS
    return
  }
  computeShotList(state)
  state.phase = 'round_results'
  state.phaseEndsAt = null
}

export function advanceReveal(state: RoomState, now: number): void {
  requirePhase(state, 'battle_reveal')
  advanceRevealInternal(state, now)
  incrementRevision(state)
}

export function advanceFromRoundResults(
  state: RoomState,
  input: { now: number; rng: Rng; prompts?: readonly Prompt[] },
): void {
  requirePhase(state, 'round_results')
  if (state.round < ROUND_COUNT) {
    const nextRound = (state.round + 1) as RoundNumber
    const assignment = prepareRound(state, nextRound, input.rng, input.prompts)
    applyRoundSetup(state, nextRound, input.now, assignment)
  } else {
    state.phase = 'game_over'
    state.finishedAt = input.now
    state.phaseEndsAt = null
  }
  incrementRevision(state)
}

export function playAgain(state: RoomState, now: number): void {
  requirePhase(state, 'game_over')
  const connectedOrder = state.order.filter(id => state.players[id].connected)
  const active = new Set(connectedOrder)
  for (const id of state.order) {
    if (!active.has(id)) delete state.players[id]
  }
  state.order = connectedOrder
  compactPlayerColors(state)
  for (const id of state.order) {
    const player = state.players[id]
    player.score = 0
    player.totalVotes = 0
    player.battleWins = 0
    player.roundVotes = 0
    player.roundPoints = 0
  }
  state.phase = 'lobby'
  state.round = 0
  state.roundPrompts = []
  state.roundShotList = []
  state.allTiedShotList = false
  state.answers = {}
  state.battles = {}
  state.battleOrder = []
  state.battleIndex = 0
  state.phaseEndsAt = null
  state.startedAt = null
  state.finishedAt = null
  incrementRevision(state)
  void now
}

export function tick(state: RoomState, now: number): void {
  if (state.phaseEndsAt === null || now < state.phaseEndsAt) return
  switch (state.phase) {
    case 'answering':
      finishAnsweringInternal(state, now)
      incrementRevision(state)
      return
    case 'battle_vote':
      finishBattleInternal(state, now)
      incrementRevision(state)
      return
    case 'battle_reveal':
      advanceRevealInternal(state, now)
      incrementRevision(state)
  }
}

export function applyPlayerMessage(
  state: RoomState,
  userId: string,
  message: PlayerMessage,
  now: number,
  rng: Rng,
): void {
  void rng
  switch (message.type) {
    case 'submit_answer':
      submitAnswer(state, {
        userId,
        promptId: message.promptId,
        rawText: message.text,
        now,
      })
      return
    case 'vote':
      castVote(state, {
        userId,
        battleId: message.battleId,
        choice: message.choice,
        now,
      })
      return
    case 'hello':
      fail('invalid_message', 'Hello messages are handled by the room controller')
  }
}

export function getCurrentBattle(state: RoomState) {
  return currentBattle(state)
}

export function getPrompt(promptId: string) {
  return promptById(promptId)
}
