# Review: Back issues

**Verdict: GO-WITH-CHANGES**

The concept fits the game, and the referenced server identifiers are real: `keys.posted(day)` and `keys.entries(day)` are defined in `src/server/core/game.ts:33,40`; `readWinner`, `dayForCurrentPost`, and `dayInfo` exist at `:82,355` and imported by `src/server/routes/api.ts:4-28`. `todayLink()` is in `src/server/core/post.ts:28-48`, and `context.subredditName` is used there (`:33`). No naming mismatch in the proposal.

**Must fix before coding:**

1. **Do not key the archive's timeline off the viewer's `todayNumber()` alone.** The app epoch is Dec 7, and `dayNumberFor()` clamps every earlier date to day 1 (`src/server/core/day.ts:4-9`). On day 1 the proposed range is empty, correctly; but existing daily posts are subreddit-specific Redis keys. If the app was installed after day 1, missing `fc:posted` keys mean unknown/unavailable issues, not proof there were no posts. Specify that only recorded posts are discoverable, and test this installation-gap case.
2. **Define unresolved posted days.** `readWinner()` returns null when no winner key exists (`src/server/core/game.ts:355-363`), including days not yet resolved or no-entry days. A day can be posted but never resolved if the scheduled resolution fails. Do not label that as “No fits” based solely on winner absence; fetch entry count and render a distinct unavailable/unresolved state. `HLEN` on `keys.entries(day)` is valid, but zero entries alone is not a winner verdict.
3. **Make fan-out bounded and quantify it.** Up to 14 days means as many as 42 Redis reads (posted, winner, HLEN) per request, plus response construction. Parallelism lowers latency but not Redis operations; this can be a costly hot-path API. Prefer one bounded batch/pipeline if supported, or cap to fewer days and document measured behavior.
4. **Place the shelf inside the existing scroll region.** `Runway` has a dedicated `.scroll` content area and a separate `.foot` at `src/client/game.tsx:1829,1892`; “before the footer” must not insert the shelf outside `.scroll` or make the footer scroll away. Verify horizontal touch scrolling does not trap vertical scrolling on phones.

Also cover day 1, a day with no entries, a posted-but-unresolved day, and many days in tests; the current mock plan covers only a subset. No live-game behavior should be changed: this is read-only navigation, with winner resolution explicitly excluded.
