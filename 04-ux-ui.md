# Siplash UX and UI

Siplash should feel like a game show printed on a diner placemat: warm, loud, fast, and a
little chaotic. The host screen is the stage. Phones are controllers, not miniature
websites.

This document specifies screens, controls, states, and copy. Build it with plain,
responsive React components. There is no server rendering of game state.

## 1. Design direction

### Mood

- A sharp game-show host energy, not a corporate quiz tool.
- Food-stain placemat / photocopied zine texture, not glossy SaaS gradients.
- Confident, oversized type. One clear action per screen.
- Playful and rude-adjacent, never genuinely mean.
- Distinct host and player presentations: the host is a stage, the phone is a control
  panel.

### Color and type

Use a token-driven palette:

| Token | Hex | Use |
|---|---|---|
| Ink | `#0B0B0F` | Host background, text, borders |
| Cream | `#FFF7E6` | Player background, cards |
| White | `#FFFFFF` | QR quiet zone, some cards |
| Acid | `#C6FF3D` | Primary host/player accent |
| Coral | `#FF5C5C` | Shot List, warnings, winner highlight |
| Sky | `#5CE1FF` | Secondary accents |
| Yellow | `#FFD93D` | Points, winner chips |
| Violet | `#B37CFF` | Third round / "No Filter" |
| Muted ink | `#5F5F6B` | Secondary text on cream/white |

Player accent colors are the eight values in `03-technical-spec.md`. Always pair color
with a name, icon shape, or text label.

- Display font: **Archivo Black** (via `next/font/google`) for the logo, host headings,
  and big phase titles.
- Body font: **DM Sans** (via `next/font/google`) for UI copy and inputs.
- Use tabular numerals for timers and scores.
- Host stage typography uses `clamp()` and is sized for a 1440×900 display; it must still
  work at 1024×768.
- Player typography is sized for a 360px-wide phone, with 16px minimum for inputs so iOS
  does not zoom unexpectedly.

### Shapes and motion

- Cards: 2–3px ink borders, 12–16px radius, hard offset shadows (e.g. `6px 6px 0 #0B0B0F`).
- Buttons: chunky, high contrast, 44px minimum height, visible `:active` press.
- "Splash" motifs: irregular blobs or clipped shapes behind big numbers, not bitmap
  illustrations.
- Screen transitions: quick fade/slide; respect `prefers-reduced-motion`.
- No confetti storm, no sound in v1. Sound is a P1 enhancement and must be off by default.

### Two visual contexts

| Context | Background | Card treatment |
|---|---|---|
| Host stage | Ink, with oversized cream/acid shapes | Cream cards, black borders, hard shadows |
| Player phone | Cream, with a few ink/acid shapes | White cards, black borders |

The host stage can be projected. Use very large type and generous spacing. The player UI
must never assume a wide viewport.

Battle presentation should read like a live comedy showdown: a paper-like prompt card,
two contrasting answer placards, and a bold VS mark on the host stage. On phones, keep the
prompt above two full-width answer choices with a clear selected state and a thumb-reachable
vote button; respect safe-area insets and never require horizontal scrolling.

## 2. Global behavior

- The player route is `/join?room=<full-room-id>`.
- The host route is `/host`; it creates a room on mount. The room ID is not a URL segment.
- No screen uses a room code input. Do not show a fake six-character code the player cannot
  use.
- The two main screens are:
  - **Host stage**: QR/lobby, then stage-only game views and host controls.
  - **Player phone**: name, then the current personal view.
- Host stage state is rendered from `HostView`. Player state is rendered from
  `PlayerView`. Do not let UI components reach into the full engine state for display.
- Every screen has a named phase. A player should always understand:
  1. what is happening now;
  2. what they need to do;
  3. how much time is left, if relevant.
- Do not use a modal for normal gameplay. Only use dialogs for:
  - host confirmation of "Finish answering now" and "End room";
  - a player's vote confirmation if you use the two-step vote pattern (recommended).
- No automatic clipboard reads.
- No `alert()` or `confirm()` browser dialogs. Use in-app dialogs.
- Do not auto-focus an input when the phase changes if it would unexpectedly summon the
  mobile keyboard while the player is reading. Auto-focus the name field on the initial
  join form only.

## 3. Routes and page shells

### 3.1 `/` — landing

Purpose: explain the game in one screen and route to hosting or joining.

Structure:

- Top-left wordmark `SIPLASH`.
- Hero headline: **"Finish the sentence. Face the consequences."**
- Subhead:
  > A party game for 3–8 players and one big screen. Make it funny. The room votes. The
  > unfunniest answers take the Shot List.
- Primary button: **Host a game** → `/host`.
- Secondary button: **I have an invite** → focuses/expands an invite-paste field. The user
  can paste the full invite URL (or just the `room` value) and go to `/join?room=...`.
- A three-step strip:
  1. "Write two endings."
  2. "Vote on every battle except your own."
  3. "Earn points. Avoid the Shot List."
- A "What you need" note:
  > You need one laptop/TV for the host and a phone for each player. The host runs the
  > game from their browser. 18+ and please drink responsibly.
- Footer: "No accounts. No downloads. No database." (This is honest and on-brand.)

Do not show a fake room-code input. A platform's launch may share a link; the invite-paste
field handles that.

### 3.2 `/host` — host stage

This page is a client component. On mount:

1. Check the single-host-tab lock.
2. Generate a base room code.
3. Join the Trystero room with the host/admin configuration.
4. Wait for `getSelf()`.
5. Show the lobby.

If any of these fails, show a full-screen retry state rather than an empty game.

Host loading states:

- **"Setting up the stage..."** with a subtle motion mark.
- **"Can't reach the party network."** with explanation and Retry.
- **"This game is already open in another tab."** with a link to close this tab.

The host is not a player. Do not show a player name field or a vote UI.

### 3.3 `/join` — player

This page reads `?room=`. It is wrapped in `<Suspense>` for static export.

If no `room` param:

- Show "Scan the host's QR code, or paste their invite link."
- Provide a paste field and a "Go to game" button.
- Parse a full URL or a raw room value. Reject malformed values with a friendly message.

If there is a valid `room`:

- Show the name form (unless a saved name and Trystero identity indicate a reconnect).
- On submit, connect and send hello.
- After acceptance, switch to the per-phase player views.

The player page must handle all phases without navigation. It is one continuous "game
controller."

## 4. Shared UI components

Build these as reusable pieces:

| Component | Purpose |
|---|---|
| `Brand` | `SIPLASH` wordmark and optional splash mark |
| `StageShell` | Full-viewport host background, centered stage, decorative shapes |
| `PhoneShell` | Safe-area phone layout, sticky action zone |
| `Button` | Primary, secondary, quiet, destructive; disabled and busy states |
| `Card` | Thick-bordered game card with optional offset shadow |
| `Timer` | Text + visual bar/ring, accessible value; supports "waiting for host" |
| `PhaseLabel` | "Round 2 · Spicy", "Battle 3 of 8" |
| `PlayerPill` | Color dot + name + optional "offline" |
| `AnswerCard` | A/B answer, author (when allowed), vote controls, locked/winner states |
| `PromptText` | Renders exactly one blank token as a styled underline |
| `Scoreboard` | Standings with points and votes; sorts per context |
| `ShotListCard` | Shot list names + "shot, sip, or skip" |
| `QRPanel` | QR code, invite URL, copy button, scan instruction |
| `Dialog` | In-app confirmation / vote confirmation |
| `ConnectionBanner` | Reconnecting, host lost, etc. |
| `Toast` | Non-blocking action errors |

Use `ReactNode` children, not HTML strings. Answer/name text is always rendered as text.

## 5. Host stage screens

### 5.1 Host lobby

Layout:

- Left/center: massive `SIPLASH` wordmark with a tagline.
- Right: QR panel.
- Bottom/center: "Players in the room" roster.
- Bottom: primary Start button and host controls.

Required content:

- QR code encoding the invite URL. White quiet zone, black modules; minimum 220px on a
  large screen.
- Invite link in a selectable text field with a **Copy link** button.
- Instruction: **"Scan to join."** and "or share the link."
- Player count: "3 of 8 players" or "2 / 8 — need one more."
- A roster of accepted players, each with color dot and name; disconnected players marked
  "offline".
- Start button disabled until at least 3 connected players. Disabled helper text:
  - "Wait for at least 3 players."
  - "Maximum 8 players."
- Host reminder:
  > You're the host, not a player. Keep this tab open — this browser is running the game.
- A small "How it works" link that opens a non-blocking sheet with the 3-round summary and
  Shot List rule.
- **End room** quiet/destructive action with confirmation.
- 18+ / responsible drinking note in muted text.

No "Start" if a game is in progress. The lobby is only reachable before the game and after
Play again.

### 5.2 Host answering stage

The host stage must not reveal prompts or answers while players write.

Content:

- Phase label: "Round 1 · Warm-Up".
- Big heading: **"Answers are coming in..."**
- Timer: 90 seconds, large.
- Progress: "5 of 8 answers in" and/or "2 of 4 players are done."
- A thin progress indicator.
- A small note: "Write two endings for every prompt."
- A secondary host control: **Finish answering now**. It must be available during
  answering and requires a confirmation:
  - Title: "Finish answering now?"
  - Body: "Anyone who hasn't submitted will get a no-answer forfeit. This can't be undone."
  - Buttons: "Keep waiting" / "Finish answers".
- Do not show the prompt list, assignment pairs, player answers, or player scores during
  this phase.

If everyone is done, the stage automatically switches to the first battle. No "Players are
ready" interstitial is required.

### 5.3 Host battle-vote stage

Content:

- Phase label: "Battle 3 of 8" (1-based).
- Heading: **"Which one is funnier?"**
- Prompt with its blank rendered.
- Two side-by-side (or stacked on narrow stage) answer cards:
  - label **A** / **B**
  - answer text, or "No answer submitted" for a forfeit
- Use contrasting color bands and a central VS mark to make the two choices distinct at a
  glance. Stack the cards and keep the prompt, timer, and vote progress readable on narrow
  host screens.
- Timer: 20 seconds.
- Vote progress: "4 of 6 votes in." Do not show vote counts.
- Host reminder: "Players are voting on their phones."

Host does not vote. Do not show author names. If both answers were authored by the same
person, that would be an engine bug; do not design for it.

Do not show a "skip vote" control. The 20-second deadline is short enough.

### 5.4 Host battle-reveal stage

Content:

- Phase label: "Battle 3 of 8".
- Prompt.
- Two answer cards with:
  - side label;
  - answer text;
  - author name;
  - vote count and vote points;
  - a **+200** winner chip on the strictly winning answer;
  - a "TIE" chip if tied;
  - "No answer submitted" if forfeit.
- Heading: **"The room has spoken."** or **"Dead even."**
- A small note of this battle's points only. Do not confuse players by implying that the
  vote tally is their total score.
- Timer: 6 seconds.
- Secondary **Next** button to skip the rest of the reveal.

The next battle or Round Results follows automatically when the timer expires.

### 5.5 Host round-results stage

Content:

- Phase label: "Round 1 of 3 · Warm-Up".
- Heading: **"Round results."**
- Scoreboard sorted by total score, showing:
  - player name/color;
  - total points;
  - round points;
  - votes received this round.
- **Shot List** card:
  - heading "The Shot List";
  - names of players with the fewest round votes;
  - rule: "Take a shot, a sip, or skip. Your call."
  - if all tied: "A unanimous lack of comedy. Nobody drinks."
  - no list if all tied; do not show a fake name.
- A "Safe" line listing everyone not on the Shot List. The player view also shows the
  player's own status.
- Primary button:
  - "Next round" for rounds 1–2;
  - "Final results" after round 3.

No timer. The host sets the pace.

### 5.6 Host game-over stage

Content:

- **Splash Champion** callout with the champion's name, color, and total.
- Subheading: "Dead Last: [name]." Include "No extra shot — the Shot List is done."
  Do not imply an additional penalty.
- Full final standings:
  - rank, name, total points, total votes, battle wins.
- Buttons:
  - primary **Play again** (connected players return to lobby);
  - quiet **End room**.
- A final safety line: "Shot, sip, or skip. Thanks for playing."

### 5.7 Host connection and error states

- No network / no peers yet: "Waiting for the party network..." with a retry option.
- Trystero `relay-failed` / `room-full` error: show a human message, not raw error codes.
- `peer-connect-failed`: "A player's network is blocking direct connections. Try having
  everyone join the same Wi-Fi, or refresh and rejoin." Do not throw the player out
  silently.
- Host lost: not applicable on host itself, but if the host leaves the page the state is
  gone. Show the beforeunload guard.
- A send failure to an individual player is not a host error; ignore it and update them on
  reconnect.

## 6. Player screens

### 6.1 Name entry

Content:

- Small brand and "You're joining a Siplash game."
- Headline: **"What's your name?"**
- Input: placeholder "e.g. Dana", maxlength hint 2–20.
- Primary button: "Join game".
- A note: "No account needed. You can refresh and keep your seat."
- A tiny 18+ / responsible drinking line.
- If an invite is malformed: "That invite link looks broken. Ask the host for the QR code
  or link again."

Interaction:

- Auto-focus the name input on this initial form.
- Disable submit while connecting or if the trimmed name is too short/too long.
- On `name_taken` / `name_invalid`, keep the form and show an inline error with a clear
  retry.
- Do not show all other players' answers or scores here.

### 6.2 Player lobby

Content:

- "You're in, [name]."
- "Waiting for the host to start."
- Player roster with color dots.
- A small reminder: "Keep this tab open. The host's screen is running the game."
- A "How it works" disclosure.
- If the host has not appeared yet: "Trying to find the host..." with a retry, not a blank
  screen.

No host controls. No score display yet.

### 6.3 Player answering

Content per player:

- Phase label: "Round 1 · Warm-Up".
- Timer, large but not dominating.
- Two prompt cards stacked vertically. Each card:
  - prompt text with one blank;
  - a labeled textarea ("Your ending for this sentence");
  - character counter, e.g. "24 / 120";
  - primary **Send it** button.
- After submit:
  - the card changes to "Locked in" with a check mark;
  - the submitted answer is shown;
  - the input is removed (no editing);
  - the other prompt card remains active until submitted.
- If both are submitted: a short banner "Both answers are in. Waiting for the room." The
  host will move to voting when everyone is done or the timer expires.
- No answer may be sent empty or over the limit.
- On a send failure: show an inline error and keep the card editable. Do not silently drop
  the answer.
- On timeout or the host ending the phase, the screen transitions to voting. If an answer
  was not sent, do not pretend it was; the host shows it as forfeit.

Mobile behavior:

- Use a textarea with 2–3 visible rows. The prompt must remain visible above the field.
- Avoid a sticky send button covering the card. If a sticky bar is used, it must only
  contain the active card's action and leave room for the keyboard.
- Text must wrap; no horizontal scrolling.
- Do not auto-submit on blur. A player might tap outside accidentally.
- Do not lock an answer merely because the character counter is full.

### 6.4 Player battle vote

If the player is **not an author**:

- Phase label: "Battle 3 of 8".
- Heading: "Pick the funnier one."
- Prompt.
- Two large tappable answer cards, A and B.
- Timer 20s.
- "4 of 6 votes in" is allowed.
- Vote interaction:
  - Tapping a card selects it (visible selected state).
  - A **Lock it in** button appears/enables.
  - The player can change selection before locking.
  - On lock, send the vote; disable both cards; show "Vote locked."
  - If the send fails, keep the selection and show "Couldn't send. Try again." with a retry.
- Keep each answer card comfortably tappable at phone widths. If the lock button sticks to
  the bottom while scrolling, leave room for the phone's safe area and browser keyboard.
- This two-step interaction prevents accidental taps in a fast party game.

If the player **is an author**:

- Show the same prompt and both answers.
- A clear banner: **"You're in this battle. Sit tight — no self-votes."**
- No vote controls.
- The player can still see which answer is theirs if their own answer text is shown; no
  special label is required.

After the vote:

- Show "Vote locked in" and the selected side.
- No tallies. No author reveal.
- Do not allow changing the vote.

If no vote action occurs before the deadline, the UI simply moves to reveal.

### 6.5 Player battle reveal

Content:

- "Battle 3 of 8".
- Prompt.
- Both answers with authors, vote counts, and this battle's points.
- Winner chip or "TIE".
- A personal outcome banner:
  - "You took this one." (win)
  - "The room went another way." (loss)
  - "Dead even." (tie)
  - "Your answer is in this one." or no personal banner (author, tie)
  - "Next!" (not involved)
- Small "Next battle coming up..." note.
- Reveal duration 6s. No player button to skip; the host controls pace.

### 6.6 Player round results

Content:

- Phase label "Round 1 · Warm-Up".
- Heading "Round 1 results".
- The player's own status first:
  - if on Shot List: big card "You're on the Shot List." and
    "Take a shot, a sip, or skip. Your call.";
  - if not: "You're safe." with their round points and votes.
- Compact standings (total points, round points, round votes).
- The full Shot List names. Respect the all-tied case:
  - "Everyone tied. Nobody drinks."
- Waiting state: "Waiting for the host to start round 2." or "Waiting for final results."
- No player Next button.

### 6.7 Player game over

Content:

- If champion: "You're the Splash Champion." with total points.
- Else: "You placed #N of M." plus "The Splash Champion is [name]."
- Final standings compact table.
- Dead Last label if relevant, with no additional shot.
- "Play again from the host screen if you want another round."
- Safety line.

### 6.8 Player connection/error states

- **Finding the host**: spinner + "Trying to find the host..."
- **No state yet**: "Connected. Waiting for the host to let you in."
- **Game in progress**: "This game already started. Ask the host to start a new one."
- **Room full**: "This room is full."
- **Name taken**: inline form error and a name field.
- **Host is using this browser**: "You're hosting this room in this browser. Open the
  invite on another device to play."
- **Host lost**: full-screen-ish banner, but keep the last view dimmed:
  "The host's screen left. This room is over." Do not allow actions.
- **WebRTC/NAT failure**: "We can't connect to the host's screen. Try everyone on the same
  Wi-Fi, then refresh." A retry button.
- **Action rejected**: a toast: "That didn't go through. The game moved on." Then rely on
  the next snapshot.

## 7. Vote and answer micro-interactions

- Answer cards should show an obvious selected state using border, background, and a
  checkmark; not color alone.
- Use actual `<button>` elements for cards and actions. Do not use clickable `<div>`s.
- A lock-in state must remain visible after the network round trip.
- Disable actions while sending with a busy state, but do not remove the player's typed
  answer.
- On phase transition, clear stale send-in-flight state and show the new phase.
- Do not animate the answer cards in a way that makes the text hard to read.

## 8. Timer UX

- Show a textual time (`1:30`, `0:20`) and a progress bar/ring. Color alone is not enough.
- The timer must derive from `phaseEndsAt`, `hostNow`, and the player's clock offset. Do
  not start a local 20-second interval from when a screen renders.
- If the local countdown reaches zero, show **"Time's up. Waiting for the host..."** rather
  than enabling anything.
- Don't use `aria-live` to announce every second. A progress bar with proper ARIA values
  and a static text label is enough. If you announce at all, announce only at key
  thresholds (30, 10, 0 seconds).
- After reveal, the next battle's timer starts only when the host sends a new snapshot.

## 9. Copy deck

Use this as the baseline. Keep it short and in the same voice.

| Place | Copy |
|---|---|
| Wordmark | SIPLASH |
| Landing hero | Finish the sentence. Face the consequences. |
| Landing subhead | Make it funny. The room votes. The unfunniest take the Shot List. |
| Landing CTA | Host a game |
| Join CTA | I have an invite |
| Host lobby scan | Scan to join |
| Host lobby paste | or copy the invite link |
| Host reminder | You're the host, not a player. Keep this tab open — this browser is running the game. |
| Waiting for players | Waiting for at least 3 players. |
| Answering heading | Answers are coming in... |
| Answering button | Finish answering now |
| Answering confirm title | Finish answering now? |
| Answering confirm body | Anyone who hasn't submitted gets a no-answer forfeit. This can't be undone. |
| Vote heading | Which one is funnier? |
| Vote progress | Players are voting on their phones. |
| Vote lock | Lock it in |
| Vote locked | Vote locked in. |
| Author wait | You're in this battle. Sit tight — no self-votes. |
| Reveal winner | The room has spoken. |
| Reveal tie | Dead even. |
| Round results | Round results |
| Shot List | The Shot List |
| Shot rule | Take a shot, a sip, or skip. Your call. |
| All tied | A unanimous lack of comedy. Nobody drinks. |
| Next round | Next round |
| Final results | Final results |
| Play again | Play again |
| Champion | Splash Champion |
| Dead Last | Dead Last — no extra shot. |
| Player join | What's your name? |
| Player lobby | You're in. Waiting for the host. |
| Player prompt helper | Finish the sentence with the funniest ending you can. |
| Player answer placeholder | Type your ending... |
| Player send | Send it |
| Player locked | Locked in |
| Player both in | Both answers are in. Waiting for the room. |
| Player vote heading | Pick the funnier one. |
| Player vote helper | You can't vote on your own battle. |
| Player safe | You're safe. |
| Player shot | You're on the Shot List. |
| Host lost | The host's screen left. This room is over. |
| General disabled | Waiting for the host... |

Avoid the words "loser" as a player label, "forced", and any wording that makes skipping a
drink feel like a failure. "Dead Last" and "Shot List" are the branded exceptions.

## 10. Accessibility

This is a party game with no time-extension feature in v1, but the UI must still be
usable by as many people as possible.

- Every input has a programmatic label. The prompt is a visible label; connect it with
  `aria-labelledby`.
- Buttons have text, not icon-only actions without labels. Icon buttons need
  `aria-label`.
- Focus rings are clearly visible on both dark and light backgrounds.
- Minimum touch target: 44×44 CSS pixels.
- Maintain at least 4.5:1 contrast for normal text and 3:1 for large text.
- Do not use color alone for selection, team, winner, or off/on states.
- Use `role="status"` / `aria-live="polite"` for phase changes and errors. Do not announce
  every timer second.
- Ensure the player can still submit an answer while the mobile keyboard is open.
- Use semantic headings and landmarks: `main`, `header`, `section`, `footer`.
- Set `lang="en"` unless localization is added.
- Respect `prefers-reduced-motion`: disable large transforms, countdown pulse, and
  screen-entry movement.
- Allow browser zoom. Do not set `user-scalable=no` or `maximum-scale=1`.
- Host stage text should remain legible in a room. Do not use thin/low-contrast fonts.
- Error messages should be associated with the form field and described in text.

## 11. Responsive rules

### Host stage

- Intended widths: 1024px–1920px; it can be used narrower but is not the primary use.
- Use a centered max-width around 1400px with generous margins.
- At under 900px, stack the QR and roster; keep the Start button reachable.
- The host stage must not require a full browser window to start; it can run in a laptop
  tab.
- Do not show mobile navigation.

### Player

- Use `100dvh` and respect `env(safe-area-inset-*)`.
- At 320px wide, prompt cards and buttons must still fit without horizontal scroll.
- Sticky bottom action should account for iOS safe area.
- Long player names must truncate or wrap gracefully without pushing controls off screen.
- Long answers must wrap in cards and not break the layout.
- On landscape phones, use the available width but preserve readable line lengths.

## 12. States checklist

Before calling UI done, verify:

- Host: setting up, lobby with 0/1/2/3/8 players, room full, start disabled, answering,
  all answers, timeout, vote, tie reveal, win reveal, finish-answering confirmation,
  round results, all-tied shot list, game over, Play again, End room, network failure.
- Player: missing invite, malformed invite, name form, duplicate name, room full, game in
  progress, finding host, accepted lobby, answering with 0/1/2 answers submitted, send
  error, vote with no selection/selection/locked, own battle, reveal win/loss/tie/not
  involved, round shot list/safe, all-tied, game over, host lost, reconnect.
- Keyboard-only and screen-reader-critical paths: name form, answering, voting, join
  dialog.
- Reduced-motion mode.
- Slow mobile connection: disabled/busy controls, no lost text.
