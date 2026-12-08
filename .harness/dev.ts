import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { api } from '../src/server/routes/api';
import { context, setUser, setScore, redis } from './mock-server';
import { keys } from '../src/server/core/game';
import { dayInfo } from '../src/server/core/day';

const realNow = Date.now.bind(Date);
let shift = 0;
Date.now = () => realNow() + shift * 86_400_000;

import { readFileSync } from 'fs';
const BOTS: Record<string, string> = JSON.parse(readFileSync('.harness/bots.json', 'utf8'));
const rnd = (n: number) => Math.floor(Math.random() * n);
const app = new Hono();
app.route('/api', api);
import { menu, forms } from '../src/server/routes/menu';
app.route('/internal/menu', menu);
app.route('/internal/form', forms);
app.post('/ctl', async (c) => {
  const q = await c.req.json<{ shift?: number; day?: number; bots?: number; user?: string; votes?: boolean; posted?: { day: number; id: string }; clear?: boolean; entries?: { name: string; url: string; look: object; score: number; note?: string; secs?: number }[] }>();
  if (q.shift !== undefined) shift = q.shift;
  if (q.day !== undefined) context.postData = { day: q.day };
  if (q.user) setUser(q.user);
  const day = context.postData.day;
  if (q.bots) {
    void dayInfo;
    for (const n of Object.keys(BOTS).slice(0, q.bots)) {
      const url = BOTS[n]!;
      const id = 't1_bot_' + n;
      await redis.hSet(keys.entries(day), { [n]: JSON.stringify({ mediaUrl: url, commentId: id, permalink: '/r/FitCheck/comments/x/' + n, look: {} }) });
      await redis.zAdd(keys.scores(day), { member: n, score: 1 + rnd(40) });
    }
  }
  if (q.posted) await redis.set(keys.posted(q.posted.day), q.posted.id);
  if (q.clear) {
    await redis.del(keys.entries(day));
    await redis.del(keys.scores(day));
  }
  if (q.entries) {
    for (const e of q.entries) {
      await redis.hSet(keys.entries(day), { [e.name]: JSON.stringify({ mediaUrl: e.url, commentId: 't1_v_' + e.name, permalink: '/r/x/comments/x/' + e.name, look: e.look, note: e.note, secs: e.secs }) });
      await redis.zAdd(keys.scores(day), { member: e.name, score: e.score });
      setScore('t1_v_' + e.name, e.score);
    }
  }
  if (q.votes) {
    // simulate upvotes on real (non-bot) comments
    const all = await redis.hGetAll(keys.entries(day));
    for (const raw of Object.values(all)) { const s = JSON.parse(raw as string); setScore(s.commentId, 55); }
    await redis.set(keys.refreshed(day), '0');
  }
  return c.json({ ok: true });
});
app.use('/*', serveStatic({ root: './dist/client' }));
serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 5199) });
console.log('up');
