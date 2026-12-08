# Review: daily safety net

**Verdict: DON'T-SHIP**

- **BLOCKER** `src/server/routes/menu.ts:17`: the existing “post today” menu calls `createDailyPost(undefined, true)`, which bypasses both the posted check and the new lock (`src/server/core/post.ts:10-15`). Repeated clicks, or a click racing the 00:05 task/safety net, create multiple posts for one day. Make the menu non-forced and return the existing post; if intentional force is required for testing, gate it and use a distinct explicit action.
- **SHOULD-FIX** `src/server/core/post.ts:14-21`: the `post` lock has no expiry and is removed only on a caught exception. Termination after acquiring it (including after Reddit accepts the post but before `fc:posted` is stored) permanently blocks future retries. Use an expiring lease with ownership-safe release/recovery; reconcile a created-but-unrecorded Reddit post before retrying to avoid duplicates.
- **SHOULD-FIX** `src/server/core/game.ts:370-375`: `resolveDay` similarly takes a permanent lock without `finally`; errors in refresh, payout, or winner persistence leave yesterday unresolved forever. New callers in `src/server/core/post.ts:109` make this affect the safety-net post path, and the 00:05 handler at `src/server/routes/scheduler.ts:12-13` can fail permanently on retry. Make resolution recoverable/idempotent with an expiring lock and guarded cleanup.
- **NIT** `src/server/routes/api.ts:57` and `:87-89`: a missing daily post makes every viewer of a closed post await resolution/post creation; `resolveDay` refreshes Reddit scores and pays out. Move this work off the request path or impose a bounded/non-blocking attempt. Normal already-posted reads short-circuit.

Scheduler types: `listJobs()` returns cron and one-shot union; filtering `'cron' in j` and checking `j.name` are valid, as is `runJob({name, cron})`. `tsc --build` and build pass; lint has 0 errors (9 existing warnings).
