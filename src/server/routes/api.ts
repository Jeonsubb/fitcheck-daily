import { Hono } from 'hono';
import { reddit } from '@devvit/web/server';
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
} from '../core/game';
import { dayInfo, todayNumber } from '../core/day';
import { validateWardrobe } from '../../shared/wardrobe';
import type {
  ErrorResponse,
  InitResponse,
  RunwayResponse,
  SplashResponse,
  StartResponse,
  SubmitRequest,
  SubmitResponse,
  BuyResponse,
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
      topImage: runway[0]?.mediaUrl ?? null,
      winnerImage: prevWinner?.mediaUrl ?? null,
      winnerName: prevWinner?.username ?? null,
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
    const [{ runway, entries }, mine, me, draft, startedAt, wallet] =
      await Promise.all([
        readRunway(day),
        readMine(day, user),
        readMe(user),
        readDraft(user),
        readStart(day, user),
        readWallet(user),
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

api.post('/start', async (c) => {
  try {
    const user = await reddit.getCurrentUsername();
    if (!user) return c.json<ErrorResponse>(fail('Log in to play'), 401);
    const day = dayForCurrentPost();
    if (isClosed(day)) return c.json<ErrorResponse>(fail('This runway has closed.'), 400);
    const startedAt = await startRound(day, user);
    return c.json<StartResponse>({ type: 'start', startedAt, serverNow: Date.now() });
  } catch (e) {
    console.error('start', e);
    return c.json<ErrorResponse>(fail('Could not start'), 500);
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
  const r = await submitFit(dayForCurrentPost(), user, body.look, body.image);
  if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 400);
  return c.json<SubmitResponse>({ type: 'submit', entry: r.entry, postedAs: r.postedAs });
});

api.post('/buy', async (c) => {
  const user = await reddit.getCurrentUsername();
  if (!user) return c.json<ErrorResponse>(fail('Log in to buy characters'), 401);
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
