import { context, redis, reddit } from '@devvit/web/server';
import type { Issue } from '../../shared/api';
import { dayInfo, todayNumber } from './day';
import { bare, ensureThread, keys, readWinner } from './game';

export const createDailyPost = async (
  day: number = todayNumber(),
  force = false
) => {
  if (!force) {
    const existing = await redis.get(keys.posted(day));
    if (existing) return { id: existing, created: false };
  }
  const info = dayInfo(day);
  const post = await reddit.submitCustomPost({
    title: `T.P.O #${day}: ${info.theme.title} ${info.theme.blurb}`.trim(),
    postData: { day },
    textFallback: {
      text: `T.P.O #${day}: “${bare(info.theme.title)}”. Dress up, post your fit in the comments, upvotes pick the winner. Open on new Reddit or the app to play.`,
    },
  });
  await redis.set(keys.posted(day), post.id);
  await ensureThread(day, post.id);
  return { id: post.id, created: true };
};

/** Where a closed post should send people: today's post if it exists, else the subreddit
 *  (between the 00:00 close and the 00:05 daily post, or if the daily job failed). Never throws. */
export const todayLink = async (): Promise<{
  url: string;
  title: string;
  kind: 'post' | 'sub';
} | null> => {
  const sub = context.subredditName;
  if (!sub) return null;
  try {
    const day = todayNumber();
    const id = await redis.get(keys.posted(day));
    if (id) {
      return {
        url: `https://www.reddit.com/r/${sub}/comments/${id.replace(/^t3_/, '')}/`,
        title: dayInfo(day).theme.title,
        kind: 'post',
      };
    }
  } catch (e) {
    console.log('todayLink lookup failed', e);
  }
  return { url: `https://www.reddit.com/r/${sub}/`, title: '', kind: 'sub' };
};

/** The "Back issues" shelf: up to 10 past days that this subreddit posted, newest first.
 *  Only days with a recorded post (`fc:posted:{day}`) are listed, so days before the app was
 *  installed simply don't appear. One read per day, three for days that have a post. */
export const readIssues = async (exclude: number): Promise<Issue[]> => {
  const sub = context.subredditName;
  if (!sub) return [];
  const today = todayNumber();
  const days: number[] = [];
  for (let d = today - 1; d >= Math.max(1, today - 10); d--)
    if (d !== exclude) days.push(d);
  const rows = await Promise.all(
    days.map(async (day): Promise<Issue | null> => {
      try {
        const id = await redis.get(keys.posted(day));
        if (!id) return null;
        const [w, entries] = await Promise.all([
          readWinner(day),
          redis.hLen(keys.entries(day)),
        ]);
        const info = dayInfo(day);
        return {
          day,
          title: info.theme.title,
          tint: info.theme.tint,
          date: info.dateLabel.replace(/, \d{4}$/, ''),
          url: `https://www.reddit.com/r/${sub}/comments/${id.replace(/^t3_/, '')}/`,
          winner: w
            ? { name: w.username, score: w.score, image: w.mediaUrl }
            : null,
          entries,
        };
      } catch {
        return null;
      }
    })
  );
  return rows.filter((x): x is Issue => x !== null);
};
