# Siplash build plan

This is the execution order for the implementing agent. Do the milestones in order. Do
not build a backend. Do not replace Trystero with a polling API.

The "spike" in milestone 0 is intentionally first. Host-authoritative P2P is the one
technical assumption that can invalidate the whole plan. Verify it on real devices before
investing in UI.

## Milestone 0 — transport spike (must pass first)

### Goal

Prove that a static Next.js page can:

1. create a Trystero room as a verified admin;
2. display a full room ID containing the host identity;
3. let a second browser join using that room ID and `roles()`;
4. send a targeted message from host to player over an admin-only action;
5. send a targeted message from player to host;
6. reject a player attempt to send on the admin-only action.

### Steps

1. Scaffold Next.js with the App Router and TypeScript, or create a temporary route.
2. Install `trystero@0.27.0`.
3. Host page: `joinRoom({appId, use:[roles({selfAsAdmin:true})], maxUsers:9}, code)`,
   then `getSelf()`.
4. Display `roomId`.
5. Player page: `joinRoom({appId, use:[roles()], maxUsers:9}, roomId)`, then parse the
   host ID from the suffix.
6. Create `makeAction('host', {roles:['admin']})` and `makeAction('probe')`.
7. Host sends a unique token to a player by `target: userId`; player verifies it receives
   it only on its own tab.
8. Player sends a token to the host; host confirms.
9. Player tries to call `send()` on the admin-only action; confirm it does not reach other
   players and ideally rejects locally.
10. Open two browser profiles/incognito windows to simulate two people. Open a third tab
    and test presence.
11. Deploy the spike to a Vercel preview and open it on a phone. A local `http://<lan-ip>`
    address is not sufficient for reliable mobile WebRTC because it is not a secure
    context; use HTTPS.

### Gate

Do not proceed if this fails. Investigate Trystero setup, app ID, signaling, and network
first. If only a specific network is blocked, consider whether TURN is required (P1). Do
not "solve" it by adding a server or database.

### Result

Delete test credentials and debug UI or keep the transport helper; do not ship throwaway
probe pages.

## Milestone 1 — scaffold and content

### Tasks

- Next.js 16.5.3 app router, TypeScript strict, Tailwind (or CSS).
- Node 22+ in the repo (`engines`) and Vercel project.
- Next config:
  - `output: 'export'`;
  - `images: { unoptimized: true }`.
- Routes: `/`, `/host`, `/join`; no dynamic route segments and no API routes.
- Global palette, fonts, wordmark, shared components.
- Add `data/prompts.json` from `05-content-pack.md`.
- Add prompt validation tests and a build-time/runtime failure if the pack is malformed.
- Set metadata/title/description.
- Add `.gitignore`, README with run/deploy commands.
- Add scripts:
  - `dev`: `next dev`;
  - `build`: `next build`;
  - `preview`: serve the exported `out/` directory (static server).

### Acceptance

- `pnpm build` succeeds and writes `out/`.
- There is no `app/api` directory.
- `/` renders.
- `/host` and `/join` do not rely on server rendering state.
- Prompt test proves 20 per tier, unique IDs, exactly one `{blank}`, unique text.

## Milestone 2 — pure engine

### Tasks

- Implement the types/constants in `03-technical-spec.md`.
- Implement prompt selection and cycle assignment.
- Implement all phase mutations and transitions:
  - answer submit/finalize/forfeit;
  - battle vote/close/reveal;
  - round results/shot list;
  - next round;
  - game over/play again;
  - tick;
  - rematch.
- Implement `toPlayerView` and `toHostView`.
- Implement host controls as controller methods, not player message handlers.
- Add deterministic RNG and fake `now` test helpers.
- Add the full unit test set from `03-technical-spec.md` §16.
- Add privacy tests.

### Acceptance

- All engine tests pass.
- A simulated full game for 3 players and for 8 players finishes with valid results.
- A self-vote, duplicate vote, late answer, or out-of-phase action never changes state.
- View privacy tests fail if authors, tally, or other answers are added to pre-reveal
  views.

## Milestone 3 — protocol and authoritative host session

### Tasks

- Add message unions and zod schemas.
- Build `HostSession`:
  - create code + join room;
  - set up actions and listeners before marking ready;
  - handle hello, rejections, connected presence;
  - validate actions and call engine;
  - tick loop;
  - publish per-player views;
  - host controls;
  - cleanup.
- Build React bindings with `useSyncExternalStore` or an equivalent subscription.
- Build `usePlayerRoom`:
  - join with full room ID;
  - parse host ID;
  - send hello retries;
  - receive/validate snapshots;
  - send actions;
  - handle host-leave.
- Add host single-tab lock.
- Add beforeunload and wake-lock helpers.
- Add debug/test surfaces temporarily if needed; remove or hide them behind dev-only code.

### Acceptance

- A host tab and a player tab connect through the production protocol.
- Lobby appears for the player; host sees the player.
- A player refresh reconnects and receives the same view.
- A new player during a game is rejected.
- The host can start only with 3–8 connected players.
- Message sends are targeted; no snapshot is broadcast.
- A fake player message cannot change scores or phase.

## Milestone 4 — host stage UI

### Tasks

- Build the landing, loading, lobby, and host error states.
- QR panel:
  - QR encodes `origin + /join?room=...`;
  - copy-link button;
  - high-contrast QR with white quiet zone.
- Lobby roster, start rules, host reminders, how-to sheet.
- Answering stage with timer, answer count, Finish-answering dialog.
- Vote stage with prompt/two cards, vote progress, timer; no authors or tallies.
- Reveal stage with author names, counts, points, Next skip.
- Round results with scoreboard, Shot List, all-tie state, Next button.
- Game over with champion, dead last, final standings, Play again/End room.
- Host connection/error states.
- Beforeunload, wake lock, single-tab lock UX.
- Verify host rendering uses only `HostView` for stage-sensitive content.

### Acceptance

- Host flow works with synthetic engine progression and with real players.
- No prompt/answer text appears on stage during answering.
- No author or tally appears during voting.
- Shot List is visible and includes the "shot, sip, or skip" rule.
- The Start button explains why it is disabled.
- QR and invite link work from the deployed HTTPS URL.

## Milestone 5 — player UI

### Tasks

- Missing/malformed invite states.
- Name form, validation, duplicate/name errors, reconnect with saved name.
- Lobby.
- Answering:
  - two prompts;
  - locked/submitted states;
  - character counter;
  - busy/error handling;
  - no edit after submit.
- Voting:
  - select then lock-in;
  - author blocking;
  - locked state;
  - no tallies;
  - send errors.
- Reveal with personal outcome.
- Round results with personal Shot List status and all-tied handling.
- Game over.
- Host-lost, reconnect, rejected, room-full states.
- Mobile layout, safe areas, keyboard-aware controls.
- Reduced-motion support.

### Acceptance

- A complete game can be played on three phone-sized browser contexts.
- A player cannot vote in a battle containing their answer; the UI does not offer it and
  the host rejects it.
- Two-step voting prevents an accidental single tap from locking.
- A network failure while submitting does not discard the typed answer.
- A refresh during answering shows the already-submitted answers locked and the remaining
  prompt editable.

## Milestone 6 — full game integration and polish

### Tasks

- Wire all phases end to end.
- Confirm auto transitions:
  - all answers in → vote;
  - all eligible votes in → reveal;
  - reveal timer → next battle;
  - last reveal → round results;
  - host Next/Finish → next round/final.
- Verify timeout behavior and host "Finish answering now".
- Verify Play again resets everything correctly and retains connected players.
- Complete copy, safety notes, error states, timers, accessibility.
- Add any small animation that doesn't hurt readability.
- Check all 8 player colors and long names/answers.
- Run engine tests and manual smoke tests.

### Acceptance

- Three-player and eight-player games complete from lobby to game over.
- Scoring matches the worked example and all tests.
- The Shot List is correct in unique-minimum, multi-tie, and all-tie cases.
- Host tab close guard works where supported.
- Player refresh works; host refresh loses the game as designed.
- No backend, DB, or hidden persistence was added.

## Milestone 7 — deploy to Vercel

### Steps

1. Push to Git.
2. Vercel → Add Project → import repo.
3. Framework: Next.js; Node 22; build `next build`; output `out`.
4. Set `NEXT_PUBLIC_TRYSTERO_APP_ID` to the production host (for example
   `siplash.vercel.app`). No secrets.
5. Deploy.
6. Confirm the deployment has no Functions being used for game state and that
   `/host`/`/join` load.
7. Verify the production invite URL and QR from a phone.
8. Run the production smoke test below on different networks if possible.

### Acceptance

- Vercel Hobby deployment succeeds from the static export.
- There are no environment secrets.
- Host and players connect using the deployed HTTPS URL.
- The app remains fully usable if Vercel Functions are not available.

## Test matrix

### Automated: engine unit tests

Use Vitest with deterministic RNG and an explicit clock.

| Area | Cases |
|---|---|
| Assignment | P=3..8; 2 answers each; P battles; no self battle; prompt uniqueness; distinct authors |
| Prompt pack | 20 per tier; unique IDs/text; exactly one `{blank}` |
| Names | trim, Unicode, 2/20 boundaries, duplicate case-insensitive, markup as text |
| Answering | normalize, empty, >120, lock, wrong prompt, late, all-in auto transition |
| Forfeits | timer finalization; zero base; still in battle; no double base |
| Voting | eligible list, self-vote, duplicate, unknown, wrong battle, non-current, tie, timeout |
| Scoring | 4-player worked example; tie; zero votes; missing answers |
| Shot list | unique min, multiple min, all tied, no players guard |
| Round flow | three rounds, deadlines, early finish, reveal skip, next round, game over |
| Rematch | prune disconnected, reset all scoring/round state, keep connected players |
| Views | pre-reveal secrets absent; host pre-reveal secrets absent; post-reveal shape |
| Persistence | no engine API writes to localStorage or network |

### Automated: build

- `pnpm build` succeeds with static export.
- `out/index.html`, `out/host.html`/directory, `out/join.html`/directory exist.
- No API route files.
- No dependency on a database/Redis/auth SDK.

### Manual: two-device spike, then full games

Use a laptop host and two phones first, then 8 players if available. Use HTTPS
(production/Vercel preview) for phones. Same-browser testing needs separate profiles or
incognito because Trystero identity is shared per browser profile.

Checklist:

1. Host opens `/host`; QR and link appear; status reaches "waiting for players".
2. Two phones scan; names accepted; host counts 3 players. Third player alone does not
   allow Start.
3. Start; both phones get two prompts; the host stage does **not** show prompts.
4. Submit one answer on a phone; it locks; other prompt still works. Submit both.
5. Let one player time out; their answers show "No answer submitted" in voting.
6. Every battle: each non-author can select and lock a vote; author has no vote; tallies
   are hidden until reveal; host stage has no authors/tallies during voting.
7. Reveal shows authors, counts, winner chip and tie state correctly.
8. Round Results show round points, total points, votes, and Shot List.
9. All-tied Shot List can be simulated with a controlled 3-player all-tie test or engine
   state; verify "Nobody drinks" and no names.
10. Advance through all three rounds; final champion matches total scores.
11. Play again; connected players return to lobby with zeroed scores; a new player can
    join the lobby.
12. Player refresh during answering and during voting resumes the same seat and locks
    already-submitted data.
13. New user tries the invite mid-game; gets "already started".
14. Duplicate name; empty/too-long/emoji/markup names and answers behave correctly.
15. Host closes/reloads: beforeunload guard appears where supported; state is lost,
    as designed. A player sees "host left".
16. Host tab closed warning, wake lock, and single-host-tab lock behave.
17. Test on iPhone Safari and Android Chrome if available.
18. Test one player on cellular and the host on Wi-Fi to see if WebRTC succeeds; document
    the result. If it fails, record the network and add TURN to P1 rather than adding a
    server.

### Manual: capacity and performance

- 8-player room (host + 8 = 9 users). Verify all seats join and the game stays responsive.
- Player view payload is small; inspect one message if needed.
- The host stage stays responsive while 8 players submit rapidly.
- No send loop/polling.

### Accessibility / responsive

- Keyboard-only name, answering, voting, and dialogs.
- Screen-reader announcements for phase changes and errors.
- 320px width, 390px width, tablet, 1024×768 host, 1440×900 host.
- Reduced-motion mode.
- Text remains legible at 200% zoom.

## Known pitfalls for the implementer

- **React StrictMode** may run effects twice in development. Two simultaneous
  `joinRoom()` calls for the same room throw. Make session creation cancellation-safe and
  leave the room on cleanup.
- **Static export:** `useSearchParams()` needs a Suspense boundary. Do not add dynamic
  server routes.
- **Host identity:** use the full `roomId` from `getSelf()` for the invite. A player who
  joins with only the base code will fail role verification.
- **Targeting:** every game message uses `{target: userId}` or `{target: hostId}`. Never
  broadcast snapshots.
- **Host controls:** they are local methods on the session. Do not expose them as message
  types that players can send.
- **Own battle:** eligibility is structural (authors excluded), not based on UI state.
  Re-check it on the host.
- **Messages:** validate every player message with zod and limit lengths. Use the
  context's verified userId, not a userId inside the payload.
- **Stale closures:** engine handlers registered in effects must call the current session
  object via a ref. Do not capture the initial state in a trystero listener.
- **Timers:** use absolute deadlines and the host clock. Do not decrement a local counter
  as truth, and do not let a player's clock drive phase changes.
- **Player refresh:** Trystero identity persists. The player page should auto-hello again
  with the saved name so the host can resend state.
- **Host refresh:** state is gone. Do not half-implement localStorage recovery; that is
  P1.
- **Host and player in one browser profile:** same identity. The host must reject a
  player hello with the host's userId as `host_cannot_play`.
- **Trystero Node requirement:** v0.27 requires Node 22+. Set Vercel Node 22.
- **Signaling:** default Trystero uses public relays. A network that blocks them will fail
  before WebRTC. Do not blame the UI.
- **WebRTC:** HTTPS is required for phone testing. A LAN IP over HTTP is not reliable.
- **No fallback:** do not quietly add an API route, Redis, or a socket server when
  something fails. Report the issue and re-evaluate architecture.

## Definition of done

1. Static Next.js export builds and deploys on Vercel Hobby with no runtime secrets.
2. No API routes, server actions, DB clients, or game state outside the host tab.
3. A 3-player and an 8-player game complete with correct scoring and Shot Lists.
4. Private answer data is not sent to a player before reveal.
5. The host is a verified admin; players cannot send accepted state or invoke host
   controls.
6. Voting rules are enforced on the host, including no self-votes in P=3.
7. Timer expiry, no-answer forfeits, and early transitions work.
8. Player refresh reconnects; host refresh is guarded and loses state by design.
9. Shot List/safety copy is visible everywhere required.
10. The player UI works on a phone; the host stage is readable on a laptop/TV.
11. Unit tests, engine privacy tests, and the manual checklist pass.
12. No P1 feature was added at the expense of the above.

## If time is short

Keep in this order:

1. transport spike and role authority;
2. engine correctness/privacy;
3. complete 3-round host + player flow;
4. Shot List and safety copy;
5. static Vercel deploy.

Drop from the end: polish animations, extra microcopy, optional sound, any P1 feature.
Never drop host validation, non-broadcast snapshots, no-self-vote enforcement, or the
static/no-backend constraint.
