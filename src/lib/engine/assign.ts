import promptsData from '../../../data/prompts.json'
import { ANSWERS_PER_PLAYER } from './constants'
import { fail } from './game-errors'
import type { Answer, Battle, Prompt, RoomState, RoundNumber, Rng, Side } from './types'

export const PROMPTS = promptsData as Prompt[]

export function validatePromptPack(prompts: readonly Prompt[]): void {
  const ids = new Set<string>()
  const texts = new Set<string>()
  const counts = new Map<number, number>([[1, 0], [2, 0], [3, 0]])
  for (const value of prompts as readonly unknown[]) {
    if (!value || typeof value !== 'object') {
      fail('prompt_configuration', 'Every prompt must be an object')
    }
    const prompt = value as Partial<Prompt>
    if (
      typeof prompt.id !== 'string' ||
      !/^[a-z0-9]+$/.test(prompt.id) ||
      typeof prompt.text !== 'string' ||
      typeof prompt.tier !== 'number'
    ) {
      fail('prompt_configuration', 'Every prompt needs a lowercase ID, tier, and text')
    }
    if (ids.has(prompt.id) || texts.has(prompt.text)) {
      fail('prompt_configuration', 'Prompt IDs and text must be unique')
    }
    if (prompt.tier !== 1 && prompt.tier !== 2 && prompt.tier !== 3) {
      fail('prompt_configuration', 'Prompt has an invalid tier')
    }
    if ((prompt.text.match(/\{blank\}/g) ?? []).length !== 1 ||
        !prompt.text.replace('{blank}', '').trim()) {
      fail('prompt_configuration', `Prompt ${prompt.id} must contain exactly one blank`)
    }
    ids.add(prompt.id)
    texts.add(prompt.text)
    counts.set(prompt.tier, (counts.get(prompt.tier) ?? 0) + 1)
  }
  if ([1, 2, 3].some(tier => counts.get(tier) !== 100)) {
    fail('prompt_configuration', 'The prompt pack must contain 100 prompts per tier')
  }
}

function randomIndex(max: number, rng: Rng): number {
  const value = rng()
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    fail('prompt_configuration', 'Rng must return a number in [0, 1)')
  }
  return Math.floor(value * max)
}

export function shuffle<T>(values: readonly T[], rng: Rng): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1, rng)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function createRoundAssignments(
  state: RoomState,
  round: RoundNumber,
  rng: Rng,
  prompts: readonly Prompt[] = PROMPTS,
): {
  roundPrompts: string[]
  answers: Record<string, Answer>
  battles: Record<string, Battle>
  battleOrder: string[]
} {
  const available = prompts.filter(prompt => prompt.tier === round)
  if (available.length < state.order.length) {
    fail('prompt_configuration', `Tier ${round} does not have enough prompts`)
  }

  const selected = shuffle(available, rng).slice(0, state.order.length)
  const shuffledPlayers = shuffle(state.order, rng)
  const answers: Record<string, Answer> = {}
  const battles: Record<string, Battle> = {}

  for (let edgeIndex = 0; edgeIndex < shuffledPlayers.length; edgeIndex += 1) {
    const battleId = `r${round}-b${edgeIndex}`
    const prompt = selected[edgeIndex]
    const first = shuffledPlayers[edgeIndex]
    const second = shuffledPlayers[(edgeIndex + 1) % shuffledPlayers.length]
    const sideA: Side = randomIndex(2, rng) === 0 ? 'A' : 'B'
    const authorIds = sideA === 'A'
      ? { A: first, B: second }
      : { A: second, B: first }
    const answerIds = { A: `${battleId}:A`, B: `${battleId}:B` }

    battles[battleId] = {
      id: battleId,
      round,
      promptId: prompt.id,
      answerIds,
      authorIds,
      votes: {},
      revealed: false,
      winner: null,
    }

    for (const side of ['A', 'B'] as const) {
      const id = answerIds[side]
      answers[id] = {
        id,
        battleId,
        promptId: prompt.id,
        authorId: authorIds[side],
        side,
        text: '',
        submittedAt: null,
        forfeit: false,
        basePoints: 0,
        votes: 0,
        votePoints: 0,
        winBonus: 0,
      }
    }
  }

  const battleOrder = shuffle(Object.keys(battles), rng)
  if (Object.keys(answers).length !== state.order.length * ANSWERS_PER_PLAYER) {
    fail('prompt_configuration', 'Assignment did not create two answers per player')
  }

  return {
    roundPrompts: selected.map(prompt => prompt.id),
    answers,
    battles,
    battleOrder,
  }
}

export function promptById(promptId: string, prompts: readonly Prompt[] = PROMPTS): Prompt {
  const prompt = prompts.find(candidate => candidate.id === promptId)
  if (!prompt) fail('prompt_configuration', `Unknown prompt ${promptId}`)
  return prompt
}

validatePromptPack(PROMPTS)
