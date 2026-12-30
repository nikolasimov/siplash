# Siplash architecture

This document explains why the game has no server, what runs where, and which failure
modes are accepted. It is the most important document to read before coding.

## 1. Requirements

### Functional

- 3–8 phones plus one host screen.
- Shared, consistent game state for a 12–18 minute game.
- Private prompts and answers: a player must not receive another player's answer before
  the battle is revealed.
- Authoritative scoring and voting rules.
- Works on modern mobile browsers and a laptop/TV browser.

### Hard technical constraints

1. **No database**, including no Redis/KV/Blob or other hosted state store.
2. **Free Vercel deployment**, specifically the Hobby plan.
3. No server to operate.
4. No accounts or login system.

## 2. Why there is no authoritative Vercel backend

It is tempting to build Next.js API routes that read and write a room object in memory.
That does not work reliably on Vercel:

- Vercel Functions are request-scoped. There is no guarantee that the next request for a
  room reaches the same warm instance.
- A WebSocket connection is served by one function invocation. Vercel now supports
  WebSocket connections, but a room still needs a place where every participant's
  message and presence can be seen by all instances. Vercel's own realtime guidance
  points out that clients in the same room can land on different function instances and
  that the room's messages/member list need a shared store.
- The Hobby plan has a 300-second maximum function duration. A 15-minute party game cannot
  be one invocation.
- On the free plan there is no durable, globally shared runtime memory.

The only way to make server-authoritative rooms work on Vercel without a DB is to add a
hosted state store. That would violate constraint 1.

So the authoritative process is moved to the device that is already open for the whole
game: **the host browser**.

References:

- [Vercel Functions limits](https://vercel.com/docs/functions/limitations)
- [Publish and subscribe to realtime data on Vercel](https://vercel.com/kb/guide/publish-and-subscribe-to-realtime-data-on-vercel)
- [Trystero](https://github.com/dmotz/trystero)

## 3. Chosen architecture

```
┌──────────────────────────────────────────────────────────────┐
│                     Vercel Hobby (free)                      │
│  Static Next.js export. HTML, CSS, JS, prompt JSON.          │
│  No API routes. No server actions. No functions. No state.   │
└──────────────────────────────────────────────────────────────┘
             │                                      │
             │ HTTPS load                           │ HTTPS load
             ▼                                      ▼
┌──────────────────────────────┐       ┌──────────────────────────────┐
│ Host browser                 │       │ Player phone (× 3–8)         │
│ • authoritative game engine  │       │ • thin client                │
│ • timers and scoring         │       │ • renders a filtered state   │
│ • all answers and votes      │       │ • sends actions              │
│ • host-stage UI              │       │ • never computes scores      │
└──────────────────────────────┘       └──────────────────────────────┘
             \                                      /
              \       Trystero WebRTC room        /
               \   (encrypted data channels)     /
                \    signaling via relays       /
                 ▼                               ▼
        ┌────────────────────────────────────────────┐
        │ Public signaling relays (Nostr, etc.)      │
        │ See encrypted handshakes only.             │
        │ No game state, no answers, no database.    │
        └────────────────────────────────────────────┘
```

- **Vercel** serves static assets only. It has no game data.
- **Host** is the server. It creates the room, joins Trystero, holds engine state, and
  broadcasts personalized snapshots.
- **Players** connect to the host through Trystero and send actions. They do not connect
  to Vercel for game state; there is no game API.
- **Trystero relays** are used only for WebRTC signaling. Once peers are connected, game
  state flows directly browser-to-browser. No relay stores room state.

### Consequences accepted for v1

- Host tab is a single point of failure. Closing or reloading it loses the game.
- Host device must stay awake and connected.
- Player and host must be able to establish a WebRTC path. Some corporate/carrier NATs
  can block peer-to-peer connections without TURN.
- Joining uses a QR/link carrying the host's identity. A typed short room code is not
  supported. See §5.
- There is no server-side audit log, analytics, moderation, or room lookup.

These are not bugs to "fix" by throwing in a database. They are the price of the two hard
constraints.

## 4. Transport: Trystero

Use **Trystero 0.27.0** (`npm i trystero@0.27.0`). It is a TypeScript/WebRTC library
designed for serverless P2P apps. Key capabilities used here:

- `joinRoom()` discovers peers through public signaling networks. No account or backend.
- Verified `userId`s derived from browser keypairs. Identity persists across refreshes.
- The `roles()` plugin gives the host cryptographically verified admin authority. A room
  created with `selfAsAdmin: true` gets a room ID of the form
  `<baseRoom>~<hostUserId>`; guests can verify the host from that ID alone.
- Admin-only actions reject forged state from players, even if a player modifies their
  client bundle.
- `makeAction().send(data, {target: userId})` sends a direct message to one verified
  user. Actions are serialized, encrypted, and chunked by the library.
- `maxUsers` caps unique users in the room.
- `onUserJoin` / `onUserLeave` provide presence.

The exact Trystero calls are specified in `03-technical-spec.md`; the important design
decisions are:

1. Use **Trystero actions**, not `makeState` shared room state, for all game data.
   Shared room state would broadcast answers to everyone and make hidden-information
   leaks unavoidable.
2. Host-to-player messages use the `host` action, role-restricted to `admin`. Only the
   host can produce a state snapshot that other peers will accept.
3. All host-to-player snapshots are **targeted** messages, never broadcasts. Each player
   only receives their legal view.
4. Player messages are targeted to the host and treated as untrusted input.
5. Do not enable the `scale()` plugin. Rooms never exceed 9 users; a direct mesh is
   better.
6. Do not rely on Trystero's shared room state for persistence or host recovery. It is
   not used in v1.

## 5. Room identity and joining

The host creates a room with:

```ts
joinRoom(
  {
    appId: APP_ID,
    use: [roles({selfAsAdmin: true})],
    maxUsers: 9,
  },
  baseRoomCode,
)
```

`room.getSelf()` returns a room ID like `ABC123~<hostUserId>`. The suffix is the host's
verified identity. The host displays an invite URL:

```
https://<deployment>/join?room=<encodeURIComponent(fullRoomId)>
```

Players join with `roles()` and the full room ID. Their browser can verify that the
suffix is the host, so an ordinary player cannot become admin or send accepted snapshots.

### Why no typed six-character code?

The host's identity is 22 base62 characters and must be present for role verification.
A short code alone would not let a player distinguish the real host from an impostor, and
there is no database or lookup service to map `ABC123` to the host's ID. That is why v1
joins by QR code or link.

If a typed code is required later, the two realistic options are:

- add a lookup store (disallowed by the current constraints), or
- design a short code as a verifiable fingerprint of the host's public identity. That is
  feasible but adds custom cryptography and UX work; keep it out of v1.

The base room code is still present inside the room ID. It can be shown to the human as a
label, but the join page must **not** offer a "type this six-character code" field.

### Room size

`maxUsers: 9` counts unique users, not tabs. The host counts as one user, leaving eight
seats. The host should also enforce 3–8 accepted players in its engine, since `maxUsers`
is advisory.

## 6. State ownership and trust boundaries

### Host browser

Owns the full `RoomState`:

- players, names, colors, scores, connection status;
- prompts, assignments, answers, forfeits;
- battles, votes, battle winners, deadlines;
- round shot lists and final standings.

All mutations run in the host's pure engine. The host is the only component that:

- creates prompts and assignments;
- accepts/rejects answers;
- validates votes and eligibility;
- calculates points;
- decides phase transitions.

Host controls are local React/engine calls. No player can invoke them.

### Player browser

Owns almost nothing. It:

- joins the WebRTC room and gets a verified Trystero `userId`;
- sends a `hello` with a display name;
- renders the personalized `PlayerView` received from the host;
- sends `submit_answer` and `vote` actions;
- keeps a local clock offset only for drawing the countdown.

Players never receive the full state, never compute scores, and never receive other
players' answers during the answering phase.

### Host screen

The host screen is the stage. Even though the host technically has all data, the stage
component must not display:

- prompt text or answer text while players are answering;
- author names during voting;
- vote tallies before reveal;
- which way an individual player voted.

The host screen intentionally has no player voting controls.

### Trust model

- The host is trusted. It can see all answers and, as the game master, can see the full
  state. There is no anti-cheat protection against the host; do not imply there is.
- Players have verified Trystero identities and can only send actions. The host rejects
  invalid phase/state/eligibility combinations.
- A player who modifies their client can send garbage; the host validates it and ignores
  it. It cannot award itself points because scores are never accepted from players.
- A player cannot send an accepted snapshot because the `host` action is admin-only and
  player clients ignore non-host senders.
- The host's browser is a single trust anchor. There is no host migration.

## 7. Hidden information and personalized views

This is the most important correctness requirement after "does multiplayer work".

No shared room state is used. The host builds one view per player and sends it privately.

| Phase | What a player may receive | What must be withheld |
|---|---|---|
| Lobby | Public player list, own name, join status | Nothing important; no other data exists yet |
| Answering | Own two prompts, own submitted answers, timer | Every other player's prompts and answers; pairings |
| Battle Vote | Current battle's prompt, both answers, label A/B, whether own answer is in the battle, own vote status | Author names, vote counts, other players' votes, future battles |
| Battle Reveal | Current battle's full result, authors, counts, points | Future battles; other players' votes as individual choices (not shown in UI) |
| Round Results | Standings, shot list, own result | Nothing beyond what is shown to the table |
| Game Over | Final standings, champion, own rank | Nothing |

The full-state-to-view mapping is specified in `03-technical-spec.md`.

If a player is one of the two authors in the current battle, they still receive the prompt
and both answers but have `canVote: false`. Authors may be able to recognize their own
answer; that is unavoidable and acceptable. They must not be able to submit a vote.

## 8. Timing and state synchronization

### Who owns the clock?

The host only. React and browser timers on players are for display.

- Transitions use absolute epoch-millisecond deadlines stored in host state.
- The host runs a single tick loop (roughly 250–1000 ms) and also ticks on incoming
  actions and host controls.
- Players receive `hostNow`, `phase`, and `phaseEndsAt` in each snapshot. They compute
  their own countdown as:

  `remaining = phaseEndsAt - (Date.now() + clockOffset)`

  where `clockOffset` is derived from `hostNow - Date.now()` at snapshot receipt.
- The network latency is not corrected. A countdown may be off by a fraction of a second;
  the host remains authoritative.
- Clients never send "the timer expired". They only re-render when the next snapshot
  arrives.

### Updates

- No polling.
- The host sends a fresh personalized snapshot to each connected, accepted player whenever
  the room revision changes (plus on a player reconnect or hello).
- A snapshot includes a monotonically increasing `revision`. Players ignore an older
  revision than the one they have.
- Browsers throttle background timers, but the host's deadlines are absolute and the game
  state remains valid. The host should use a visible tab and discourage screen sleep.
- When a player disconnects, the host does not block on them. Timers handle absent
  answers/votes. The host can continue as soon as the phase's normal condition is met.

## 9. Presence, hello, and reconnection

Trystero gives stable browser identities. The game uses no separate session token.

### Player join

1. Player opens `/join?room=...`, enters a name, and connects to the Trystero room.
2. Player sends `hello { protocol, name }` to the host's verified userId.
3. If this userId is already a player, the host treats it as a reconnect and sends the
   current view. A name in the hello is ignored for an existing player.
4. If the room is in the lobby, the host validates the name, assigns a color, adds the
   player, and sends the lobby view.
5. If the room is already in a game and the user is unknown, the host sends
   `rejected { code: "in_progress" }`.
6. If the room is full, the host sends `rejected { code: "room_full" }`. Trystero's
   `maxUsers` may reject the connection even earlier.

The player client retries `hello` every ~1.5 seconds until it gets a state snapshot (or a
terminal rejection). This handles a player opening the page before the host has finished
joining. Once accepted, it stops retrying.

### Player refresh

- The same browser/profile gets the same Trystero `userId` after reload.
- The player reconnects, sends hello, and the host recognizes the userId.
- The host resends the current view, including the player's submitted answers or locked
  vote if they exist.
- A second tab for the same player is treated as the same user. The host stores only one
  vote per user; Trystero sends target messages to the user's tabs.

### Player leave

- `onUserLeave` marks `connected = false` for UI/presence purposes.
- The player is not removed from an in-progress game. Their answers and votes stay as-is;
  missing answers become forfeits at phase end.
- If they return before the game ends, they resume.
- In the lobby, disconnected users are pruned when the host starts a game or presses Play
  again, so ghosts cannot take automatic losses.

### Host leave

- If the host tab goes away, there is no authoritative state and no host migration.
- Players should show a clear "Host connection lost. The host's screen is the game server
  for this room." banner and stop local countdowns from advancing.
- The host page adds a `beforeunload` confirmation and requests a Screen Wake Lock while
  it is active. These are damage-control measures, not recovery.
- V1 does not save host state to localStorage. Host refresh recovery is a P1 feature that
  needs a careful reconnect protocol.

## 10. Failure modes and limitations

| Failure | Impact | V1 behavior |
|---|---|---|
| Host tab closed/reloaded or device sleeps long enough to discard the tab | Game lost | Show unload warning; wake lock; no recovery. |
| Host browser backgrounded | Timers may be throttled | Absolute deadlines mean the host catches up when it resumes. Wake lock recommended. |
| Player drops | No answer/vote from them | Timer closes phase; reconnect can resume if before the deadline. |
| Signaling relay unreachable | No peers can discover each other | Show "Can't reach the party network"; retry. Vercel cannot fix this because it is only static hosting. |
| WebRTC blocked by NAT/firewall | Peer connections fail | Show an explicit connection error suggesting the same Wi-Fi. V1 has no TURN server configured. A P1 can add optional TURN config. |
| Host identity cleared or different browser | New host ID; old invite does not work | Start a new room. |
| Player clears site data | New identity; game sees a new user | Rejoin only in lobby; old seat stays. |
| Vercel project unavailable | App cannot load | Static host dependency. No game data is lost on Vercel because none is stored there. |
| Accidental duplicate host tab | Two authorities for one room | Host page must use a single-tab lock (Web Locks API) and refuse to run a second host. |

Do not silently add a server fallback. A fallback requires a new architecture decision and
a change to the "databaseless" requirement.

## 11. Security, privacy, and moderation

### Access control

- The invite link is the admission capability. Anyone with it can join. There are no
  passwords or accounts.
- `maxUsers: 9` and the host's 8-player check cap the room.
- The host is a cryptographically verified admin. Player identities are verified by
  Trystero. This prevents casual impersonation.
- Unknown users who connect before the game starts but never send a valid hello are not
  players. They may still occupy a Trystero seat; v1 does not implement kick/ban. P1 can
  add lobby moderation using Trystero roles.
- The host can end the room at any time.

### Data

- No game data is sent to Vercel. It is served as static code.
- Game state and answers live in host browser memory.
- Signaling relays see encrypted connection handshakes, not answers.
- No analytics, no cookies for tracking, no account data. The only persistent local data
  should be Trystero's identity plus the player's saved display name for convenience.
- Because nothing is stored in a database, closing the host tab erases the game.

### Moderation

- Prompt content is curated in the repo and checked in tests.
- Player answers are user-generated and unmoderated. This is intentional for a
  friend-group party game.
- Do not build a public lobby or public matchmaking on this foundation. The host can end
  the room if the group is not fun.
- The host stage may show offensive player answers because that is the game. That is a
  social risk, not a data breach.

## 12. Vercel deployment

### Static export

Use the Next.js App Router with static export:

```ts
// next.config.ts
const nextConfig = {
  output: 'export',
  images: { unoptimized: true },
}

export default nextConfig
```

Implications:

- No API route handlers, server actions, middleware with server logic, or dynamic server
  rendering.
- Use a single `/host` page and a single `/join` page with a `?room=` query parameter. Do
  not create `/room/[code]` server routes.
- `useSearchParams()` must be wrapped in `<Suspense>`.
- No `next/image` optimization; use plain `<img>` if images are ever needed.

### Steps

1. Push the repository to GitHub (or another Vercel-supported Git host).
2. Import the repository in Vercel Hobby.
3. Framework preset: Next.js.
4. Build command: `next build`.
5. Output directory: `out` (Vercel detects it when `output: 'export'` is configured).
6. Node.js version: 22.
7. Environment: none required at runtime. Optionally set
   `NEXT_PUBLIC_TRYSTERO_APP_ID` at build time to the production origin, e.g.
   `siplash.vercel.app`, so it is globally unique.
8. Deploy. Verify the deployed page itself, then the QR/link flow on a phone.

No Vercel Functions are used. The app should still deploy if functions are disabled.

### App ID

Trystero's `appId` is a public namespace, not a secret. Use a stable, globally unique
value, preferably derived from the production domain, e.g. `siplash.vercel.app`. Do not
change it casually: Trystero identities and room namespaces are derived from it. In a
static build, `NEXT_PUBLIC_TRYSTERO_APP_ID` is inlined at build time.

## 13. If the constraints change

If the user later accepts a hosted store, the simplest alternative is still:

- Next.js on Vercel,
- room state in a free Redis/KV store with TTL,
- server-authoritative actions with optimistic locking/Lua,
- polling or a realtime service.

That redesign is deliberately out of scope here. Do not partially mix it into this
implementation (for example, adding "just a small API route to save state") because it
would invalidate the privacy and authority model.

## 14. Implementation guardrails

- No `app/api/**`, no `pages/api/**`, no server actions, no database dependencies.
- No `socket.io`, no Socket.IO server, no separate game server.
- No `makeState` for answers or votes.
- Never broadcast the full game state.
- Never let players send scores, phase changes, assignments, or host controls.
- Host is the only authority. Clients validate responses only for safety and rendering.
- The host page's state must be held in a ref/controller, not reconstructed from React
  render closures on every event.
- The player page should be usable without any host state except its latest snapshot.
- The game must continue to work if a player disconnects; timers are not waiting on
  network presence.
