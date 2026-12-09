import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context, reddit, scheduler } from '@devvit/web/server';
import { createDailyPost } from '../core/post';
import {
  artsForModeration,
  removeArt,
  replayRound,
  TEST_SUBREDDIT,
} from '../core/game';
import { todayNumber } from '../core/day';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    // returns today's post if it already exists (no duplicates from repeated taps)
    const post = await createDailyPost();
    if (!post.id)
      return c.json<UiResponse>(
        { showToast: 'Today’s post is being created. Try again in a minute.' },
        200
      );
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id.replace(/^t3_/, '')}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create post' }, 200);
  }
});

// Testing aid, only on the test subreddit: play today's round again from the start.
menu.post('/replay', async (c) => {
  try {
    if (context.subredditName !== TEST_SUBREDDIT)
      return c.json<UiResponse>(
        { showToast: 'Only available on the test subreddit' },
        200
      );
    const user = await reddit.getCurrentUsername();
    if (!user) return c.json<UiResponse>({ showToast: 'Log in first' }, 200);
    await replayRound(todayNumber(), user);
    return c.json<UiResponse>(
      { showToast: 'Round reset. Reload the post to play again.' },
      200
    );
  } catch (error) {
    console.error(`replay: ${error}`);
    return c.json<UiResponse>({ showToast: 'Could not reset' }, 200);
  }
});

// Moderators: take down a community print. The menu shows a picker; the form posts back here.
const isMod = async () => {
  const me = await reddit.getCurrentUser();
  const sub = context.subredditName;
  if (!me || !sub) return null;
  const perms = await me.getModPermissionsForSubreddit(sub);
  return perms.length > 0 ? me.username : null;
};
const day = (t: number) =>
  new Date(t).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

menu.post('/prints', async (c) => {
  try {
    if (!(await isMod()))
      return c.json<UiResponse>({ showToast: 'Moderators only' }, 200);
    const arts = await artsForModeration();
    if (!arts.length)
      return c.json<UiResponse>({ showToast: 'No community prints yet' }, 200);
    const options = arts.map((a) => ({
      // by code point, so an emoji in a print's name is never cut in half
      label: Array.from(
        `${a.reports ? `⚑ ${a.reports} report${a.reports > 1 ? 's' : ''} · ` : ''}“${a.name}” by u/${a.by} · worn ${a.uses}× · ${day(a.at)} · ${a.id}`
      )
        .slice(0, 80)
        .join(''),
      value: a.id,
    }));
    return c.json<UiResponse>(
      {
        showForm: {
          name: 'removePrint',
          form: {
            title: 'Remove a community print',
            description:
              'It disappears from the Prints tool. Fits already posted keep their picture.',
            acceptLabel: 'Remove',
            fields: [
              {
                type: 'select',
                name: 'id',
                label: 'Print',
                options,
                required: true,
              },
            ],
          },
        },
      },
      200
    );
  } catch (error) {
    console.error(`prints menu: ${error}`);
    return c.json<UiResponse>({ showToast: 'Could not load prints' }, 200);
  }
});

export const forms = new Hono();
forms.post('/remove-print', async (c) => {
  try {
    const mod = await isMod();
    if (!mod) return c.json<UiResponse>({ showToast: 'Moderators only' }, 200);
    const body = await c.req
      .json<{ id?: unknown }>()
      .catch(() => ({ id: undefined }));
    const r = await removeArt(body.id, mod);
    if (r === 'bad')
      return c.json<UiResponse>({ showToast: 'Pick a print first' }, 200);
    if (r === 'gone')
      return c.json<UiResponse>({ showToast: 'Already removed' }, 200);
    return c.json<UiResponse>(
      { showToast: { text: `Removed “${r.name}”`, appearance: 'success' } },
      200
    );
  } catch (error) {
    console.error(`remove print: ${error}`);
    return c.json<UiResponse>({ showToast: 'Could not remove' }, 200);
  }
});

// Moderators: check that the daily 00:05 UTC job is scheduled for this subreddit, and schedule it
// if it is missing (the post-creation code ignores a second run on the same day).
menu.post('/schedule', async (c) => {
  try {
    if (!(await isMod()))
      return c.json<UiResponse>({ showToast: 'Moderators only' }, 200);
    const jobs = await scheduler.listJobs();
    const daily = jobs.filter((j) => j.name === 'daily-post' && 'cron' in j);
    if (daily.length)
      return c.json<UiResponse>(
        {
          showToast: `Daily post is scheduled (${daily.length} job, cron ${(daily[0] as { cron: string }).cron} UTC)`,
        },
        200
      );
    await scheduler.runJob({ name: 'daily-post', cron: '5 0 * * *' });
    return c.json<UiResponse>(
      {
        showToast:
          'Daily post was not scheduled. Scheduled it now (00:05 UTC).',
      },
      200
    );
  } catch (error) {
    console.error(`schedule check: ${error}`);
    return c.json<UiResponse>(
      { showToast: 'Could not check the schedule' },
      200
    );
  }
});
