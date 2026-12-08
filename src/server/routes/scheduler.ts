import { Hono } from 'hono';
import { createDailyPost } from '../core/post';
import { resolveDay } from '../core/game';
import { todayNumber } from '../core/day';

export const scheduler = new Hono();

// 00:05 UTC: crown yesterday's winner, open today's runway.
scheduler.post('/daily-post', async (c) => {
  try {
    const today = todayNumber();
    // crowning yesterday must never stop today's post
    if (today > 1)
      await resolveDay(today - 1).catch((e) =>
        console.error('resolve failed', e)
      );
    const post = await createDailyPost(today);
    console.log(`daily post ${post.id} created=${post.created}`);
    return c.json({ status: 'ok' }, 200);
  } catch (e) {
    console.error('daily job failed', e);
    return c.json({ status: 'error' }, 500);
  }
});
