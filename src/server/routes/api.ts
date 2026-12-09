import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import {
  dayForCurrentPost,
  isClosed,
  readDraft,
  readMe,
  readMine,
  readRunway,
  readStart,
  readWinner,
  refreshScores,
  resolveDay,
  saveDraft,
  startRound,
  submitFit,
  readWallet,
  buySpecies,
  seenReward,
  readProfile,
  joinSubreddit,
  createArt,
  reportArt,
  readArts,
  readArtsById,
  keys,
} from '../core/game';
import { ensureTodayPost, readIssues, todayLink } from '../core/post';
import { dayInfo, todayNumber } from '../core/day';
import { artsIn, validateWardrobe } from '../../shared/wardrobe';
import type {
  ErrorResponse,
  InitResponse,
  RunwayResponse,
  SplashResponse,
  StartResponse,
  SubmitRequest,
  SubmitResponse,
  BuyResponse,
  ArtsResponse,
  ArtCreateResponse,
  IssuesResponse,
} from '../../shared/api';

export const api = new Hono();
const fail = (message: string): ErrorResponse => ({ status: 'error', message });

api.get('/splash', async (c) => {
  try {
    const day = dayForCurrentPost();
    const user = (await reddit.getCurrentUsername()) ?? null;
    const [{ runway, entries }, mine] = await Promise.all([
      readRunway(day, 1),
      readMine(day, user),
    ]);
    const prevWinner = day > 1 ? await readWinner(day - 1) : null;
    const closed = isClosed(day);
    if (closed) await ensureTodayPost();
    const dayWin = closed ? await readWinner(day).catch(() => null) : null;
    return c.json<SplashResponse>({
      type: 'splash',
      info: dayInfo(day),
      entries,
      posted: mine !== null,
      topImage: runway[0]?.mediaUrl ?? null,
      winnerImage: prevWinner?.mediaUrl ?? null,
      winnerName: prevWinner?.username ?? null,
      topName: runway[0]?.username ?? null,
      topScore: runway[0]?.score ?? 0,
      winnerScore: prevWinner?.score ?? 0,
      closed,
      dayWinner: dayWin
        ? { name: dayWin.username, score: dayWin.score, image: dayWin.mediaUrl }
        : null,
      today: closed ? await todayLink() : null,
    });
  } catch (e) {
    console.error('splash', e);
    return c.json<ErrorResponse>(fail('Could not load'), 500);
  }
});

api.get('/init', async (c) => {
  try {
    const day = dayForCurrentPost();
    const user = (await reddit.getCurrentUsername()) ?? null;
    if (isClosed(day)) {
      await resolveDay(day);
      await ensureTodayPost();
    } else await refreshScores(day);
    let yesterday: InitResponse['yesterday'] = null;
    if (day > 1) {
      const w = (await resolveDay(day - 1)) ?? (await readWinner(day - 1));
      yesterday = { info: dayInfo(day - 1), winner: w };
    }
    const [{ runway, entries }, mine, me, draft, startedAt, wallet, profile] =
      await Promise.all([
        readRunway(day),
        readMine(day, user),
        readMe(user),
        readDraft(user),
        readStart(day, user),
        readWallet(user),
        readProfile(user),
      ]);
    return c.json<InitResponse>({
      type: 'init',
      username: user,
      todayDay: todayNumber(),
      serverNow: Date.now(),
      info: dayInfo(day),
      closed: isClosed(day),
      mine,
      runway,
      entries,
      yesterday,
      me,
      draft,
      startedAt,
      wallet,
      avatar: profile.avatar,
      subreddit: context.subredditName ?? null,
      joined: profile.joined,
      ...(isClosed(day)
        ? {
            winner: await readWinner(day).catch(() => null),
            today: await todayLink(),
          }
        : {}),
      arts: await readArtsById([
        ...runway.flatMap((e) => (e.look ? artsIn(e.look) : [])),
        ...(mine?.look ? artsIn(mine.look) : []),
        ...(draft ? [...artsIn(draft.looks.f), ...artsIn(draft.looks.m)] : []),
      ]),
    });
  } catch (e) {
    console.error('init', e);
    return c.json<ErrorResponse>(fail('Could not load'), 500);
  }
});

api.post('/draft', async (c) => {
  try {
    const user = await reddit.getCurrentUsername();
    if (!user) return c.json<ErrorResponse>(fail('Not logged in'), 401);
    const raw = await c.req.text();
    if (raw.length > 64_000)
      return c.json<ErrorResponse>(fail('Too large'), 413);
    const w = validateWardrobe(JSON.parse(raw));
    if (!w) return c.json<ErrorResponse>(fail('Bad outfit'), 400);
    await saveDraft(user, w);
    return c.json({ type: 'draft', ok: true });
  } catch (e) {
    console.error('draft', e);
    return c.json<ErrorResponse>(fail('Could not save'), 500);
  }
});

api.post('/start', async (c) => {
  try {
    const user = await reddit.getCurrentUsername();
    if (!user) return c.json<ErrorResponse>(fail('Log in to play'), 401);
    const day = dayForCurrentPost();
    if (isClosed(day))
      return c.json<ErrorResponse>(fail('This runway has closed.'), 400);
    const startedAt = await startRound(day, user);
    return c.json<StartResponse>({
      type: 'start',
      startedAt,
      serverNow: Date.now(),
    });
  } catch (e) {
    console.error('start', e);
    return c.json<ErrorResponse>(fail('Could not start'), 500);
  }
});

// past days for the "Back issues" shelf; never fails the page
api.get('/issues', async (c) => {
  try {
    return c.json<IssuesResponse>({
      type: 'issues',
      issues: await readIssues(dayForCurrentPost()),
    });
  } catch (e) {
    console.error('issues', e);
    return c.json<IssuesResponse>({ type: 'issues', issues: [] });
  }
});

api.get('/runway', async (c) => {
  const day = dayForCurrentPost();
  await refreshScores(day);
  const r = await readRunway(day);
  const arts = await readArtsById(
    r.runway.flatMap((e) => (e.look ? artsIn(e.look) : []))
  );
  return c.json<RunwayResponse>({ type: 'runway', ...r, arts });
});

api.post('/submit', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user) return c.json<ErrorResponse>(fail('Log in to post your fit'), 401);
  let body: SubmitRequest;
  try {
    body = await c.req.json<SubmitRequest>();
  } catch {
    return c.json<ErrorResponse>(fail('Bad request'), 400);
  }
  const r = await submitFit(
    dayForCurrentPost(),
    user,
    body.look,
    body.image,
    body.note
  );
  if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 400);
  // the post is committed; stats for the result card are best-effort
  let extra: Pick<SubmitResponse, 'entries' | 'me'> = {};
  try {
    const day = dayForCurrentPost();
    const [entries, me] = await Promise.all([
      redis.hLen(keys.entries(day)),
      readMe(user),
    ]);
    extra = { entries, me };
  } catch (e) {
    console.log('result stats failed', e);
  }
  return c.json<SubmitResponse>({
    type: 'submit',
    entry: r.entry,
    postedAs: r.postedAs,
    ...extra,
  });
});

api.post('/buy', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user)
    return c.json<ErrorResponse>(fail('Log in to buy characters'), 401);
  try {
    const body = await c.req.json<{ species?: unknown }>();
    const r = await buySpecies(user, body.species);
    if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 400);
    return c.json<BuyResponse>({ type: 'buy', wallet: r.wallet });
  } catch (e) {
    console.error('buy', e);
    return c.json<ErrorResponse>(fail('Could not buy'), 500);
  }
});

api.post('/reward-seen', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (user) await seenReward(user);
  return c.json({ type: 'ok' });
});

// Subscribe the player to this subreddit. Only from their own tap; Reddit turns this on once an
// app version is approved, so the client handles a failure by pointing at the subreddit's own Join.
api.post('/join', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user) return c.json<ErrorResponse>(fail('Log in to join'), 401);
  try {
    await joinSubreddit(user);
    return c.json({ type: 'ok' });
  } catch (e) {
    console.error('join', e);
    return c.json<ErrorResponse>(fail('Could not join'), 500);
  }
});

// Community prints: the gallery, and publishing a new one.
api.get('/arts', async (c) => {
  try {
    const user = (await reddit.getCurrentUsername()) ?? null;
    return c.json<ArtsResponse>({ type: 'arts', ...(await readArts(user)) });
  } catch (e) {
    console.error('arts', e);
    return c.json<ErrorResponse>(fail('Could not load prints'), 500);
  }
});

api.post('/art/report', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user) return c.json<ErrorResponse>(fail('Log in to report'), 401);
  try {
    const body = await c.req.json<{ id?: unknown }>();
    const r = await reportArt(body.id, user);
    if (r === 'bad') return c.json<ErrorResponse>(fail('Unknown print'), 400);
    return c.json({ type: 'report' as const, ok: true });
  } catch (e) {
    console.error('report', e);
    return c.json<ErrorResponse>(fail('Could not report'), 500);
  }
});

api.post('/art', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user)
    return c.json<ErrorResponse>(fail('Log in to publish a print'), 401);
  try {
    const body = await c.req.json<{ name?: unknown; px?: unknown }>();
    // the daily print quota follows the real day, not the (possibly old) post
    const r = await createArt(todayNumber(), user, body.name, body.px);
    if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 400);
    return c.json<ArtCreateResponse>({ type: 'art', art: r.art });
  } catch (e) {
    console.error('art', e);
    return c.json<ErrorResponse>(fail('Could not publish'), 500);
  }
});
