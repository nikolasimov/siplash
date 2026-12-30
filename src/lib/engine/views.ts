import { MIN_PLAYERS, ROUND_COUNT } from './constants'
import { getCurrentBattle, getPrompt } from './engine'
import { fail } from './game-errors'
import type {
  HostView,
  Player,
  PlayerView,
  PublicPlayer,
  RoomState,
} from './types'

function rankedPlayers(state: RoomState): Player[] {
  const joinIndex = new Map(state.order.map((id, index) => [id, index]))
  return state.order
    .map(id => state.players[id])
    .filter((player): player is Player => Boolean(player))
    .sort((a, b) =>
      b.score - a.score ||
      b.totalVotes - a.totalVotes ||
      b.battleWins - a.battleWins ||
      (joinIndex.get(a.id) ?? 0) - (joinIndex.get(b.id) ?? 0) ||
      a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'en'),
    )
}

function toPublicPlayer(player: Player): PublicPlayer {
  return {
    id: player.id,
    name: player.name,
    avatarId: player.avatarId,
    color: player.color,
    connected: player.connected,
    score: player.score,
    totalVotes: player.totalVotes,
    battleWins: player.battleWins,
    roundVotes: player.roundVotes,
    roundPoints: player.roundPoints,
  }
}

function playersForView(state: RoomState): PublicPlayer[] {
  const ordered = state.phase === 'lobby'
    ? state.order.map(id => state.players[id]).filter((player): player is Player => Boolean(player))
    : rankedPlayers(state)
  return ordered.map(toPublicPlayer)
}

function getCurrentIndex(state: RoomState): number {
  return state.battleIndex + 1
}

function answerText(state: RoomState, answerId: string): string {
  const answer = state.answers[answerId]
  return answer.forfeit ? 'No answer submitted' : answer.text
}

export function toPlayerView(state: RoomState, selfId: string, hostNow: number): PlayerView {
  const self = state.players[selfId]
  if (!self) fail('unknown_player')
  const view: PlayerView = {
    revision: state.revision,
    hostNow,
    selfId,
    hostId: state.hostId,
    phase: state.phase,
    round: state.round,
    phaseEndsAt: state.phaseEndsAt,
    players: playersForView(state),
    you: toPublicPlayer(self),
  }

  if (state.phase === 'answering') {
    view.answering = {
      prompts: Object.values(state.answers)
        .filter(answer => answer.authorId === selfId)
        .map(answer => ({
          promptId: answer.promptId,
          text: getPrompt(answer.promptId).text,
          submitted: answer.submittedAt !== null,
          answerText: answer.submittedAt === null ? null : answer.text,
          forfeit: answer.forfeit,
        })),
    }
  } else if (state.phase === 'battle_vote') {
    const battle = getCurrentBattle(state)
    const yourVote = battle.votes[selfId] ?? null
    view.battleVote = {
      battleId: battle.id,
      promptText: getPrompt(battle.promptId).text,
      index: getCurrentIndex(state),
      count: state.battleOrder.length,
      options: (['A', 'B'] as const).map(side => {
        const answer = state.answers[battle.answerIds[side]]
        return {
          side,
          text: answerText(state, answer.id),
          forfeit: answer.forfeit,
          isYours: answer.authorId === selfId,
        }
      }),
      canVote: selfId !== battle.authorIds.A &&
        selfId !== battle.authorIds.B &&
        yourVote === null,
      yourVote,
      votesCast: Object.keys(battle.votes).length,
      eligibleVoters: state.order.filter(id =>
        id !== battle.authorIds.A && id !== battle.authorIds.B,
      ).length,
    }
  } else if (state.phase === 'battle_reveal') {
    const battle = getCurrentBattle(state)
    const options = (['A', 'B'] as const).map(side => {
      const answer = state.answers[battle.answerIds[side]]
      const author = state.players[answer.authorId]
      return {
        side,
        text: answerText(state, answer.id),
        authorName: author.name,
        authorId: author.id,
        votes: answer.votes,
        votePoints: answer.votePoints,
        winBonus: answer.winBonus,
        isWinner: battle.winner === side,
        isYours: answer.authorId === selfId,
        forfeit: answer.forfeit,
      }
    })
    let yourOutcome: NonNullable<PlayerView['battleReveal']>['yourOutcome'] = 'not_involved'
    const ownOption = options.find(option => option.isYours)
    if (ownOption) {
      yourOutcome = battle.winner === 'tie'
        ? 'tied'
        : battle.winner === ownOption.side ? 'won' : 'lost'
    }
    view.battleReveal = {
      battleId: battle.id,
      promptText: getPrompt(battle.promptId).text,
      index: getCurrentIndex(state),
      count: state.battleOrder.length,
      winner: battle.winner ?? 'tie',
      options,
      yourOutcome,
    }
  } else if (state.phase === 'round_results') {
    view.roundResults = {
      round: state.round,
      players: rankedPlayers(state).map(toPublicPlayer),
      shotList: [...state.roundShotList],
      allTied: state.allTiedShotList,
      youOnShotList: state.roundShotList.includes(selfId),
      nextLabel: state.round < ROUND_COUNT ? 'Next round' : 'Final results',
    }
  } else if (state.phase === 'game_over') {
    const standings = rankedPlayers(state).map(toPublicPlayer)
    view.gameOver = {
      standings,
      championId: standings[0]?.id ?? '',
      deadLastId: standings[standings.length - 1]?.id ?? '',
      youPlace: standings.findIndex(player => player.id === selfId) + 1,
      isChampion: standings[0]?.id === selfId,
    }
  }

  return view
}

export function toHostView(state: RoomState, hostNow: number): HostView {
  const view: HostView = {
    phase: state.phase,
    round: state.round,
    phaseEndsAt: state.phaseEndsAt,
    hostNow,
    revision: state.revision,
    players: playersForView(state),
    hostId: state.hostId,
    baseCode: state.baseCode,
    roomId: state.roomId,
  }

  if (state.phase === 'lobby') {
    const connectedCount = state.order.filter(id => state.players[id]?.connected).length
    view.lobby = {
      connectedCount,
      canStart: connectedCount >= MIN_PLAYERS && connectedCount <= 8,
    }
  } else if (state.phase === 'answering') {
    view.answering = {
      answersReceived: Object.values(state.answers)
        .filter(answer => answer.submittedAt !== null).length,
      answersTotal: Object.keys(state.answers).length,
    }
  } else if (state.phase === 'battle_vote') {
    const battle = getCurrentBattle(state)
    view.battleVote = {
      battleId: battle.id,
      promptText: getPrompt(battle.promptId).text,
      index: getCurrentIndex(state),
      count: state.battleOrder.length,
      options: (['A', 'B'] as const).map(side => {
        const answer = state.answers[battle.answerIds[side]]
        return {
          side,
          text: answerText(state, answer.id),
          forfeit: answer.forfeit,
        }
      }),
      votesCast: Object.keys(battle.votes).length,
      eligibleVoters: state.order.filter(id =>
        id !== battle.authorIds.A && id !== battle.authorIds.B,
      ).length,
    }
  } else if (state.phase === 'battle_reveal') {
    const battle = getCurrentBattle(state)
    view.battleReveal = {
      battleId: battle.id,
      promptText: getPrompt(battle.promptId).text,
      index: getCurrentIndex(state),
      count: state.battleOrder.length,
      winner: battle.winner ?? 'tie',
      options: (['A', 'B'] as const).map(side => {
        const answer = state.answers[battle.answerIds[side]]
        return {
          side,
          text: answerText(state, answer.id),
          authorName: state.players[answer.authorId].name,
          votes: answer.votes,
          votePoints: answer.votePoints,
          winBonus: answer.winBonus,
          isWinner: battle.winner === side,
          forfeit: answer.forfeit,
        }
      }),
    }
  } else if (state.phase === 'round_results') {
    view.roundResults = {
      round: state.round,
      players: rankedPlayers(state).map(toPublicPlayer),
      shotList: [...state.roundShotList],
      allTied: state.allTiedShotList,
      nextLabel: state.round < ROUND_COUNT ? 'Next round' : 'Final results',
    }
  } else if (state.phase === 'game_over') {
    const standings = rankedPlayers(state).map(toPublicPlayer)
    view.gameOver = {
      standings,
      championId: standings[0]?.id ?? '',
      deadLastId: standings[standings.length - 1]?.id ?? '',
    }
  }

  return view
}
