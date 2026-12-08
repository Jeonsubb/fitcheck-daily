import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit } from '@devvit/web/server';
import { createDailyPost } from '../core/post';
import { replayRound, TEST_SUBREDDIT } from '../core/game';
import { todayNumber } from '../core/day';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createDailyPost(undefined, true);
    return c.json<UiResponse>({ navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}` }, 200);
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 400);
  }
});

// Testing aid, only on the test subreddit: play today's round again from the start.
menu.post('/replay', async (c) => {
  try {
    if (context.subredditName !== TEST_SUBREDDIT)
      return c.json<UiResponse>({ showToast: 'Only available on the test subreddit' }, 200);
    const user = await reddit.getCurrentUsername();
    if (!user) return c.json<UiResponse>({ showToast: 'Log in first' }, 200);
    await replayRound(todayNumber(), user);
    return c.json<UiResponse>({ showToast: 'Round reset. Reload the post to play again.' }, 200);
  } catch (error) {
    console.error(`replay: ${error}`);
    return c.json<UiResponse>({ showToast: 'Could not reset' }, 400);
  }
});
