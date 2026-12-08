import { Hono } from 'hono';
import type { OnCommentDeleteRequest, TriggerResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPost } from '../core/post';
import { forgetFit } from '../core/game';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const post = await createDailyPost();
    return c.json<TriggerResponse>(
      { status: 'success', message: `Daily post ${post.id} in r/${context.subredditName}` },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
  }
});

// A deleted comment takes its fit off the runway.
triggers.post('/on-comment-delete', async (c) => {
  try {
    const ev = await c.req.json<OnCommentDeleteRequest>();
    if (ev.commentId) await forgetFit(ev.commentId.startsWith('t1_') ? ev.commentId : `t1_${ev.commentId}`);
  } catch (error) {
    console.error('comment delete', error);
  }
  return c.json<TriggerResponse>({}, 200);
});
