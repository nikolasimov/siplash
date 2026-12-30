# Siplash

Siplash is a 3–8 player party game built as a fully static Next.js app. The host browser
is the authoritative game engine and players connect directly over Trystero WebRTC.

## Run locally

Requirements: Node.js 22+ and pnpm.

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000/host` for local UI testing. A localhost invite only resolves
on the computer running the app; it will not open the host on a phone. For phone play, use
the deployed HTTPS URL: plain HTTP LAN addresses are not a reliable secure context for
WebRTC. A player on the same computer must use a separate browser profile because the
host and player share a Trystero identity within one profile.

## Test and build

```bash
pnpm test
pnpm lint
pnpm build
pnpm preview
```

The build exports the app to `out/`. It contains no API routes, server actions, database,
or runtime game server.

## Deploy to Vercel Hobby

1. Import the repository as a Next.js project.
2. Set Node.js to 22.
3. Build with `pnpm build`.
4. Optionally set `NEXT_PUBLIC_TRYSTERO_APP_ID` to the production app ID.
5. Deploy the static export. Vercel has no runtime environment secrets for the game.

## Architecture

- The host browser owns room state, timers, prompts, answers, votes, and scoring.
- Player messages are validated and targeted to the host.
- Host snapshots are targeted to each individual player.
- No answers or vote tallies are included in pre-reveal player views.
- Closing or refreshing the host tab ends the game. Player refresh reconnects through
  their persistent Trystero identity.

## Drink characters

The ten selectable drink characters use individual transparent PNGs bundled under
`public/characters/`; nine are cropped from the supplied mascot sheet, and Vodka Ice
uses the existing bundled art.
The roster is Beer Mug, Wine Bottle, Champagne, Margarita, Whiskey Flask,
Tequila / Mezcal, Rum Pirate, Sake / Jug, Vodka Ice, and Herbal Liqueur.
