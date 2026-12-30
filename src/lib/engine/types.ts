import type { DrinkAvatarId } from '../avatars'

export type Phase =
  | 'lobby'
  | 'answering'
  | 'battle_vote'
  | 'battle_reveal'
  | 'round_results'
  | 'game_over'

export type Tier = 1 | 2 | 3
export type RoundNumber = Tier
export type Side = 'A' | 'B'

export interface Prompt {
  id: string
  tier: Tier
  text: string
}

export interface Player {
  id: string
  name: string
  avatarId: DrinkAvatarId
  color: number
  joinedAt: number
  connected: boolean
  score: number
  totalVotes: number
  battleWins: number
  roundVotes: number
  roundPoints: number
}

export interface Answer {
  id: string
  battleId: string
  promptId: string
  authorId: string
  side: Side
  text: string
  submittedAt: number | null
  forfeit: boolean
  basePoints: number
  votes: number
  votePoints: number
  winBonus: number
}

export interface Battle {
  id: string
  round: RoundNumber
  promptId: string
  answerIds: Record<Side, string>
  authorIds: Record<Side, string>
  votes: Record<string, Side>
  revealed: boolean
  winner: Side | 'tie' | null
}

export interface RoomState {
  baseCode: string
  roomId: string
  hostId: string
  phase: Phase
  round: 0 | RoundNumber
  revision: number
  createdAt: number
  startedAt: number | null
  finishedAt: number | null
  players: Record<string, Player>
  order: string[]
  roundPrompts: string[]
  roundShotList: string[]
  allTiedShotList: boolean
  answers: Record<string, Answer>
  battles: Record<string, Battle>
  battleOrder: string[]
  battleIndex: number
  phaseEndsAt: number | null
}

export interface PublicPlayer {
  id: string
  name: string
  avatarId: DrinkAvatarId
  color: number
  connected: boolean
  score: number
  totalVotes: number
  battleWins: number
  roundVotes: number
  roundPoints: number
}

export interface PlayerView {
  revision: number
  hostNow: number
  selfId: string
  hostId: string
  phase: Phase
  round: number
  phaseEndsAt: number | null
  players: PublicPlayer[]
  you: PublicPlayer
  answering?: {
    prompts: Array<{
      promptId: string
      text: string
      submitted: boolean
      answerText: string | null
      forfeit: boolean
    }>
  }
  battleVote?: {
    battleId: string
    promptText: string
    index: number
    count: number
    options: Array<{
      side: Side
      text: string
      forfeit: boolean
      isYours: boolean
    }>
    canVote: boolean
    yourVote: Side | null
    votesCast: number
    eligibleVoters: number
  }
  battleReveal?: {
    battleId: string
    promptText: string
    index: number
    count: number
    winner: Side | 'tie'
    options: Array<{
      side: Side
      text: string
      authorName: string
      authorId: string
      votes: number
      votePoints: number
      winBonus: number
      isWinner: boolean
      isYours: boolean
      forfeit: boolean
    }>
    yourOutcome: 'won' | 'lost' | 'tied' | 'not_involved'
  }
  roundResults?: {
    round: number
    players: PublicPlayer[]
    shotList: string[]
    allTied: boolean
    youOnShotList: boolean
    nextLabel: 'Next round' | 'Final results'
  }
  gameOver?: {
    standings: PublicPlayer[]
    championId: string
    deadLastId: string
    youPlace: number
    isChampion: boolean
  }
}

export interface HostView {
  phase: Phase
  round: number
  phaseEndsAt: number | null
  hostNow: number
  revision: number
  players: PublicPlayer[]
  hostId: string
  baseCode: string
  roomId: string
  lobby?: {
    connectedCount: number
    canStart: boolean
  }
  answering?: {
    answersReceived: number
    answersTotal: number
  }
  battleVote?: {
    battleId: string
    promptText: string
    index: number
    count: number
    options: Array<{
      side: Side
      text: string
      forfeit: boolean
    }>
    votesCast: number
    eligibleVoters: number
  }
  battleReveal?: {
    battleId: string
    promptText: string
    index: number
    count: number
    winner: Side | 'tie'
    options: Array<{
      side: Side
      text: string
      authorName: string
      votes: number
      votePoints: number
      winBonus: number
      isWinner: boolean
      forfeit: boolean
    }>
  }
  roundResults?: {
    round: number
    players: PublicPlayer[]
    shotList: string[]
    allTied: boolean
    nextLabel: 'Next round' | 'Final results'
  }
  gameOver?: {
    standings: PublicPlayer[]
    championId: string
    deadLastId: string
  }
}

export type PlayerMessage =
  | { type: 'hello'; protocol: 1; name: string; avatarId?: DrinkAvatarId }
  | { type: 'submit_answer'; promptId: string; text: string }
  | { type: 'vote'; battleId: string; choice: Side }

export type Rng = () => number
