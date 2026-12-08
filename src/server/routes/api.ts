import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import {
  dayForCurrentPost,
  isClosed,
  readDraft,
  readMe,
  readMine,
  readRunway,
  readWinner,
  refreshScores,
  resolveDay,
  saveDraft,
  submitFit,
  readWallet,
  unlock,
  seenReward,
  createArt,
  readArts,
  readArtsById,
  readProfile,
  joinSubreddit,
} from '../core/game';
import { dayInfo, todayNumber } from '../core/day';
import { artsIn, validateWardrobe } from '../../shared/wardrobe';
import type {
  ErrorResponse,
  InitResponse,
  RunwayResponse,
  SplashResponse,
  SubmitRequest,
  SubmitResponse,
  UnlockResponse,
  ArtsResponse,
  ArtCreateResponse,
} from '../../shared/api';

export const api = new Hono();
const fail = (message: string): ErrorResponse => ({ status: 'error', message });

api.get('/splash', async (c) => {
  try {
    const day = dayForCurrentPost();
    const user = (await reddit.getCurrentUsername()) ?? null;
    const [{ runway, entries }, mine] = await Promise.all([readRunway(day, 1), readMine(day, user)]);
    const prevWinner = day > 1 ? await readWinner(day - 1) : null;
    return c.json<SplashResponse>({
      type: 'splash',
      info: dayInfo(day),
      entries,
      posted: mine !== null,
      closed: isClosed(day),
      topImage: runway[0]?.mediaUrl ?? null,
      topName: runway[0]?.username ?? null,
      topScore: runway[0]?.score ?? 0,
      winnerImage: prevWinner?.mediaUrl ?? null,
      winnerName: prevWinner?.username ?? null,
      winnerScore: prevWinner?.score ?? 0,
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
    if (isClosed(day)) await resolveDay(day);
    else await refreshScores(day);
    let yesterday: InitResponse['yesterday'] = null;
    if (day > 1) {
      const w = (await resolveDay(day - 1)) ?? (await readWinner(day - 1));
      yesterday = { info: dayInfo(day - 1), winner: w };
    }
    const [{ runway, entries }, mine, me, draft, wallet] = await Promise.all([readRunway(day), readMine(day, user), readMe(user), readDraft(user), readWallet(user)]);
    const arts = draft ? await readArtsById([...artsIn(draft.looks.f), ...artsIn(draft.looks.m)]) : [];
    const profile = await readProfile(user);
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
      wallet,
      arts,
      avatar: profile.avatar,
      subreddit: context.subredditName ?? null,
      joined: profile.joined,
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
    if (raw.length > 64_000) return c.json<ErrorResponse>(fail('Too large'), 413);
    const w = validateWardrobe(JSON.parse(raw));
    if (!w) return c.json<ErrorResponse>(fail('Bad outfit'), 400);
    await saveDraft(user, w);
    return c.json({ type: 'draft', ok: true });
  } catch (e) {
    console.error('draft', e);
    return c.json<ErrorResponse>(fail('Could not save'), 500);
  }
});

api.get('/runway', async (c) => {
  const day = dayForCurrentPost();
  await refreshScores(day);
  const r = await readRunway(day);
  return c.json<RunwayResponse>({ type: 'runway', ...r });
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
  const r = await submitFit(dayForCurrentPost(), user, body.look, body.image, body.note);
  if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 400);
  return c.json<SubmitResponse>({ type: 'submit', entry: r.entry, postedAs: r.postedAs });
});

api.post('/unlock', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user) return c.json<ErrorResponse>(fail('Log in to unlock'), 401);
  try {
    const body = await c.req.json<{ kind?: unknown; id?: unknown }>();
    const r = await unlock(user, body.kind, body.id);
    if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 400);
    return c.json<UnlockResponse>({ type: 'unlock', wallet: r.wallet });
  } catch (e) {
    console.error('unlock', e);
    return c.json<ErrorResponse>(fail('Could not unlock'), 500);
  }
});

api.post('/reward-seen', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (user) await seenReward(user);
  return c.json({ type: 'ok' });
});

api.get('/arts', async (c) => {
  try {
    const user = (await reddit.getCurrentUsername()) ?? null;
    return c.json<ArtsResponse>({ type: 'arts', ...(await readArts(user)) });
  } catch (e) {
    console.error('arts', e);
    return c.json<ErrorResponse>(fail('Could not load prints'), 500);
  }
});

api.post('/art', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user) return c.json<ErrorResponse>(fail('Log in to publish a print'), 401);
  try {
    const body = await c.req.json<{ name?: unknown; px?: unknown }>();
    const r = await createArt(todayNumber(), user, body.name, body.px);
    if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 400);
    return c.json<ArtCreateResponse>({ type: 'art', art: r.art });
  } catch (e) {
    console.error('art', e);
    return c.json<ErrorResponse>(fail('Could not publish'), 500);
  }
});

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
