# Notes for coding agents

T.P.O is a Devvit Web app (`fitcheck-daily`) that runs inside a Reddit post. Read `docs/HANDOFF.md` before changing anything: it has the design decisions, the local mock harness and the checks to run after a change.

## Stack

- Client: React 19, three.js, Vite. Two entry points: `src/client/splash.html` (feed card, keep it light) and `src/client/game.html` (the game).
- Server: Hono on Devvit's Node runtime, Redis, media uploads, scheduler, triggers. Access `redis`, `reddit`, `context` via `@devvit/web/server`.
- Shared: `src/shared` (catalog, situations, style, validation, economy).

## Rules

- Use `navigateTo` from `@devvit/web/client`, not `window.location`.
- No `window.alert`: use `showToast` / `showForm`.
- No inline `<script>` in HTML entry points.
- Every outfit and purchase is validated on the server; keep it that way.
- Internal ids stay `fitcheck-*` / `fc:*` (Redis and localStorage); the player-facing name is T.P.O.

## Commands

- `npm run test:types`, `npm run lint`, `npm run test:unit`, `npm run build`
- `npm run dev` for a playtest on Reddit
