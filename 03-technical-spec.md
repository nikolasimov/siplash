# Siplash technical specification

This is the implementation contract. The game engine is pure TypeScript that runs in the
host browser. There is no server process to share state with.

## 1. Tooling and file layout

Use:

- Next.js 16.5.3 with App Router and TypeScript strict mode.
- React 19.
- Node.js 22+.
- `trystero@0.27.0`.
- `zod` for validating messages and input.
- `qrcode.react` for the lobby QR.
- Tailwind CSS 4 or plain CSS. Do not introduce a heavy UI kit.
- Vitest for engine tests.

Suggested layout:

```
app/
  layout.tsx
  page.tsx                  # landing
  host/page.tsx             # host stage; no room in path
  join/page.tsx             # player; reads ?room=
  globals.css
components/
  host/...
  player/...
  ui/...
src/
  lib/
    engine/
      types.ts
      constants.ts
      engine.ts             # mutations / transitions
      assign.ts             # cycle pairing + prompt selection
      views.ts              # toHostView / toPlayerView
      game-errors.ts
      engine.test.ts
    host/
      HostSession.ts        # authoritative controller + Trystero wiring
      useHostSession.ts
    player/
      usePlayerRoom.ts
    transport/
      protocol.ts           # message union + zod schemas
      trystero.ts           # room setup helpers
    prompts.ts
    validation.ts
data/
  prompts.json
```

There must be no `app/api/**`, no server actions, no route handlers, no middleware that
needs a server, and no database client dependency.

`app/host/page.tsx` and `app/join/page.tsx` must be client components (or thin wrappers
around client components). The host page uses a generated room code, not a dynamic route.
The join page must wrap `useSearchParams()` in `<Suspense>`.

## 2. Domain types

These are the canonical shapes. Add runtime validation at the boundaries only; internal
state is trusted.

```ts
export type Phase =
  | 'lobby'
  | 'answering'
  | 'battle_vote'
  | 'battle_reveal'
  | 'round_results'
  | 'game_over'

export type Tier = 1 | 2 | 3
export type Side = 'A' | 'B'

export interface Prompt {
  id: string
  tier: Tier
  text: string // exactly one '{blank}' token
}

export interface Player {
  id: string                 // Trystero userId
  name: string
  color: number              // 0..7
  joinedAt: number
  connected: boolean
  score: number              // cumulative official points
  totalVotes: number         // cumulative votes received
  battleWins: number         // cumulative outright battle wins
  roundVotes: number         // reset at each round start
  roundPoints: number        // reset at each round start
}

export interface Answer {
  id: string                 // `${battleId}:${side}`
  battleId: string
  promptId: string
  authorId: string
  side: Side
  text: string               // normalized; '' for forfeit
  submittedAt: number | null
  forfeit: boolean
  basePoints: number         // 100 or 0
  votes: number
  votePoints: number
  winBonus: number
}

export interface Battle {
  id: string                 // `r1-b0`, stable for the round
  round: 1 | 2 | 3
  promptId: string
  answerIds: Record<Side, string>
  authorIds: Record<Side, string>
  votes: Record<string, Side> // voter userId -> side; never sent before reveal
  revealed: boolean
  winner: Side | 'tie' | null
}

export interface RoomState {
  baseCode: string
  roomId: string
  hostId: string
  phase: Phase
  round: 0 | 1 | 2 | 3
  revision: number
  createdAt: number
  startedAt: number | null
  finishedAt: number | null

  players: Record<string, Player>
  order: string[]            // join order, used for colors and tie-breaks

  roundPrompts: string[]     // prompt IDs selected for the current/last round
  roundShotList: string[]    // user IDs; empty when suppressed
  allTiedShotList: boolean

  answers: Record<string, Answer>
  battles: Record<string, Battle>
  battleOrder: string[]      // shuffled battle IDs
  battleIndex: number        // 0-based; valid in battle phases

  phaseEndsAt: number | null // epoch ms; null for lobby, results, game over
}
```

`revision` increments once for every semantic mutation. Do not increment it for
presentation-only or presence-cache recomputation that does not change the state.

`allTiedShotList` is true only when every player has the same round vote count. The
engine still leaves `roundShotList` empty in that case.

## 3. Constants

```ts
export const ROUND_COUNT = 3
export const MIN_PLAYERS = 3
export const MAX_PLAYERS = 8
export const ANSWERS_PER_PLAYER = 2
export const ANSWER_MS = 90_000
export const VOTE_MS = 20_000
export const REVEAL_MS = 6_000
export const BASE_ANSWER_POINTS = 100
export const VOTE_POINTS = 100
export const BATTLE_WIN_BONUS = 200
export const ANSWER_MAX_CHARS = 120
export const NAME_MIN_CHARS = 2
export const NAME_MAX_CHARS = 20
export const PLAYER_COLORS = [
  '#C6FF3D', '#FF6B6B', '#5CE1FF', '#FFD93D',
  '#B37CFF', '#62F39A', '#FF9F43', '#F472B6',
] as const
```

Timers are defaults, not configurable in v1. `ROUND_COUNT` is 3. A test may use fake
time; do not add a hidden "fast mode" in production.

## 4. Engine contract

The engine is synchronous. Functions mutate the passed `RoomState` and return it. They
increment `revision` exactly once per semantic change. A failed validation throws
`GameError` and leaves state untouched.

```ts
type Rng = () => number // [0, 1)

createLobbyState(input: {
  baseCode: string
  roomId: string
  hostId: string
  now: number
}): RoomState

addPlayer(state, input: {
  userId: string
  name: string
  now: number
}): Player

setConnected(state, userId: string, connected: boolean): void

startGame(state, input: { now: number; rng: Rng }): void
submitAnswer(state, input: {
  userId: string
  promptId: string
  rawText: string
  now: number
}): void
finishAnswering(state, now: number): void
castVote(state, input: {
  userId: string
  battleId: string
  choice: Side
  now: number
}): void
finishBattle(state, now: number): void
advanceReveal(state, now: number): void
advanceFromRoundResults(state, input: { now: number; rng: Rng }): void
playAgain(state, now: number): void
tick(state, now: number): void
```

Also provide a pure helper:

```ts
applyPlayerMessage(
  state,
  userId,
  message: PlayerMessage,
  now: number,
  rng: Rng,
): void
```

and a `HostController` that owns the Trystero room, calls these functions, and sends
views. Host-only controls must not be callable from a player message.

### Errors

```ts
class GameError extends Error {
  code: GameErrorCode
}
```

Use stable codes such as:

- `room_full`
- `not_lobby`
- `not_enough_players`
- `too_many_players`
- `unknown_player`
- `host_cannot_play`
- `invalid_name`
- `name_taken`
- `wrong_phase`
- `answer_locked`
- `invalid_answer`
- `prompt_not_assigned`
- `vote_not_allowed`
- `already_voted`
- `not_current_battle`

Host UI code can show a toast, but these should be unreachable through normal UI paths.
Player action failures are sent to that player as `{ type: 'action_error' }` and are also
ignored for state.

## 5. Invariants

Tests should enforce these:

1. A player has exactly 2 prompt assignments in a round and no duplicates.
2. Every battle has exactly 2 answer slots with two distinct authors.
3. Each selected prompt appears in exactly one battle.
4. Each player appears in exactly 2 battles in a round.
5. A player is never an eligible voter in a battle containing any of their answers.
6. Each player can cast at most one vote per battle.
7. Answers from other players are not present in their `PlayerView` before reveal.
8. Vote tallies and individual vote choices are not present in any pre-reveal view.
9. No negative scores; no score changes outside the specified transitions.
10. `phaseEndsAt` is non-null exactly for `answering`, `battle_vote`, and
    `battle_reveal`.
11. Every phase transition bumps `revision` exactly appropriately and never awaits I/O.
12. No action can move phases backwards or skip phases except the explicit host controls.
13. `game_over` is reachable only after round 3's round results are acknowledged.

## 6. Assignment and round setup

### 6.1 Prompt bank selection

For round `r` (1, 2, or 3), choose from tier `r`:

1. Filter `prompts` by tier.
2. Shuffle a copy with a Fisher–Yates using the injected `rng`.
3. Take `P` prompts, where `P` is the number of active players.
4. If fewer than `P` exist, throw a configuration error. The shipped bank has 20 per tier
   and `P <= 8`.

Store the selected prompt IDs in `roundPrompts`. Do not select a prompt twice in the
game. Because the tiers are disjoint, this is satisfied by construction. If a future
content pack puts a prompt in multiple tiers, enforce a `usedPromptIds` set instead.

### 6.2 Cycle pairing

```ts
const shuffledPlayers = shuffle(order, rng)
const edges = shuffledPlayers.map((_, i) => [
  shuffledPlayers[i],
  shuffledPlayers[(i + 1) % shuffledPlayers.length],
])
```

There are exactly `P` edges. Assign one selected prompt to each edge. For each edge,
randomly choose which author is side A. Create:

```
battle.id = `r${round}-b${edgeIndex}`
answerA.id = `${battle.id}:A`
answerB.id = `${battle.id}:B`
```

Then shuffle the battle IDs into `battleOrder`. The battle ID suffix is stable even when
the order is shuffled. The host sends battle IDs to players; the player never needs to
know the edge number.

Each player's two prompt cards are the two prompts on the two edges incident to them.
Store the answers keyed by answer ID. The player's cards are derived by finding answers
whose `authorId` is them and whose `battleId` belongs to the current round.

### 6.3 Start of a round

1. Increment/reset the round number.
2. Reset every player's `roundVotes` and `roundPoints` to 0.
3. Clear per-round `answers`, `battles`, `battleOrder`, `battleIndex = 0`.
4. Select prompts and create battles, answer slots, and answer-to-author mapping.
5. Set `roundShotList = []`, `allTiedShotList = false`.
6. Set phase `answering`, `phaseEndsAt = now + ANSWER_MS`.
7. Bump revision.

For `round 1`, `startGame` also:

- removes disconnected players from the lobby roster (and their scores, which are zero);
- requires 3–8 connected players;
- resets scores anyway;
- sets `startedAt`.

For rounds 2 and 3, the roster is unchanged. Players who disconnected remain in the game
and can receive forfeits/timeouts; they can reconnect later.

## 7. Phase transitions

### 7.1 Answering

`submitAnswer`:

1. Require phase `answering`.
2. Find an answer where `authorId === userId`, `promptId === message.promptId`, and the
   battle is in this round. If none, throw `prompt_not_assigned`.
3. Reject if `submittedAt !== null` (`answer_locked`).
4. Normalize the text:
   - trim;
   - replace control characters and newlines with spaces;
   - collapse runs of whitespace to a single space.
5. Require 1–120 Unicode code points. Reject otherwise (`invalid_answer`).
6. Set `text`, `submittedAt = now`, `forfeit = false`.
7. If every answer in the round now has `submittedAt !== null`, immediately call
   `finishAnswering`.
8. Bump revision once for the successful change. If the phase also transitions, the
   transition is part of the same revision bump.

`finishAnswering` (called by `tick`, by the host's **Finish answering now**, or
automatically when all answers are in):

1. Require phase `answering`.
2. For each answer without a submission:
   - `forfeit = true`
   - `text = ''`
3. For each answer with a submission, add `basePoints = 100` to:
   - `answer.basePoints`
   - `player.roundPoints`
   - `player.score`

   For forfeits, base points stay 0.
4. Set phase `battle_vote`, `battleIndex = 0`, `phaseEndsAt = now + VOTE_MS`.
5. Bump revision.

Important: `finishAnswering` must be idempotent only in the sense that a second call is
rejected because the phase is no longer `answering`. Never award base points twice.

### 7.2 Battle vote

The current battle is `battles[battleOrder[battleIndex]]`.

`castVote`:

1. Require phase `battle_vote`.
2. Require `battleId === currentBattle.id`; otherwise `not_current_battle`.
3. Require the voter is a player and is not one of the two authors; otherwise
   `vote_not_allowed`.
4. Require the voter has no entry in `battle.votes`; otherwise `already_voted`.
5. Require choice is exactly `"A"` or `"B"`; otherwise `invalid_vote`.
6. Store `battle.votes[userId] = choice`.
7. Eligible voters are all players except the two authors.
8. If every eligible voter has a vote, immediately call `finishBattle`.
9. Bump revision.

A disconnected eligible voter is still eligible, so a disconnected player can hold up
early finish until the timer. That is intentional: do not close voting based on flaky
presence. The host can see the countdown and knows the timeout will close it.

`finishBattle`:

1. Require phase `battle_vote`.
2. Compute `countA` / `countB`.
3. For each answer:
   - `votes = count[side]`
   - `votePoints = votes * 100`
   - add `votePoints` to the author's `score`, `roundPoints`, and `totalVotes`
4. If `countA > countB`: winner A, winner answer `winBonus = 200`, add 200 to winner's
   author `score` and `roundPoints`, increment `battleWins`.
5. If `countB > countA`: symmetric.
6. Otherwise `winner = 'tie'`, both `winBonus = 0`.
7. Mark `battle.revealed = true`.
8. Set phase `battle_reveal`, `phaseEndsAt = now + REVEAL_MS`.
9. Bump revision.

Never add `basePoints` here; they were added in `finishAnswering`. Vote and win points are
the only points added at battle close.

The battle reveal view must use these stored results. Do not recompute from current
votes.

### 7.3 Reveal

`advanceReveal` (called by `tick` or host **Next**):

1. Require phase `battle_reveal`.
2. If `battleIndex + 1 < battleOrder.length`:
   - increment `battleIndex`
   - set phase `battle_vote`
   - `phaseEndsAt = now + VOTE_MS`
3. Else:
   - compute the round shot list;
   - set phase `round_results`;
   - `phaseEndsAt = null`.
4. Bump revision.

Shot list computation:

```ts
const counts = players.map(p => p.roundVotes)
const min = Math.min(...counts)
const lowest = players.filter(p => p.roundVotes === min)
if (lowest.length === players.length) {
  roundShotList = []
  allTiedShotList = true
} else {
  roundShotList = lowest.map(p => p.id)
  allTiedShotList = false
}
```

If there are no players (should not happen), treat as empty and not all-tied.

### 7.4 Round results

`advanceFromRoundResults`:

1. Require phase `round_results`.
2. If `round < 3`:
   - `round += 1`
   - run round setup for the new round
   - set phase `answering`, deadline `now + ANSWER_MS`
3. Else:
   - set phase `game_over`
   - `finishedAt = now`
   - `phaseEndsAt = null`
4. Bump revision.

The host button label is "Next round" before round 3 and "Final results" after round 3.

### 7.5 Game over and rematch

`playAgain`:

1. Require phase `game_over`.
2. Remove every player whose `connected` is false. Also remove them from `order`.
3. Reset every remaining player's:
   - `score`, `totalVotes`, `battleWins`, `roundVotes`, `roundPoints` to 0.
4. Clear answers, battles, battleOrder, battleIndex, roundShotList, allTiedShotList,
   roundPrompts.
5. Set `phase = 'lobby'`, `round = 0`, `phaseEndsAt = null`, `finishedAt = null`,
   `startedAt = null`.
6. Keep player names, colors, joinedAt, and connection state.
7. Bump revision.

If fewer than 3 connected players remain, the host simply waits in the lobby.

`startGame` after a rematch uses the same rules as the first game. Disconnected players
are pruned at start. New users can join in the lobby.

### 7.6 Tick

`tick(state, now)` is the automatic transition clock:

```ts
if (!state.phaseEndsAt || now < state.phaseEndsAt) return

switch (state.phase) {
  case 'answering':
    finishAnswering(state, now)
    break
  case 'battle_vote':
    finishBattle(state, now)
    break
  case 'battle_reveal':
    advanceReveal(state, now)
    break
  default:
    break
}
```

Rules:

- Transitions move one phase at a time. Do not "catch up" across multiple phases in a
  single tick; a sleeping/backgrounded host should pause rather than auto-advance through
  a round unseen.
- New deadlines are computed from the `now` passed to the transition. If the host wakes
  late, the next phase still gets its full duration.
- Call `tick` on an interval (500–1000 ms) and at the start of handling user/host events.
  After a tick that changes state, publish new views.

## 8. Scoring summary (engine form)

At answer close:

- each non-forfeit answer: +100 to author

At battle close:

- each vote: +100 to that answer's author
- strict majority: +200 to that answer's author
- tie: no bonus

End-of-round:

- `player.roundVotes` is the sum of votes on their two answers.
- Shot List uses `roundVotes`, not round points or total score.

End-of-game:

- total points, then total votes, then battle wins, then join order, then name.

## 9. Views

Do not send the full `RoomState` to any player. Build view objects explicitly. This is
the security boundary for hidden information.

### 9.1 Common public player shape

```ts
export interface PublicPlayer {
  id: string
  name: string
  color: number
  connected: boolean
  score: number
  totalVotes: number
  battleWins: number
  roundVotes: number
  roundPoints: number
}
```

Sort public lists for the UI as needed; do not rely on object key order.

### 9.2 Player view

```ts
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
    index: number              // 1-based
    count: number
    options: Array<{
      side: 'A' | 'B'
      text: string             // 'No answer submitted' for forfeit
      forfeit: boolean
      isYours: boolean
    }>
    canVote: boolean
    yourVote: 'A' | 'B' | null
    votesCast: number
    eligibleVoters: number
  }

  battleReveal?: {
    battleId: string
    promptText: string
    index: number
    count: number
    winner: 'A' | 'B' | 'tie'
    options: Array<{
      side: 'A' | 'B'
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
    players: PublicPlayer[]    // sorted by total score for display; shot list uses roundVotes
    shotList: string[]
    allTied: boolean
    youOnShotList: boolean
    nextLabel: 'Next round' | 'Final results'
  }

  gameOver?: {
    standings: PublicPlayer[]  // final sorted
    championId: string
    deadLastId: string
    youPlace: number
    isChampion: boolean
  }
}
```

Only include the conditional field(s) for the current phase. Do not include future
battles. Do not include `battle.votes`. Do not include other players' prompt IDs or answer
texts during answering.

`isYours` on a battle option is safe: a player knows their own answer. It is used only for
their local highlight. The host view uses a different type.

`yourOutcome`:

- `not_involved` if the player is not an author;
- `won` if their answer is the strict winner;
- `tied` if the player's answer is in a tie;
- `lost` otherwise.

If a player authored both answers in one battle, that is impossible by construction.

### 9.3 Host view

The host needs a stage-safe view. Do **not** render directly from `RoomState`; build:

```ts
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
      side: 'A' | 'B'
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
    winner: 'A' | 'B' | 'tie'
    options: Array<{
      side: 'A' | 'B'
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
```

During `answering`, `HostView` must not contain prompt or answer text. During
`battle_vote`, it must not contain author IDs/names, vote tallies, or individual votes.

The UI builds the invite URL from `window.location.origin` and `HostView.roomId`; do not
put a potentially stale origin into the engine state.

The host UI also needs local controls and derived progress. It may compute those from
`RoomState` without displaying hidden text. Keep all privacy-sensitive rendering in the
view projection.

### 9.4 Rendering prompts

Prompt text contains exactly one literal token `{blank}`. Split on it and render a styled
blank in place. Never use `dangerouslySetInnerHTML`. Keep the answer as a separate string
in cards so it can be shown without injecting it into the prompt sentence.

A player's card can preview the completed sentence as plain text derived from the prompt
pieces and the answer, but the canonical voting card is:

1. prompt with the blank visible;
2. Answer A card;
3. Answer B card.

## 10. Trystero integration

Import the room factory and role plugin once:

```ts
import { joinRoom, roles } from 'trystero'
```

### 10.1 App ID and room setup

Use one module-level public app ID:

```ts
export const APP_ID =
  process.env.NEXT_PUBLIC_TRYSTERO_APP_ID ?? 'siplash.local'
```

Set it to the production host, e.g. `siplash.vercel.app`, in Vercel's build environment
before sharing invites. It is public.

Host:

```ts
const room = joinRoom(
  {
    appId: APP_ID,
    use: [roles({ selfAsAdmin: true })],
    maxUsers: 9,
  },
  baseCode,
)

const self = await room.getSelf()
// self.roomId === `${baseCode}~${self.userId}`
const hostId = self.userId
```

Player:

```ts
const room = joinRoom(
  {
    appId: APP_ID,
    use: [roles()],
    maxUsers: 9,
  },
  roomIdFromInvite,
)

const self = await room.getSelf()
const hostId = parseHostId(roomIdFromInvite) // e.g. roomId.slice(roomId.lastIndexOf('~') + 1)
```

`parseHostId` must validate that the room ID has the `base~userId` form and that the
suffix looks like a 22-character Trystero user ID. Do not split on a `~` that could occur
in the base code: generate the base code from a safe alphabet and split on the final
separator.

The host must reject a player hello with `userId === hostId` (`host_cannot_play`), since
the same browser profile shares its Trystero identity across tabs.

### 10.2 Actions

Use two actions:

```ts
const hostAction = room.makeAction<HostMessage>('host', {
  roles: ['admin'],
})
const playerAction = room.makeAction<PlayerMessage>('player')
```

`hostAction` is intentionally admin-only. The host can send; players cannot produce a
message that other players accept. Players still listen to it.

Messages:

```ts
export type HostMessage =
  | {
      type: 'snapshot'
      revision: number
      hostNow: number
      view: PlayerView
    }
  | {
      type: 'rejected'
      code: 'room_full' | 'in_progress' | 'name_invalid' | 'name_taken'
        | 'protocol' | 'host_cannot_play' | 'not_host'
      message: string
    }
  | {
      type: 'action_error'
      code: string
      message: string
    }

export type PlayerMessage =
  | { type: 'hello'; protocol: 1; name: string }
  | { type: 'submit_answer'; promptId: string; text: string }
  | { type: 'vote'; battleId: string; choice: 'A' | 'B' }
```

Use zod schemas for every incoming player message. Use limits:

- `name`: at most 80 input characters before normalization; normalized 2–20.
- `text`: at most 240 input characters; normalized 1–120.
- `promptId` / `battleId`: 1–80 printable characters.
- Reject non-string fields and extra fields where practical.

Host sends each snapshot with an explicit target:

```ts
await hostAction.send(message, { target: playerId })
```

Never omit `target` for game state. A broadcast snapshot is a privacy bug.

Player sends actions to the host:

```ts
await playerAction.send(message, { target: hostId })
```

The host receives the context's verified `userId`, never trusts an ID supplied inside the
payload, and validates the message.

### 10.3 Hello and join flow

Host:

1. On `joinRoom` and `getSelf`, create the actions and attach listeners before showing
   the lobby as ready.
2. Track connected Trystero users through `onUserJoin`/`onUserLeave` and `getUsers()`.
3. On `playerAction.onMessage((message, { userId }) => ...)`:
   - if `message.type === 'hello'`:
     - if `userId === hostId`: reject `host_cannot_play`.
     - if protocol !== 1: reject `protocol`.
     - if known player: set connected true, send the current snapshot.
     - else if phase !== 'lobby': reject `in_progress`.
     - else validate name; duplicate -> reject `name_taken`; add player; send snapshot.
   - else: require a known player and delegate to the engine.
4. Sending a rejection is best-effort; a disconnected/invalid peer may not receive it.

Player:

1. After entering a name and joining the room, start a 1.5-second hello retry until the
   first snapshot or a terminal rejection.
2. On `onUserJoin` for the host, also send hello immediately.
3. Stop retrying after a snapshot. For `name_taken`/`name_invalid`, show the name form and
   let the user retry. For `in_progress`/`room_full`, show a terminal message with a
   "Try again" action.
4. If the player's tab is hidden and then visible, send hello again to resync; this is
   harmless for a known player.

The host's `onUserJoin` can proactively send a snapshot to a known player, but unknown
users must send hello with a name first. Do not infer a name from Trystero.

### 10.4 Presence

- Host tracks `connected` for each player.
- `onUserLeave` marks false and bumps revision so the host stage updates. Do not remove
  in-game players.
- A new Trystero user who has not been accepted is not a player. The host can ignore them
  apart from capacity.
- On Start and on Play again, prune disconnected players from the managed roster.
- Player's `connected` in public data is for UI. It is not used for vote eligibility or
  score.

### 10.5 Role check and parsing

- Host invitation must include the complete `roomId` from `getSelf()`.
- Player must join with that complete ID and `roles()`.
- Player must target the host suffix from the room ID. The `host` action is role-gated, so
  an unauthorized sender is rejected by Trystero peers even if they find the action name.
- Player should additionally ignore `host` messages whose context `userId` is not the
  host ID.
- Host's own `getSelf().userId` is the host ID; it should match the room ID suffix.

## 11. Host controller and React wiring

Create one `HostSession` class (or equivalent object) per host page. It:

1. Generates a base code.
2. Joins the Trystero room with `roles({ selfAsAdmin: true })`.
3. Gets self, computes `roomId` and `hostId`.
4. Creates the engine state and actions.
5. Subscribes to player messages and presence.
6. Runs the tick interval.
7. Publishes a `PlayerView` to each connected accepted player when state changes/relevant
   players reconnect.
8. Exposes host controls and a snapshot of `HostView` for React.

Suggested behavior:

```ts
class HostSession {
  state: RoomState
  private room: Room
  private hostAction: Action<HostMessage>
  private playerAction: Action<PlayerMessage>

  async connect(baseCode: string): Promise<void> {}
  startGame(): void {}
  finishAnsweringNow(): void {}
  skipReveal(): void {}
  advanceRound(): void {}
  playAgain(): void {}
  endRoom(): Promise<void> {}
  private handlePlayerMessage(userId: string, message: PlayerMessage): void {}
  private publish(): Promise<void> {}
  private tick(): void {}
}
```

Requirements:

- Mutations are synchronous. Do not `await` while modifying state.
- After a successful mutation, update React via `useSyncExternalStore` or a subscribed
  `useState`; do not rely on stale closures inside event listeners.
- The listener callbacks must call the latest session instance via a ref or subscribe to
  the controller; never capture an initial `state` value in a closure.
- Increment a local revision listener after every engine change, then call `publish()`.
- `publish()` sends the current `toPlayerView` to `connected` accepted players and
  catches individual send failures. A failed send because a player just left must not
  crash the host.
- The host's own UI must use `toHostView(state)`, not full state, to prevent accidental
  leaks of hidden text.
- On unmount, clear the interval, remove listeners, and `await room.leave()`.
- Handle React StrictMode double-mount by making the async connection cancellation-safe.
  A `cancelled` flag plus `leave()` in cleanup is acceptable. Do not create two host
  sessions that both join the same room.

### 11.1 Single host tab

The host browser identity is shared across tabs. If the user opens `/host` twice in the
same browser profile, both tabs could think they are the host and create conflicting
state. Use a Web Locks API lock:

```ts
const abort = new AbortController()
let acquired = false

const ready = new Promise<boolean>(resolve => {
  navigator.locks.request(
    'siplash-host',
    { ifAvailable: true, signal: abort.signal },
    lock => {
      acquired = Boolean(lock)
      resolve(acquired)
      if (lock) {
        // Keep this lock request pending for the lifetime of the host page.
        return new Promise(() => {})
      }
    },
  )
})

if (!(await ready)) {
  // Show "This game is already open in another tab".
}
```

Do not await the outer lock-holding promise before initializing the host; resolve a
separate `ready` promise from inside the callback. If the lock is unavailable, show "This
game is already open in another tab" and do not join a room. Call `abort.abort()` on
cleanup to release the request. Fall back gracefully if `navigator.locks` is unavailable.

A host and a player in the same browser profile will share a userId. The player join is
rejected with `host_cannot_play`. Document in the UI: to play, use a second device or a
private window with a separate identity.

### 11.2 Host tab protection

- While the host page is active, add a `beforeunload` listener that calls
  `event.preventDefault()` and sets `returnValue`. Browsers decide whether/how to show
  the prompt.
- Request Screen Wake Lock after the user starts a game (and re-request on visibility
  change). Catch unsupported/denied errors silently and show a small "keep this tab
  awake" tip.
- These are guards, not persistence. There is no host state recovery in v1.

## 12. Player hook

Suggested `usePlayerRoom(roomId, initialName)` contract:

- creates a Trystero room with `roles()` and `maxUsers: 9`;
- registers the `host` and `player` actions before starting hello retries;
- parses `hostId` from the room ID;
- maintains `view`, `connectionStatus`, `rejection`, and `localError`;
- sends hello until a snapshot arrives;
- ignores snapshots with a revision lower than the current one;
- checks the sender userId equals `hostId`;
- sends answer/vote actions with a target of `hostId`;
- on host `onUserLeave`, switches to a "host connection lost" state and stops trusting
  countdowns; on host `onUserJoin`, resends hello;
- on cleanup, leaves the room.

Use a Zod schema for `HostMessage` too. It is not a security boundary against a hostile
host (the host knows everything), but it prevents rendering crashes.

Save the player's display name in browser storage (keyed by room ID or app ID) only as a
convenience for refresh. The host remains the authority on the player's accepted name.

## 13. Timing, revision, and delivery details

- Host clock: `Date.now()` at the controller boundary.
- Each snapshot carries `hostNow` from the same call that produced the view.
- Player countdown offset:

  ```ts
  const offset = snapshot.hostNow - Date.now()
  const remaining = Math.max(0, phaseEndsAt - (Date.now() + offset))
  ```

- Host sends snapshots on revision changes and when a known player hello/reconnect occurs.
- No heartbeat or polling loop. P2P data channels are reliable and ordered; the host
  should still send fresh state on reconnect.
- Player revisions are monotonically increasing. Ignore stale snapshots.
- Keep each message comfortably under the WebRTC 16 KiB single-frame target. A normal
  player view is far below that. If a future feature approaches the limit, redesign it
  rather than broadcasting.
- Do not include unnecessary bulk in the view (for example, all battle answers during
  voting). Only the current battle.

## 14. Input normalization and safety

Implement shared normalization helpers:

```ts
normalizeName(input: string): string {
  // trim, remove control chars, collapse whitespace
}

normalizeAnswer(input: string): string {
  // trim, replace newlines/control chars with spaces, collapse whitespace
}
```

- Count name/answer length with code points (`[...value].length`) or an equivalent
  user-visible count, not only UTF-16 units.
- Reject names shorter than 2 or longer than 20 after normalization.
- Answer input accepts 1–120 after normalization; empty is rejected.
- Uniqueness of names is case-insensitive using a stable locale (`toLocaleLowerCase()`
  with a fixed locale is fine). Trim before comparing.
- Answer display uses React text nodes. Never interpolate answers or names into HTML.
- Prompt JSON uses `{blank}` exactly once; validate this at module load or in tests.
- Do not silently truncate answers. Show a counter and reject over-limit.
- A player trying to submit after the deadline should get an `action_error` and then the
  next snapshot; do not accept late text.

## 15. Error handling in the UI

Player-facing statuses:

- **Connecting**: "Finding the host..."
- **Waiting for host**: Trystero connected but no state yet.
- **Rejected in progress**: "This game already started. Ask the host to start a new one."
- **Rejected room full**: "This room is full."
- **Rejected host identity**: "You're hosting this room in this browser. Open the invite
  on another device to play."
- **Host disconnected**: "The host's screen left. This room is over."
- **WebRTC failure**: a connection hint, not a raw exception.

Host-facing:

- No room / network failure: retry.
- Player action error: log only in development; the player gets `action_error`.
- Send failure: ignore if the target left; the next state change or reconnect will catch
  them up.

Never render raw error stacks in production.

## 16. Deterministic testing interface

The engine must accept:

- `now` as an explicit number for every operation that uses time;
- an injected `Rng` for prompt/battle shuffling;
- no browser APIs, no Trystero, no React.

That makes these tests possible without network:

1. Assignment for 3, 4, 5, 6, 7, 8 players: two answers each, P battles, no self battle,
   distinct prompts, both authors per battle.
2. Names: duplicate, whitespace, too short/long, Unicode.
3. Answer submit: valid, empty, too long, duplicate, unassigned prompt, after phase end.
4. Timeout finalization: forfeits, no base points, still in battle, base points exactly
   once.
5. Votes: eligible, self-vote rejection, duplicate rejection, unknown user, battle tie,
   early close, timeout close.
6. Scoring worked example from `01-game-design.md`.
7. Shot list: unique minimum, multiple tied, all tied (empty + flag).
8. Round progression and final ranking tie-breaks.
9. Rematch: only connected players retained, scores reset.
10. `tick`: deadline transitions, no double points, new deadlines from current now.
11. View privacy:
    - during answering, no other prompt/answer text;
    - during vote, no authors, no vote counts, no future battles;
    - after reveal, authors and counts;
    - host view hides prompt/answer during answering and authors/counts during vote.
12. Prompt pack validation: 20 per tier, unique IDs, exactly one `{blank}`, no duplicate
    text.

The Trystero integration is not unit-tested in CI. It needs a real browser, public
signaling, and WebRTC. Use the manual checklist in `06-build-plan.md`.

## 17. Why certain implementation choices are required

- **Default no shared state:** a shared room-state subscription would broadcast answers
  and votes. Use targeted actions and explicit views.
- **Host is admin:** players must not be able to send accepted snapshots. The
  role-gated action makes this verifiable without a server.
- **Host controls all timers:** player clocks are not trustworthy and can be throttled.
- **No score from players:** host computes; clients only display.
- **No host localStorage state in v1:** recovery would need a reconnection protocol and
  conflict handling. Do not add it ad hoc.
- **No API route:** Vercel Functions cannot provide the shared, long-lived, DB-free room
  authority this project requires.
