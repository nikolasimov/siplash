# Siplash game design

This document is the product spec and rulebook. Numbers here are canonical; if another
document disagrees, this file wins.

## 1. The experience

One screen is the stage. Three to eight phones are the players. The host reads the room,
starts the round, and keeps the show moving. Players get two sentence prompts, write the
funniest completions they can, and then everyone votes on a series of two-answer battles.

The fun comes from:

- a prompt that is easy to understand and invites a specific kind of joke;
- seeing two answers from the group side by side;
- knowing that the room, not a judge, decides what wins;
- a visible score chase and a visible Shot List;
- a fast loop with no waiting for a server.

The host is the game master, not a competitor. A host who wants to play should open the
invite on a second device.

## 2. Players, roles, and seats

| Role | Device | Can do |
|---|---|---|
| Host | Laptop / TV / tablet, kept open | Create room, start game, force-finish answers, skip reveals, advance between rounds, play again, end room. Runs the authoritative engine. |
| Player | Phone / browser | Join with a name, submit 2 answers per round, vote on all battles except their own, see private feedback. |

- Minimum **3** players.
- Maximum **8** players.
- Host + 8 players = 9 Trystero users in a room.
- Player identity is the stable Trystero `userId`. No account, email, or token.
- Names are 2–20 printable characters, trimmed, and unique in the room (case-insensitive).
- Each player gets one of eight accent colors. Color is decorative; names and shapes carry
  the meaning.
- Spectators, audience voting, and late joining during a game are not supported.
- A player who was already in the roster may reconnect mid-game and resume their seat.
- A player who first arrives after the game starts is rejected.

At game start, players who are not currently connected are removed from the roster. This
prevents ghost players from taking automatic losses. A player who dropped momentarily
before the host pressed Start can rejoin from the invite in the lobby.

## 3. One game at a time

A room plays exactly one 3-round game. When it ends, the host may:

- **Play again**: keep connected players, reset scores, and return to the lobby; or
- **End room**: leave the room and return to the home page.

A game is expected to last about 12–18 minutes depending on player count and how often
the host skips reveals.

## 4. The three rounds

| Round | Tier | Energy | Prompt source |
|---|---|---|---|
| 1 | Warm-Up | Work-safe, easy to answer fast | 20 warm prompts |
| 2 | Spicy | Slightly riskier, more specific | 20 spicy prompts |
| 3 | No Filter | Weirdest and most unhinged | 20 no-filter prompts |

The prompt pack in `05-content-pack.md` has 20 prompts per tier. A round with P players
uses P unique prompts from that round's tier. Prompts are shuffled and never repeated
within a game. Because the tiers are disjoint, prompts cannot repeat across rounds.

## 5. Phase sequence

Every round has the same shape:

1. **Answering** — 90 seconds. Every player writes 2 answers.
2. **Battle Vote** — 20 seconds per battle, repeated for P battles.
3. **Battle Reveal** — 6 seconds per battle, repeated for P battles.
4. **Round Results** — no timer; the host reads the room and advances.

After round 3's Round Results, the host advances to **Game Over**.

### 5.1 Lobby

- Host creates a room and lands in the lobby.
- The lobby shows a QR code, the invite link, the connected players, and the Start button.
- The Start button requires at least 3 connected players. Maximum 8.
- Players enter a name before the game starts. Names are reserved when accepted and do
  not change during the game.
- Host can leave ("End room"); the app asks for confirmation.
- Host tab shows a short "how it works" summary.

### 5.2 Answering

- The host assigns prompts and starts the timer. The round timer is 90 seconds.
- Each player is shown exactly **two prompts** from that round's tier.
- Each prompt is assigned to exactly two players. A player never receives the same prompt
  twice and never answers a prompt against themself.
- The player sees only their own prompts. Assignments and pairings are not revealed until
  the battle is shown.
- Each answer is 1–120 characters after trimming. A player can submit each answer once.
  Answers are locked on submit; there is no editing.
- Submitting both answers does not require the opponent to be present.
- When every player has submitted both answers, the phase moves to battle voting
  immediately. The host can press **Finish answering now** at any time; this finalizes any
  missing answers.
- If the timer expires, every unanswered slot becomes a **forfeit** answer. A forfeit:
  - displays as "No answer submitted";
  - earns **0 base points**;
  - still appears in the battle and can receive votes;
  - can technically win a battle as a joke, in which case it earns the normal vote and
    battle-win points.
- The host stage never displays prompts or answer text during Answering. Players are
  writing; the stage shows only the round, countdown, and number of answers received.

### 5.3 Battle Vote

- The P battles are shown one at a time in random order.
- Each battle displays:
  - the prompt;
  - two answer cards labeled **A** and **B**;
  - the battle number ("Battle 3 of 8");
  - a 20-second timer.
- During voting, the authors' names are hidden.
- Eligible voters are all players except the two authors.
- Every eligible player gets one vote. It is final after it is sent.
- Authors cannot vote in their own battle. The host cannot vote.
- A player who already voted sees "Vote locked in" and their choice.
- The stage shows how many voters have voted, but never the running tally or which way
  anyone voted.
- The battle ends early when every eligible player has voted. Otherwise it ends at the
  20-second deadline.
- There is no abstain option. If a player does not vote before the deadline, their vote is
  simply absent.
- A missing player does not block the game; the timer is always the fallback.

### 5.4 Battle Reveal

- The prompt and both answers remain visible.
- Answer cards now show the author names.
- The vote totals are revealed only now.
- The stage and players see the point chips for this battle:
  - vote points for each answer;
  - a **+200** winner chip if one answer has strictly more votes;
  - "Tie" if the vote counts are equal.
- The reveal lasts 6 seconds, then the next battle starts automatically. The host can
  press **Next** to shorten the reveal. After the last battle, the round moves to Round
  Results automatically.
- Battle ties are real ties: both answers keep their vote points, neither gets the +200.
- Zero eligible votes is a 0–0 tie. This can happen in a heavily disconnected room; no
  special case is needed.

### 5.5 Round Results

The host-facing stage and all players see:

- the round number and tier;
- the round scoreboard (round points and votes received);
- the **Shot List** for the round;
- a "safe" acknowledgement for everyone else.

The host presses **Next round** for rounds 1 and 2, or **Final results** after round 3.
There is no timer on this screen. The host controls the pace while the table reacts.

### 5.6 Game Over

- The **Splash Champion** is the player with the highest total score after 3 rounds.
- The full final standings are shown.
- The last-place player is labeled **Dead Last** for bragging rights.
- There is **no additional shot** at game over.
- Buttons: **Play again** and **End room**.
- Play again keeps currently connected players, resets every score and round, and returns
  the room to the lobby. Disconnected players are removed. New players can join from the
  same invite.

## 6. Assignment algorithm

The assignment is deliberately structured so every player answers exactly two prompts and
every prompt is a fair two-player battle.

Given P players (3–8):

1. Shuffle the player list.
2. Create P cycle edges:
   - (p0, p1), (p1, p2), ..., (p(P-2), p(P-1)), (p(P-1), p0).
3. Shuffle P distinct prompts from the current tier.
4. Assign one prompt to each edge. Each edge becomes one battle.
5. For each battle, randomly decide which player is Answer A and which is Answer B.
6. Create the answer slots and give each player their two prompt cards.

Properties:

- Each player appears in exactly two battles.
- Each battle has two distinct players.
- Each prompt appears in exactly one battle.
- A player's two prompts are distinct.
- For P = 3, each battle has exactly one eligible voter. This is valid, if chaotic.
- For P = 8, each battle has six eligible voters.

The player does not see the edge schedule. They only see their own two prompts.

## 7. Scoring

All scoring is computed by the host engine. Player clients never compute or submit
scores.

| Event | Points |
|---|---|
| Submit a non-empty answer before the phase ends | +100 per answer |
| Missing / forfeit answer | 0 base points |
| Receive a vote | +100 per vote |
| Win a battle outright | +200 for that answer |
| Tie a battle | no winner bonus |

Points are added when a battle is revealed, not during voting. Vote counts are hidden
until reveal but point totals from previous battles are already official.

### 7.1 Worked example: 4 players

Players A, B, C, D. Four battles, two eligible voters each. Suppose A wins both of their
battles and B and C each win one:

| Player | Base | Votes | Battle wins | Points | Votes received |
|---|---:|---:|---:|---:|---:|
| A | 200 | 400 | 400 | 1000 | 4 |
| B | 200 | 200 | 200 | 600 | 2 |
| C | 200 | 200 | 200 | 600 | 2 |
| D | 200 | 0 | 0 | 200 | 0 |

Total points awarded: 800 base + 800 vote + 800 battle-win = 2400.

The **Shot List** is D, because D received the fewest votes (0). It is not based on D's
lowest point total, although the base points are the same for everyone who submitted.

### 7.2 Shot List

After each round:

1. For each player, sum the votes received on their two answers.
2. Find the minimum round-vote total.
3. Every player at that minimum is on the Shot List.
4. If **all players** are tied at the minimum, nobody is on the Shot List. The screen
   says "A unanimous lack of comedy. Nobody drinks."

The app says, wherever it shows the Shot List:

> Take a shot, a sip, or skip. Your call.

The app never tracks, verifies, rewards, or enforces drinking. It is a social instruction
on the stage, not a gate or a condition of play.

### 7.3 Ties and rankings

- **Battle:** equal votes = tie; no +200.
- **Round Shot List:** all players at the minimum are included unless everyone is tied.
- **Final ranking:** sort by:
  1. total points descending;
  2. total votes received descending;
  3. battle wins descending;
  4. earlier join order;
  5. name (A–Z, case-insensitive).
- The top-ranked player is Splash Champion.
- The bottom-ranked player is Dead Last; no additional shot.

## 8. A complete example round

Four players join: A, B, C, D. The host starts, and 4 prompts are chosen from the Warm-Up
tier. The cycle gives edges A–B, B–C, C–D, D–A.

1. A sees two prompts, one against B and one against D. A does not know which prompt is
   which battle until voting.
2. All 8 answers are submitted before 90 seconds. Voting begins.
3. Battle 1 (say C–D) is shown with anonymous answers. A and B vote. C and D see their own
   battle and have no vote buttons.
4. Voting closes when A and B have voted or at 20 seconds. The reveal shows the prompt,
   authors, counts, and +200 winner chip.
5. Battle 2 starts automatically. The loop repeats.
6. Round results reveal the scoreboard and Shot List. The host presses Next round.
7. Rounds 2 and 3 use Spicy and No Filter prompts. After round 3's results, the host opens
   the final standings.

## 9. Edge-case rules

| Situation | Behavior |
|---|---|
| Player misses one or both answers | Missing slots become forfeits. No base points. Answers still play in their battles. |
| Answer contains only whitespace | Rejected; the player may try again before the deadline. |
| Answer over 120 characters | Rejected client-side and by host validation. |
| Player sends an answer after the phase ended | Ignored by the host; player UI refreshes to the current phase. |
| Player submits the same prompt twice | Second submission is ignored. |
| Player votes for their own battle | Rejected by the host; no state change. |
| Player votes twice | First vote stands; later votes are ignored. |
| Player changes vote | Not allowed in v1. Vote is final. |
| All eligible voters vote early | Battle enters reveal immediately. |
| No eligible voters vote | Battle ties 0–0 at the deadline; no bonus. |
| Player leaves during Answering | Their seat remains. Missing answers become forfeits. They can rejoin the same userId. |
| Player leaves during voting | Their vote is absent. The timer closes the battle. |
| Player leaves lobby before Start | Removed from the managed roster at Start. |
| Player refreshes page | Stable Trystero userId reconnects to the same seat; host resends state. |
| New player tries to join mid-game | Rejected with "The game already started." They can join after Play again. |
| Duplicate name | Rejected in lobby with a request to pick another name. |
| Host closes tab or reloads | Game is lost. No recovery in v1. A beforeunload warning and wake lock reduce accidents. |
| Host presses Finish answering now | Unanswered slots become forfeits immediately. |
| Host presses Next during a reveal | Skips the remaining reveal time only. |
| All players tie for fewest votes | No Shot List. |
| There are fewer than 3 connected players when Start is pressed | Start disabled. |
| Name contains markup | Rendering uses React text nodes only. Never use `dangerouslySetInnerHTML`. |

## 10. Scope

### P0 — required for the first playable

- Static Next.js app deployed to Vercel.
- Host-authoritative engine over Trystero, with verified host role.
- Lobby, invite QR/link, player names, colors, min/max, Start.
- 3 rounds; 2 prompts per player; P battles per round.
- Answering, battle voting, reveals, round results, game over.
- Scoring, Shot List, tie rules, all-tie no-shot.
- Timer enforcement, early completion, host Finish answering / Next reveal.
- Player reconnect, unknown-player rejection after start.
- Play again with connected players.
- Safety copy on lobby, Shot List, landing.
- Beforeunload warning and Screen Wake Lock on the host page.
- Engine unit tests and a manual multi-device smoke test.
- Fully responsive player UI and a stage-sized host UI.

### P1 — useful, but only after P0 is solid

- Host-tab localStorage snapshot and resume after refresh.
- Optional TURN configuration for restrictive networks.
- Sound effects / music controls.
- Audience/spectator mode.
- Typed short room code (requires a deliberate identity lookup design).
- Host kick/ban controls in the lobby.
- Optional final-shot setting.
- More rounds or configurable timers.
- Custom prompt packs.

### P2 / not planned

- Accounts, global leaderboards, matchmaking, chat, custom avatars, native apps,
  moderation tooling, paid infrastructure, database persistence.

## 11. Safety and tone

- The game is for people of legal drinking age. Show an "18+ / please drink responsibly"
  notice on the landing page and in the lobby.
- The Shot List is framed as a social instruction, not an app-enforced penalty. Every
  occurrence offers "shot, sip, or skip."
- Never add mechanics that reward drinking more, track units, or pressure a player who
  skipped.
- Prompts must not target protected groups, minors, or real people, and must not describe
  sexual violence, self-harm, or other seriously harmful acts. Playful discomfort is fine;
  cruelty is not.
- Player answers are unmoderated in v1. The host can end the room at any time. This is a
  game for a group of friends, not a public chat product.
