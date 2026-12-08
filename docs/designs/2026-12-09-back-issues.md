# Back issues: a shelf of past days on the runway

Status: draft for review · Author: Jeonsubb · 2026-12-09

## Why
Judging asks for daily content with "recurring content, challenges, and intrigue" and replay value. Past
winners keep an archive or hall of fame (BridgeDit's hub, Sneakle's archive). T.P.O already keeps every day's
post, winner and runway, and since tonight a closed post links to today and offers an unranked practice round.
What's missing is a way to *find* past days from inside the game.

## What
A horizontal shelf titled **Back issues** at the bottom of the runway (both open and closed posts), after the
fits grid and before the footer. Each item is a mini magazine cover:
- background = that day's tint (`theme.tint`), `No. N` and the short date,
- the winner's fit picture (or a muted "No fits" box when nobody posted),
- the situation (2 lines max, Anton), and `👑 u/name ▲N` under it.
Tapping an item navigates to that day's post (`navigateTo`), where the closed-post flow shows results, a link to
today and the practice round.

## Server
`GET /api/issues` → `{ type: 'issues', issues: Issue[] }`, newest first, at most 14:
```
type Issue = { day: number; title: string; tint: string; date: string; url: string;
               winner: { name: string; score: number; image: string } | null; entries: number };
```
- Days considered: `todayNumber() - 1` down to `max(1, todayNumber() - 14)`, excluding the day of the post
  being viewed (`dayForCurrentPost()`), so the shelf never lists the page you're on.
- A day is listed only if `fc:posted:{day}` exists (this subreddit made a post that day). URL built like
  `todayLink` (`https://www.reddit.com/r/<sub>/comments/<id>/`).
- `winner` from `readWinner(day)` (stored when the day is resolved at 00:05 UTC); no resolving here.
  `entries` = `HLEN fc:{day}:entries`.
- All reads in parallel; any per-day failure skips that day; route never 500s (returns `[]`).

## Client
- `Runway` fetches `/api/issues` once on mount; renders nothing until it has ≥ 1 issue.
- Shelf: `.issues` row, horizontal scroll, item 108 px wide, image `object-fit: cover` showing the top of the
  picture (the caption band is cropped).
- Text sizes fit a 390 px phone; the shelf adds ~210 px of scroll height, never fixed.

## Out of scope
Pagination, a separate archive screen, playing past days for ranking.

## Test plan
Mock: seed `fc:posted` for days 1–3 and a winner for day 2 (`/ctl posted`, entries), open day 3 → shelf shows
day 2 (winner) and day 1 (no fits); open day 2 → shelf excludes day 2. Types, lint, unit tests, build. Real:
after the 00:05 UTC rollover on r/TPOdaily, the day-3 post shows day 2 on the shelf and tapping opens it.

## Review response (GO-WITH-CHANGES)
- Only days with a recorded post are discoverable; days before the app was installed don't appear (documented
  in `readIssues`).
- No winner + entries > 0 → `N fits · results soon` (unresolved), not "No fits". Entries = 0 → `No fits`.
- Window capped at 10 days: one Redis read per day, three for posted days, so at most 30 reads, only when the
  runway mounts (not on the feed card or `/init`).
- The shelf is inside the runway's `.scroll` area (the footer stays fixed); the row uses
  `overscroll-behavior-x: contain` and `touch-action: pan-x pan-y` so it doesn't trap vertical scrolling.

## After the code review (SHIP-AFTER-FIXES)
- The shelf is shown on the start screen too (a fresh day's post has no runway yet, and the start screen has
  empty space below the rules on phones). The request is made once per session and shared by both screens
  (`loadIssues`), so switching views doesn't refetch.
- Empty or failed: the shelf renders nothing (secondary content, accepted). The response shape is checked
  before use.
