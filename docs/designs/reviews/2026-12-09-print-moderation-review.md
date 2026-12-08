# Review: Moderators can remove a community print

Reviewer: goldfish (zero context) · 2026-12-09 · Verdict: **GO-WITH-CHANGES**

## 1. What changes
- devvit.json gets a moderator menu item on the subreddit and `forms.removePrint → /internal/form/remove-print`.
- `/internal/menu/prints` shows a `select` form with the 25 newest prints.
- A new `/internal/form` route group calls `removeArt`: DEL `fc:art:{id}`, then ZREM from top, new and by:{maker}.
- The client doesn't change. Removed prints drop out of `/api/arts` and `readArtsById`, and `submitFit` already rejects them (game.ts:237-239).

## 2. Critique
**Verified correct**
- `location: "subreddit"` and `forUserType: "moderator"` are valid (config-file.v1.json:738-747).
- The `forms` key and path are valid (config-file.v1.json:799-805). `showForm.name` must match that key (blocks.template.js:112).
- The select shape matches `SelectField`, and its value is `string[]` (form.d.ts:74-77, getFormValues.js:15-16).
- **Request body:** `fetchWebbit(endpoint, ev.values, …)` (blocks.template.js:67) POSTs the flat values as JSON, so the body is `{"id":["p…"]}`, not wrapped in `{values}`. Context headers are forwarded.
- **Response:** a JSON object with only `navigateTo`, `showToast`, `showForm` or `showWebView` (blocks.template.js:78-85).

**Wrong or risky**
1. **Non-2xx swallows the toast.** `fetchWebbit` throws when `!rsp.ok` (fetch-webbit.js:43). menu.ts:16 and menu.ts:31 already return 400 with a toast, and those toasts never show.
2. **Many prints.** With only the 25 newest, an older "Most worn" offender can't be reached. Use top ∪ new, deduped. Put the date or id in each label, because moderators can't see the pixels in a form and names can repeat.
3. **Already removed / double submit.** If the art is gone there's no `by`, so `fc:arts:by:*` stays dirty. Still ZREM top and new and toast "Already removed". Normalise with `Array.isArray(v) ? v[0] : v`, check `isArtId`, and reject `[]`.
4. **A removed print can come back.** `payRoyalties` does GET then SET on `fc:art:{id}` and ZINCRBY on top (game.ts:541-545). A removal between the submit check and the payout recreates the print. Add a tombstone hash `fc:arts:removed` (id → {mod, at}) and check it in `loadArts` (game.ts:587-595) and `payRoyalties`. It also works as an audit log.
5. **Security reasoning is off.** `forUserType` only hides the menu item. The real protection: web views can only call `/api/` (config-file.v1.json:554), and form submits need a per-user grant that lasts 600 s (ui-event-handler.js:53, form-submit-grants.js:2). So a non-moderator can't reach the endpoint today. Still add a `getModPermissionsForSubreddit` re-check (reddit/models/User.d.ts:199).

**Edge cases (acceptable, but document them)**
- Cached clients: `ARTS` never deletes (wardrobe.ts:609-610) and `/api/arts` loads once per session (game.tsx:1838-1846). The print stays wearable, even as the default pick (game.tsx:1247), until reload. After that, submit fails.
- Fits that wear it: after a reload `readArtsById` drops the id (api.ts:108, api.ts:154), `artTexture` returns null (doll.ts:537-538, doll.ts:5855-5856), and the garment shows its base colour in both the doll and the runway viewer. The comment image still shows the print. A moderator *removing* the comment may not fire `onCommentDelete` (triggers.ts:23); unverified.
- Drafts keep the dead id. The garment shows base colour and submit fails.
- Royalties already paid stay with the maker.

## 3. Missing for implementation
- `removeArt(id, mod)` signature and return (`ArtDef | null`) in game.ts. Real `zRem` takes an array.
- Route file name and the mount line (index.ts:12-14).
- Test plan: the harness mounts only `/api` (.harness/dev.ts:17) and the mock Redis lacks `del`. Unit-test `removeArt`, including the race and the already-removed case.
- A cap on label length.

## Must-fix
1. Return 200 for every UiResponse, errors included.
2. Build the picker from top ∪ new with labels that can be told apart.
3. Make removal idempotent with defensive value parsing.
4. Add a tombstone so `payRoyalties` can't revive a print.
5. Re-check moderator status and log removals.
