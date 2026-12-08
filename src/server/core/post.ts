import { redis, reddit } from '@devvit/web/server';
import { dayInfo, todayNumber } from './day';
import { ensureThread, keys } from './game';

export const createDailyPost = async (day: number = todayNumber(), force = false) => {
  if (!force) {
    const existing = await redis.get(keys.posted(day));
    if (existing) return { id: existing, created: false };
  }
  const info = dayInfo(day);
  const post = await reddit.submitCustomPost({
    title: `Fit Check #${day}: ${info.theme.title} ${info.theme.blurb}`,
    postData: { day },
    textFallback: { text: `Fit Check #${day}: "${info.theme.title}" ${info.theme.blurb} Dress a character for it, post your fit on the runway thread, upvotes pick the winner. Open on new Reddit or the app to play.` },
  });
  await redis.set(keys.posted(day), post.id);
  await ensureThread(day, post.id);
  return { id: post.id, created: true };
};
