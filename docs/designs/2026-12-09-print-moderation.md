# Moderators can remove a community print

Status: draft for review · Author: Jeonsubb · 2026-12-09

## Why
Community prints are user-generated pixel art (12×12, garment palette) that anyone can wear. Devvit's rules
expect moderators to be able to act on user-generated content. Today there is no way to remove a print:
`fc:art:{id}` lives forever and shows up in "Most worn" and "New" for everyone.

## What exists
- Storage (`src/server/core/game.ts`): `fc:art:{id}` (JSON ArtDef: id, name, px, by, at, uses),
  sorted sets `fc:arts:top` (by uses), `fc:arts:new` (by time), `fc:arts:by:{user}`.
- `submitFit` already rejects a look that wears a print whose `fc:art:{id}` is gone
  ("One of your prints was removed. Pick another.").
- Client `artTexture()` in `three/doll.ts` returns `null` for an unknown print id, so a garment wearing a
  removed print renders in its base colour (no crash). Already-posted fit pictures are Reddit comments and
  are moderated by Reddit's own tools.
- Moderator menu items live in `devvit.json` → `menu.items`, handled in `src/server/routes/menu.ts`
  (`/internal/menu/*`), returning `UiResponse`.

## Design
1. `devvit.json`:
   - menu item `{ label: "T.P.O: remove a community print", description: "Pick a print to take down",
     location: "subreddit", forUserType: "moderator", endpoint: "/internal/menu/prints" }`
   - `"forms": { "removePrint": "/internal/form/remove-print" }`
2. `POST /internal/menu/prints` → reads the 25 newest ids from `fc:arts:new` and their ArtDefs, returns
   `{ showForm: { name: 'removePrint', form: { title: 'Remove a community print', fields: [ { type: 'select',
   name: 'id', label: 'Print', options: [{ label: '“<name>” by u/<by> · worn <uses>×', value: id }],
   required: true } ], acceptLabel: 'Remove' } } }`. Empty list → `showToast: 'No community prints yet'`.
3. `POST /internal/form/remove-print` (new route group mounted at `/internal/form` in `src/server/index.ts`)
   with body `{ id: string[] | string }` (select values arrive as an array) → `removeArt(id)`:
   `DEL fc:art:{id}`, `ZREM fc:arts:top id`, `ZREM fc:arts:new id`, `ZREM fc:arts:by:{by} id`.
   Returns `{ showToast: 'Removed “<name>”' }`. Only moderators can reach it (menu `forUserType`), and the
   handler re-checks nothing else.
4. Client: no change. Removed prints disappear from the Prints tab on next load; players wearing one get the
   existing submit error.

## Out of scope
Player-side "report" button, automatic filters.

## Test plan
Type check and build. Mock: create a print, call the handler with its id, `/api/arts` no longer lists it,
`/api/submit` with a look wearing it fails with the existing message. Real: on r/fitcheck_daily_dev open the
subreddit menu as moderator, remove a test print.

## Risks
- Form field and response shape must match `@devvit/shared-types/shared/form.d.ts`; verify the `select`
  field type and how values are posted before shipping. If forms misbehave on Reddit, remove the menu item
  (no data path depends on it).

## Review response (after goldfish review, GO-WITH-CHANGES)
All five must-fix items adopted:
1. Every menu/form handler returns HTTP 200 with a `UiResponse`, errors included (also fixes the two existing
   400 returns in `menu.ts`, whose toasts never showed).
2. Picker = `fc:arts:top` (15) ∪ `fc:arts:new` (25), deduped, labels `“name” by u/maker · worn N× · Mon D · id`
   capped at 80 chars.
3. `removeArt(id, mod): Promise<ArtDef | 'gone' | 'bad'>` is idempotent: value parsed with
   `Array.isArray(v) ? v[0] : v`, checked with `isArtId`; if the art is already gone it still ZREMs top/new and
   answers “Already removed”.
4. Tombstone hash `fc:arts:removed` (id → `{mod, at}`), checked in `loadArts` and `payRoyalties` so a payout
   racing a removal can't recreate the print. Doubles as the audit log.
5. The form handler re-checks that the caller moderates the subreddit
   (`reddit.getCurrentUser()` → `getModPermissionsForSubreddit`), and logs every removal.
Known and accepted: an open client keeps a removed print in its in-memory cache until reload; submit then fails
with the existing message.
