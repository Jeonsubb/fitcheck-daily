# Judging polish: closed posts, result card, start screen, situation pitches

Status: draft for review · Author: Jeonsubb · 2026-12-09 (before the Devpost deadline, 11:00 KST)

## Why
T.P.O is judged on Delightful UX, Polish, Reddit-y and Daily Content. The organizer's guidance asks for:
streamlined start screens (name, description, **date**, attribution, **stats**), and **one clear result card**
at the end of a session with a meaningful next step (stats, streaks, a place to comment, a subreddit
subscription prompt). Judges are told to "understand everything by interacting with example posts".

Three problems in the current build (v0.0.24, `main` @ 48ff2c1):
1. **Closed posts are a dead end.** The example post we submitted (day 2) closes at 00:00 UTC on 2026-12-09.
   A judge opening it later sees "This runway is closed." and a Refresh button. Nothing leads to the day that
   is live now. Every daily post becomes a dead end 24 hours after it goes up.
2. **No result card after posting.** After "Post my fit" the game opens the 3D viewer on the player's own fit
   with "▲ Upvote on Reddit" (upvoting yourself) and a toast. There is no summary, no streak, no next step.
3. **Start screen lacks date and personal stats.** The intro shows the clock, the situation and four rules;
   streak and crowns only appear in a small footer on the runway.

Plus one cheap Reddit-y addition:
4. **Players can't influence future content.** The 30 situations are fixed.

## Out of scope
New game mechanics, changing how fits are posted, changing coin values, anything in `three/doll.ts`.

## F1. Closed post → today's post
**Server**
- New helper in `src/server/core/post.ts`: `todayPostUrl(): Promise<string | null>`.
  Reads `keys.posted(todayNumber())` (a `t3_…` id written by `createDailyPost`). If present, returns
  `https://www.reddit.com/r/${context.subredditName}/comments/${id without "t3_"}/`. Otherwise `null`.
- `GET /api/splash` and `GET /api/init` add two fields, only computed when the post's day is closed
  (`isClosed(day)`):
  - `todayUrl: string | null` from `todayPostUrl()`; when null, fall back to
    `https://www.reddit.com/r/${context.subredditName}/` (the 5-minute gap between 00:00 close and the 00:05
    cron, or a failed cron).
  - `todayTitle: string | null` = `dayInfo(todayNumber()).theme.title` (so the button can tease it).
  Both are `null` when the post is not closed. Types in `src/shared/api.ts` (`SplashResponse`, `InitResponse`).
- `todayNumber()` and `dayInfo()` already exist in `src/server/core/day.ts`.

**Feed card (`splash.tsx`)**
- When `d.closed && d.todayUrl`: primary button text `Play today’s T.P.O ▸`, on tap `navigateTo(d.todayUrl)`
  (from `@devvit/web/client`). Under the situation, a line `Today: “<todayTitle>”`.
- A small secondary text button `See results` keeps `requestExpandedMode(…, 'game')`.
- Not closed: unchanged.

**Game (`game.tsx`, `Runway`)**
- When `data.closed`: header blurb becomes `This runway is closed. 👑 u/<winner> won with ▲N.` (winner = top
  of `sorted`, omitted if empty). In the foot, a primary button `Play today’s T.P.O ▸` → `navigateTo(todayUrl)`
  shown next to Refresh.

**Acceptance**
- Mock: `/ctl {day: 2, shift: 1}` (day 2 closed, today = 3). Splash shows `Play today’s T.P.O ▸` and the day-3
  title; game runway shows the winner line and the button. Open day (not closed): no change.
- Real Reddit: on r/fitcheck_daily_dev the old day-2 post shows the button and it navigates to the day-3 post.

## F2. Result card after posting
Replace the auto-opened viewer after a successful `/api/submit` with one card (overlay, same layering as
`RewardCard`):
- The posted picture (`entry.mediaUrl`) small on the left.
- Title `You’re on the runway.` Lines:
  - `#<rank> of <n> right now` (rank from `data.runway` sorted by score, including the new entry)
  - `Styled in m:ss` (`entry.secs`)
  - `🔥 <streak>-day streak` (new `me` returned by `/api/submit`, see below; hide when streak ≤ 1 → show
    `Day 1 of your streak` instead)
  - `Runway closes in hh:mm · 1st 300 · 2nd 200 · 3rd 150 · everyone 30+` (from `info.closesAt`,
    `REWARD_TABLE`)
- Buttons (one row + one link):
  - primary `See the runway` (closes the card)
  - secondary `Open my comment ↗` → `navigateTo('https://www.reddit.com' + entry.permalink)` ("a place to
    comment")
  - if `!data.joined && data.subreddit`: `Join r/<sub> for tomorrow’s situation` reusing the existing join
    handler (same fallback toast when join is not allowed yet).
- `SubmitResponse` gains `me: { streak: number; wins: number }`. `submitFit` already calls `bumpStreak`;
  read `fc:user:{user}` after it and return the values. Client updates `data.me` from it.
- Only shown right after posting (state `justPosted`), never on reload. The toast after posting is removed
  (the card replaces it).

**Acceptance**: mock flow Start → Post it → Post my fit shows exactly one card with the five pieces above,
fits a 390×600 viewport without scrolling, `See the runway` closes it and the runway is visible.

## F3. Start screen: date and stats
In `Intro` header line: `T.P.O #N · Dec 9` (from `info.dateLabel` without the year). Under the rules list,
one line: `🔥 N-day streak · 👑 N crowns` from `data.me` (omit parts that are 0; omit the line when both are 0).

## F4. Situation pitches in the pinned comment
`THREAD_TEXT` (server) gets one more paragraph:
`Got a situation you’d like to dress for? Reply to this comment. The most upvoted pitches go into the
rotation.` Only affects pinned comments created from now on. The team reviews replies by hand; no code
reads them.

## Risks
- `navigateTo` inside an inline (feed) web view: documented in `@devvit/web/client`; if it throws, the
  button falls back to `requestExpandedMode` (game shows the same button). Test on real Reddit.
- Extra Redis read per closed-post load: one `GET`. Negligible.
- `SubmitResponse` change is additive; older clients ignore `me`.
- F4 promises curation: acceptable, the team owns the subreddit.

## Test plan
`npm run test:types && npm run lint && npm run test:unit && npm run build`; local mock at 390×844 and
724×596; push to `main` (auto-deploys to r/fitcheck_daily_dev); verify F1 on the real closed day-2 post there;
then `npx devvit install TPOdaily`.

## Review response (after goldfish review, GO-WITH-CHANGES)
Changes adopted before coding:
- **Handoff contract.** `today: { url: string; title: string; kind: 'post' | 'sub' } | null` on both responses,
  computed only for closed posts from one `todayNumber()` snapshot; lookup errors are caught and give `null`
  (never fail the load). `kind: 'post'` → `Play today’s T.P.O ▸` + `Today: “title”`; `kind: 'sub'` (no post yet)
  → `More on r/<sub> ▸`, no title.
- **Settled winner.** Closed posts show the stored winner of *that* day (`readWinner(day)`, already resolved by
  `/init`), exposed as `winner: Entry | null` on `InitResponse` and `winnerOfDay*` fields on the splash. The live
  leader is only used while the post is open. Closed + no fits → `No fits walked this runway.`
- **Closed foot.** `Refresh` (ghost) + today CTA (primary). The `My fit` button is hidden when closed (own fit
  stays tappable in the list).
- **Results tap stays separate** from `navigateTo` (fire-and-forget) on the feed card.
- **Result card accuracy.** No live rank. Server returns `entries` (hash count after the post) and `me`
  (`readMe`, wrapped so a stats failure can't fail a committed post). Copy: `Fit #N on today’s runway`,
  payout line includes `4th–10th 80`, countdown shows `Runway closing…` at ≤ 0. Button `Open fit comment ↗`.
- **One dialog at a time.** The result card renders instead of `RewardCard`; the reward shows after it closes.
- **Join.** Hidden for logged-out viewers; `joined` is set only after a successful join.
- **F4 wording** invites, doesn't guarantee: “Reply here with a situation you’d like to dress for. We read every
  pitch and add the best ones to the rotation.”
- **Harness.** `/ctl` gains `posted: { day, id }` to seed `fc:posted:{day}` for boundary tests.
Deferred: posting across midnight (existing behaviour, unchanged).

## F5. Practice round on closed posts (added after the judge-eye review)
A fresh-eyes "judge" pass pointed out that a judge who opens the example post after it closes never reaches the
dressing part at all. So a closed post also offers a practice round:
- Closed runway foot: `Try it · not ranked` (ghost, replaces Refresh) + today CTA (primary).
- Feed card (closed): primary `Play today’s T.P.O ▸` (navigateTo), small link `See results or try this one ▸`
  (expands the game).
- `startPractice()`: local 180-second deadline (no `/api/start`, the post is closed), fresh wardrobe, music on,
  editor. In practice animals can be worn without buying, the buy bar is hidden, the button reads `Finish ▸`,
  and 0:00 finishes the round instead of posting.
- Finish shows one card: the picture, `Practice round · not ranked · nothing is posted`, today's situation, and
  `Results` / `Play today’s T.P.O ▸`. Nothing is sent to the server except the usual draft save.
Also from the same review: the editor opens on Wear (Tops) instead of the animal shop; the runway counts `1 fit`
in the singular; an open runway with fewer than four fits shows a dashed `Your fit could be here · Play ▸` slot;
the footer shows one countdown (`crown + next situation in hh mm`); the feed card shows a disabled placeholder
until its data loads (no "Play" flash on a post you already played); on your own fit the viewer button opens
your comment instead of asking you to upvote yourself; the fit comment's image caption is `styled by u/name`
instead of repeating the situation a third time.
