# Judging polish: design review

## 1. Comprehension

- Route visitors from expired feed cards to the current post while preserving access to old results. Today the only feed button expands the same post (`src/client/splash.tsx:69–73`).
- Turn the closed runway into a recap with a winner and a path to today; currently the header only says it is closed (`src/client/game.tsx:1625–1637`).
- Replace the post-success toast and auto-opened viewer with one summary: photo, provisional rank, time, streak, and payout context. The viewer currently opens via `justPosted` (`src/client/game.tsx:330–342,428–438,1609–1623`).
- Make returning to the runway the primary next step, with a comment link and optional subreddit join (`src/client/game.tsx:1581–1592,1609`).
- Add the UTC issue date and personal stats to Intro for daily context (`src/client/game.tsx:490–525`; `src/server/core/day.ts:11–20`).
- Invite pitches in newly created pinned comments, with manual curation and no new ingestion (`src/server/core/game.ts:475–487`).

## 2. Critique

- **Closed is not settled.** `keys.posted(day)` is correct (`src/server/core/game.ts:40`; `src/server/core/post.ts:5–17`), but the current-day key may be absent at 00:00–00:05 or after cron failure; settlement runs before creation (`src/server/routes/scheduler.ts:8–17`). A subreddit link labeled “Play today’s T.P.O” promises the wrong destination. Neither mount-only splash nor runway Refresh updates the handoff (`src/client/splash.tsx:21–29`; `src/client/game.tsx:1594–1604`).
- **A live leader is not the winner.** Settlement stores a winner; `/api/runway` still refreshes scores, and Splash’s `winnerName` is for the previous day (`src/server/core/game.ts:340–362`; `src/server/routes/api.ts:48–60,150–155`). A losing fit can become the refreshed leader. Distinguish pending settlement from no fits; replace “Be the first” when closed and demote “My fit” so it doesn’t compete with today’s CTA (`src/client/game.tsx:1662–1664,1689–1708`).
- **Inline fallback can silently fail.** `navigateTo` validates the URL and emits a fire-and-forget effect; `try/catch` cannot detect a host ignoring it (`node_modules/@devvit/client/effects/navigate-to.js:9–19,40–45`). Keep a separate results/expansion tap using a trusted native click (`node_modules/@devvit/client/effects/web-view-mode.js:87–93`). Logged-out visitors can load results, but Join returns 401. The `joined` flag only records in-game subscription, and failed joins currently hide the button optimistically (`src/server/routes/api.ts:69–88,192–203`; `src/server/core/game.ts:513–525`; `src/client/game.tsx:1581–1592`).
- **The result can misreport success or rank.** The list is capped at 24, total comes from a separate hash count, and the client appends to a stale snapshot (`src/server/core/game.ts:195–214`; `src/client/game.tsx:335–340`). Wins come from `fc:wins`, not the user hash; use `readMe` without letting a stats-read failure turn a committed post into a failed submit (`src/server/core/game.ts:301–337`). “My comment” may be app-authored; payout copy omits the 80-coin tier (`src/server/core/game.ts:273–291`; `src/shared/economy.ts:49–58`).

## 3. Implementation readiness

- Specify a single UTC snapshot per response, post vs. community vs. unavailable destination and exact labels, refresh/re-entry behavior, and a settled-winner field for the viewed post’s day. Keep guest results read-only and do not fail loads on an optional destination lookup.
- Specify authoritative rank/count/tie handling or omit rank; define countdown at zero, old responses without `me`, one dialog at a time (including `RewardCard`), and one primary CTA. Persist Join state only on success; require its own tap. Use “Open fit comment.” Keep `/api/submit`’s `postedAs` unchanged. Define Intro singular/plural copy, what happens when styling crosses midnight (`src/server/core/game.ts:228–244,269–307` checks closure only before async posting), and whether F4 guarantees selection or invites consideration.
- Seed an explicit clock, closed winner, and posted ID; `/ctl` only offsets real time and doesn’t seed that ID (`.harness/dev.ts:9–39`). Test rollover, missing post, guest/empty results, failed Join, >24 tied fits, and the 390×600 dialog. Verify mobile and desktop inline/expanded navigation on Reddit before production. Align the review/deploy baseline: this checkout is `3ebbd62`; the design’s `48ff2c1` is not available locally.

**Verdict: GO-WITH-CHANGES.** Must fix the handoff and settled-winner contract, result accuracy and single-dialog behavior, and guest/Join handling. Gate release on the boundary fixtures and real Reddit navigation checks.
