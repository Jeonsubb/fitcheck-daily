# Daily post safety net

Status: shipped · Author: Jeonsubb · 2026-12-09

## Why
The whole game depends on one post a day at 00:05 UTC (`scheduler.tasks.daily-post`, cron `5 0 * * *`).
Devvit schedules `devvit.json` crons from AppInstall/AppUpgrade handlers that the build adds
(`@devvit/build-pack/esbuild/templatizer/blocks.template.js`, `configureScheduler`). If that ever fails for an
install, nobody would notice until a day is missing. Judges will open old posts days after submission.

## What
1. **Lazy daily post.** When anyone opens a closed post (`/api/splash`, `/api/init`), `ensureTodayPost()` checks
   `fc:posted:{today}`. If it's missing it resolves yesterday and creates today's post. It never throws.
2. **No double posts.** `createDailyPost` (non-forced) takes `fc:{day}:lock` field `post` with `HSETNX` after the
   `fc:posted` check, so the 00:05 job and a visitor can't both post; the lock is released if posting fails.
3. **Moderator check.** Subreddit menu `T.P.O: check the daily schedule` lists the scheduler's jobs and reports
   the `daily-post` cron; if none exists it schedules one (`runJob({ name: 'daily-post', cron: '5 0 * * *' })`).
   A second run on the same day is harmless (posted check + lock; `resolveDay` has its own lock).

## Tested
Mock: closed day 2 with no day-3 post → first `/api/splash` creates day 3 once, second call reuses it; schedule
menu as moderator with no jobs schedules one. Real: run the menu on r/TPOdaily and r/fitcheck_daily_dev.

## After the code review (DON'T-SHIP → fixed)
- The moderator `post today's situation` menu is no longer forced: it returns today's post if it exists, so
  repeated taps or a race with the 00:05 job can't double-post.
- The post lock is a 2-minute lease (timestamp in the field); a crash mid-post can't block the day forever.
- Crowning yesterday (`resolveDay`) is best-effort in both the 00:05 job and the safety net: if it throws, today's
  post still goes up. (`resolveDay`'s own lock is unchanged; a failed resolve is retried by the next `/init` of
  that day's post only if its lock was not taken. Accepted for now.)
- Request path: only the first viewer of a closed post on a day without a post waits for the post to be made.
