export type GameErrorCode =
  | 'room_full'
  | 'not_lobby'
  | 'not_enough_players'
  | 'too_many_players'
  | 'unknown_player'
  | 'host_cannot_play'
  | 'invalid_name'
  | 'invalid_avatar'
  | 'name_taken'
  | 'player_exists'
  | 'wrong_phase'
  | 'answer_locked'
  | 'invalid_answer'
  | 'prompt_not_assigned'
  | 'vote_not_allowed'
  | 'already_voted'
  | 'not_current_battle'
  | 'invalid_vote'
  | 'invalid_message'
  | 'prompt_configuration'

export class GameError extends Error {
  readonly code: GameErrorCode

  constructor(code: GameErrorCode, message: string = code) {
    super(message)
    this.name = 'GameError'
    this.code = code
  }
}

export function fail(code: GameErrorCode, message?: string): never {
  throw new GameError(code, message)
}
