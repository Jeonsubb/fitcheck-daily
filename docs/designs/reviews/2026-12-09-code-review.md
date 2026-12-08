# Code review: 8aeb57b "Judging polish …" (goldfish)

Checks run on HEAD: `npx tsc --build` OK, lint 0 errors, `test:unit` 8/8, `build` OK. devvit.json validates against `config-file.v1.json` (ajv). Line numbers are HEAD. The working tree has an uncommitted Intro "fit/fits" fix that is not part of this commit.

## BLOCKER
None.

## SHOULD-FIX
1. **The feed card stops working if /api/splash fails.** `splash.tsx:33` sets `d=null` on error, and `:95` then shows a disabled `…` button forever. Before this commit the button still opened the game.
   Fix: add a `failed` state, set it when `!r.ok` and in `.catch`. Render the disabled button only for `!d && !failed`. When `failed`, show `<button className="go" onClick={expand}>Open T.P.O ▸</button>`.
2. **A practice round can trap the player.** The editor's only way out is `Runway (N)`, shown only when `data.mine || data.entries > 0` (`game.tsx:926`). `Finish ▸` stays disabled until every rule passes (`:934`), and the practice note (`:950`) hides `Still needed: …`. On a closed post with no fits, a judge waits up to 3 minutes.
   Fix: show the button when `practice` too, labelled `← Results`, and have it call `setPractice(false)`. Keep the `Still needed: X ·` hint in practice, or let `Finish` work at any time in practice.
3. **Practice overwrites the real draft.** `startPractice` (`game.tsx:327`) writes a new wardrobe with a fresh `at`. The effect at `:251-266` then saves it to localStorage and `fc:draft:{user}`, both per user, not per post. Someone mid-round on today's post who tries an old post comes back to the practice outfit, possibly wearing an animal they haven't bought.
   Fix: add a `practiceRef` and `if (practiceRef.current) return;` before both writes. Restore the wardrobe from a copy taken in `startPractice` when practice ends.
4. **Prints can be published from closed posts, and each old post gets its own quota.** Practice makes the Prints panel reachable on closed posts. `/api/art` (`api.ts:272`) counts against `dayForCurrentPost()`, so every closed post grants a fresh `MAX_PRINTS_PER_DAY`. It is also a server write, despite the "nothing is posted" copy.
   Fix: `createArt(todayNumber(), …)`, or hide Publish in practice.

## NIT
- `game.tsx:323-327`: tapping `Runway (N)` mid-practice leaves `practice` on, and "Try it" then wipes the outfit (fixed by #2).
- `game.tsx:666`: the header says "today's situation" during practice on an old post.
- `game.tsx:1923`: the footer countdown never ticks and reads `00h 00m` after midnight on a stale open post. Show `crown at 00:00 UTC` when ≤ 0.
- `game.tsx:1920`: shows "👑 1 crowns". Singularize it.
- `game.tsx:490/1758`: the `initial` prop is always `null` now. Remove it.
- `splash.tsx:100`: the design's navigateTo→expand fallback is missing. Use `try { navigateTo(url) } catch { expand(e) }`.
- `api.ts:121`: reuse `resolveDay(day)`'s return value instead of a second `readWinner`.
- `game.ts:243`: the submit print check ignores the tombstone. A `payRoyalties` racing `removeArt` can re-`set` `fc:art:{id}`. Also check `hGet(artsRemoved, a)` there.
- `menu.ts:75`: `.slice(0,80)` can cut an emoji in half. Use `Array.from(s).slice(0,80).join('')`.

## Verified OK
- **Practice can't post or start a round.** The practice confirm branch (`:389`) comes before the posting branch (`:433`), so it can't reach `post()`. It never calls `/api/start`.
- **The editor resets between rounds.** It remounts on each Results ↔ Try it (`fired` resets, the doll is disposed, music stops). At 0:00 it finishes without the human swap.
- **One dialog at a time.** ResultCard renders instead of RewardCard. The reward follows after "See the runway".
- **Join** is hidden when logged out, and `joined` is set only on success.
- **Own fit in the viewer** opens its comment.
- **Closed-runway footer:** Try it + today CTA, with My fit hidden.
- **todayLink** never throws and builds the URL correctly by stripping `t3_`.
- **Extra Redis reads** happen only on closed posts.
- **/api/submit extras** are best-effort.
- **Menu and form handlers** return HTTP 200 on every path, re-check the moderator, and parse the select array.
- **`removeArt`** is idempotent, and the tombstone is honoured in `loadArts` and `payRoyalties`.
- **Hooks:** no conditional hooks and no new unkeyed lists.

## Verdict
**SHIP-AFTER-FIXES.** #1 and #2 are small and should land before judges arrive. #3 and #4 can follow.

## Response (Jeonsubb, same night)
Fixed before shipping to r/TPOdaily:
1. Feed card: a failed `/api/splash` now shows `Open T.P.O ▸` (expands the game) instead of a dead `…`.
2. Practice: the editor always shows `← Results` during practice; `Results` / `← Results` end practice.
3. Practice no longer writes the local or server draft (`practiceRef`), and the real wardrobe is restored when
   practice ends (checked in the mock: localStorage unchanged during practice, restored after).
4. `/api/art` counts the print quota against `todayNumber()`, not the post's day.
NITs fixed: `👑 1 crown` singular in the runway footer; submit also rejects a print with a tombstone; picker labels
are cut by code point. Left as is: header sub-label during practice (hidden on phones), non-ticking footer
countdown, unused `initial` prop, double winner read on `/api/init` (one extra GET on closed posts only).
