# Code review: Back issues

**Verdict: SHIP-AFTER-FIXES**

## SHOULD-FIX

1. **Start-screen request contradicts the stated fetch boundary.** `src/client/game.tsx:614,1199-1206` mounts `BackIssues` in `Intro` as well as `Runway`, so `/api/issues` is fetched on the start screen too, not only when the runway mounts as documented. This adds server/Redis work to the screen users enter first; it also refetches when switching views. If the shelf is intended only on runway, remove `<BackIssues />` from `Intro`. If it is intended on both, update the design and consider sharing/caching the request at app level.

2. **No visible loading or failure state.** `src/client/game.tsx:1200-1208` swallows network/HTTP/JSON errors and renders nothing for empty results. Users cannot distinguish “no recorded posts” from an API failure; the section also appears late, changing scroll height after initial render. Add a settled/loading state and a concise unavailable/empty state, or explicitly accept the silent behavior in the design. Guard response shape before `setIssues` if this endpoint can return malformed data.

## NIT

- `src/server/core/post.ts:64-89`: the window iterates only `today-1` through `today-10`; excluding a viewed past day leaves at most nine issues. This is consistent with “up to 10” but document it if ten visible issues are expected.
- `src/client/magazine.css:1002-1013`: fixed-width cards intentionally overflow horizontally. The row's horizontal overflow and touch-action permit two-axis gestures; verify on-device, since browser/OS gesture arbitration can still feel sticky. No page-level width expansion is apparent.

## Checks

`npx tsc --build`, `npm run lint`, and `npm run build` pass. Lint reports nine pre-existing Fast Refresh warnings in `src/client/studio/studio.tsx`; build reports the existing large-chunk warning.

`readIssues` excludes the current post day, considers only prior days, bounds the scan to ten days, and skips per-day failures. No winner with entries is rendered as “results soon”; zero entries as “No fits”. `GET /api/issues` and `readIssues` perform reads only: posted ID, winner, and entry count; no writes or resolution are invoked. Item keys use unique day numbers; `/r/${sub}/comments/${id}/` matches the existing `todayLink` shape. The shelf is inside `.scroll` in both components, leaving `.foot` fixed.
