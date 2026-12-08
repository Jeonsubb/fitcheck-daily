import { context, media, redis, reddit } from '@devvit/web/server';
import { RichTextBuilder } from '@devvit/shared-types/richtext/RichTextBuilder.js';
import {
  ROYALTY,
  SPECIES,
  WELCOME_COINS,
  artsIn,
  checkRules,
  cleanArtName,
  isArtId,
  isStarter,
  itemById,
  lockedIn,
  rewardFor,
  speciesKey,
  unlockCost,
  validPx,
  validateLook,
  validateWardrobe,
  type ArtDef,
  type Look,
  type Wardrobe,
  cleanNote,
} from '../../shared/wardrobe';
import type { Entry, Reward, Wallet } from '../../shared/api';
import { dayInfo, todayNumber } from './day';

export const keys = {
  entries: (d: number) => `fc:${d}:entries`,
  scores: (d: number) => `fc:${d}:scores`,
  refreshed: (d: number) => `fc:${d}:refreshed`,
  winner: (d: number) => `fc:${d}:winner`,
  lock: (d: number) => `fc:${d}:lock`,
  user: (u: string) => `fc:user:${u}`,
  wins: 'fc:wins',
  posted: (d: number) => `fc:posted:${d}`,
  draft: (u: string) => `fc:draft:${u}`,
  /** hash: coins, welcomed, lastReward (JSON) */
  wallet: (u: string) => `fc:wallet:${u}`,
  /** hash of unlocked item ids and sp:<species> keys */
  owned: (u: string) => `fc:owned:${u}`,
  /** fit comment id -> `${day}:${username}`, so a deleted comment can be found again */
  fitByComment: 'fc:fit-by-comment',
  rewards: (d: number) => `fc:${d}:rewards`,
  royalty: (d: number) => `fc:${d}:royalty`,
  art: (id: string) => `fc:art:${id}`,
  artsTop: 'fc:arts:top',
  artsNew: 'fc:arts:new',
  artsBy: (u: string) => `fc:arts:by:${u}`,
  artCount: (d: number) => `fc:${d}:artcount`,
  /** the app's pinned "how the runway works" comment on a day's post */
  thread: (d: number) => `fc:${d}:thread`,
};
const k = keys;

type Stored = { mediaUrl: string; commentId: string; permalink: string; look: Look; note?: string };

const num = (v: string | undefined | null) => {
  const n = v ? Number(v) : 0;
  return Number.isFinite(n) ? n : 0;
};

export const dayForCurrentPost = (): number => {
  const raw = context.postData?.['day'];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) return raw;
  return todayNumber();
};

export const isClosed = (day: number) => day < todayNumber();

const parse = (raw: string | undefined): Stored | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Stored;
  } catch {
    return null;
  }
};

const toEntry = (username: string, s: Stored, score: number): Entry => ({
  username,
  mediaUrl: s.mediaUrl,
  commentId: s.commentId,
  permalink: s.permalink,
  score,
  ...(s.note ? { note: s.note } : {}),
});

export const readMine = async (day: number, user: string | null): Promise<Entry | null> => {
  if (!user) return null;
  const s = parse(await redis.hGet(k.entries(day), user));
  if (!s) return null;
  return toEntry(user, s, (await redis.zScore(k.scores(day), user)) ?? 1);
};

// Pull fresh upvote counts from Reddit, at most every 45s unless forced.
export const refreshScores = async (day: number, force = false) => {
  const last = num(await redis.get(k.refreshed(day)));
  if (!force && Date.now() - last < 45_000) return;
  await redis.set(k.refreshed(day), String(Date.now()));
  const all = await redis.hGetAll(k.entries(day));
  const list = Object.entries(all);
  for (let i = 0; i < list.length; i += 10) {
    await Promise.all(
      list.slice(i, i + 10).map(async ([user, raw]) => {
        const s = parse(raw);
        if (!s?.commentId.startsWith('t1_')) return;
        try {
          const c = await reddit.getCommentById(s.commentId as `t1_${string}`);
          if (c.removed || c.spam) {
            await redis.zRem(k.scores(day), [user]);
            return;
          }
          await redis.zAdd(k.scores(day), { member: user, score: c.score });
        } catch (e) {
          console.log('score fetch failed', user, e);
        }
      })
    );
  }
};

/** A player deleted their fit comment (or it was removed): take it off the runway and forget it.
 *  Devvit Rules ask apps to respect deletions; coins already paid out stay paid. */
export const forgetFit = async (commentId: string) => {
  const ref = await redis.hGet(k.fitByComment, commentId);
  if (!ref) return false;
  const cut = ref.indexOf(':');
  const day = Number(ref.slice(0, cut));
  const user = ref.slice(cut + 1);
  const s = parse(await redis.hGet(k.entries(day), user));
  if (s && s.commentId === commentId) {
    await redis.zRem(k.scores(day), [user]);
    await redis.hDel(k.entries(day), [user]);
  }
  await redis.hDel(k.fitByComment, [commentId]);
  return true;
};

export const readRunway = async (day: number, limit = 24): Promise<{ runway: Entry[]; entries: number }> => {
  const [top, entries] = await Promise.all([
    redis.zRange(k.scores(day), 0, limit - 1, { by: 'rank', reverse: true }),
    redis.hLen(k.entries(day)),
  ]);
  const raws = top.length ? await redis.hMGet(k.entries(day), top.map((t) => t.member)) : [];
  const runway: Entry[] = [];
  top.forEach((t, i) => {
    const s = parse(raws[i] ?? undefined);
    if (s) runway.push(toEntry(t.member, s, t.score));
  });
  return { runway, entries };
};

export type SubmitResult =
  | { ok: true; entry: Entry; postedAs: 'user' | 'app' }
  | { ok: false; message: string };

export const submitFit = async (day: number, user: string, rawLook: unknown, image: unknown, rawNote?: unknown): Promise<SubmitResult> => {
  if (isClosed(day)) return { ok: false, message: 'This runway has closed. Try today’s post!' };
  const look = validateLook(rawLook);
  if (!look) return { ok: false, message: 'That outfit could not be read.' };
  const info = dayInfo(day);
  const failing = checkRules(look, info.theme).filter((r) => !r.ok);
  if (failing.length) return { ok: false, message: `Rule not met: ${failing[0]!.label}` };
  const wallet = await readWallet(user);
  const locked = lockedIn(look, wallet.owned);
  if (locked.items.length || locked.species) return { ok: false, message: 'Unlock the pieces you are trying on first.' };
  for (const a of artsIn(look)) if (!(await redis.get(k.art(a)))) return { ok: false, message: 'One of your prints was removed. Pick another.' };
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png);base64,/.test(image) || image.length > 3_000_000) {
    return { ok: false, message: 'Image missing or too large.' };
  }
  const postId = context.postId;
  if (!postId) return { ok: false, message: 'Missing post.' };
  // One fit per person per day.
  const claimed = await redis.hSetNX(k.entries(day), user, 'pending');
  if (!claimed) {
    const existing = parse(await redis.hGet(k.entries(day), user));
    return existing ? { ok: false, message: 'You already posted today’s fit.' } : { ok: false, message: 'Posting… try again in a moment.' };
  }

  try {
    const asset = await media.upload({ url: image, type: 'image' });
    // Fits are top-level comments from the player's own account, so they show up (with the
    // picture) right under the post. They were briefly replies to the pinned comment, but Reddit
    // folds replies under a pinned comment behind "1 more reply", which hid every fit.
    await ensureThread(day, postId);
    const target = postId;
    // The credit line names the player because, until an app version is approved, Reddit posts
    // runAs:'USER' comments from the app account for everyone except the app owner.
    const note = cleanNote(rawNote);
    const credit = `Fit Check #${day} · “${info.theme.title}” · styled by u/${user}`;
    const body = () => {
      const b = new RichTextBuilder();
      if (note) b.paragraph((p) => p.text({ text: note }));
      return b.paragraph((p) => p.text({ text: credit })).image({ mediaUrl: asset.mediaUrl, caption: info.theme.title });
    };
    let postedAs: 'user' | 'app' = 'user';
    let comment;
    try {
      comment = await reddit.submitComment({ id: target as `t3_${string}`, richtext: body(), runAs: 'USER' });
      if ((comment.authorName ?? user).toLowerCase() !== user.toLowerCase()) postedAs = 'app';
    } catch (e) {
      // Fall back to an app comment (same text, it already credits the player) so the fit can still be voted on.
      console.log('user comment failed, falling back to app', e);
      postedAs = 'app';
      comment = await reddit.submitComment({ id: target as `t3_${string}`, richtext: body() });
    }
    const stored: Stored = {
      mediaUrl: asset.mediaUrl,
      commentId: comment.id,
      permalink: comment.permalink,
      look,
      ...(note ? { note } : {}),
    };
    await redis.hSet(k.entries(day), { [user]: JSON.stringify(stored) });
    await redis.hSet(k.fitByComment, { [comment.id]: `${day}:${user}` });
    await redis.zAdd(k.scores(day), { member: user, score: 1 });
    await bumpStreak(day, user);
    await payRoyalties(day, user, look);
    await syncFlair(user);
    return { ok: true, entry: toEntry(user, stored, 1), postedAs };
  } catch (e) {
    console.error('submit failed', e);
    await redis.hDel(k.entries(day), [user]);
    return { ok: false, message: 'Could not post your fit. Try again.' };
  }
};

const bumpStreak = async (day: number, user: string) => {
  const u = await redis.hGetAll(k.user(user));
  const lastDay = num(u['lastDay']);
  let streak = num(u['streak']);
  if (day === lastDay + 1) streak += 1;
  else if (day > lastDay) streak = 1;
  if (day < lastDay) return;
  await redis.hSet(k.user(user), { lastDay: String(day), streak: String(streak), best: String(Math.max(num(u['best']), streak)) });
};

export const readMe = async (user: string | null) => {
  if (!user) return { streak: 0, wins: 0 };
  const [u, wins] = await Promise.all([redis.hGetAll(k.user(user)), redis.zScore(k.wins, user)]);
  let streak = num(u['streak']);
  if (num(u['lastDay']) < todayNumber() - 1) streak = 0;
  return { streak, wins: wins ?? 0 };
};

export const readWinner = async (day: number): Promise<Entry | null> => {
  const raw = await redis.get(k.winner(day));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Entry;
  } catch {
    return null;
  }
};

// Crown yesterday's best-upvoted fit. Idempotent.
export const resolveDay = async (day: number): Promise<Entry | null> => {
  if (!isClosed(day)) return null;
  const existing = await readWinner(day);
  if (existing) return existing;
  if (!(await redis.hSetNX(k.lock(day), 'lock', '1'))) return null;
  await refreshScores(day, true);
  const { runway } = await readRunway(day, 1000);
  const winner = runway[0] ?? null;
  await redis.set(k.winner(day), JSON.stringify(winner));
  await payRunwayRewards(day, runway);
  if (winner) {
    await redis.zIncrBy(k.wins, winner.username, 1);
    const sub = context.subredditName;
    if (sub) {
      try {
        await reddit.setUserFlair({ subredditName: sub, username: winner.username, text: flairText(await readMe(winner.username)) });
      } catch (e) {
        console.log('flair skipped', e);
      }
    }
    const postId = await redis.get(k.posted(day));
    if (postId) {
      try {
        await reddit.submitComment({
          id: ((await redis.get(k.thread(day))) ?? postId) as `t3_${string}`,
          text: `👑 **Runway closed.** u/${winner.username} wins Fit Check #${day} (“${dayInfo(day).theme.title}”) with ${winner.score} upvotes. New theme is up on the subreddit!`,
        });
      } catch (e) {
        console.log('winner comment skipped', e);
      }
    }
  }
  return winner;
};

// ---- outfit drafts (server copy, so Reddit app webviews that drop localStorage don't lose work)
export const readDraft = async (user: string | null): Promise<Wardrobe | null> => {
  if (!user) return null;
  try {
    return validateWardrobe(JSON.parse((await redis.get(k.draft(user))) ?? 'null'));
  } catch {
    return null;
  }
};
export const saveDraft = async (user: string, w: Wardrobe) => {
  await redis.set(k.draft(user), JSON.stringify(w), { expiration: new Date(Date.now() + 30 * 86400_000) });
};

// ---------------- wallet, unlocks and runway rewards ----------------

const parseJson = <T>(raw: string | undefined | null): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};

export const readWallet = async (user: string | null): Promise<Wallet> => {
  if (!user) return { coins: 0, owned: [], lastReward: null };
  // first visit: a welcome purse so a new player can unlock something right away
  if (await redis.hSetNX(k.wallet(user), 'welcomed', '1')) await redis.hIncrBy(k.wallet(user), 'coins', WELCOME_COINS);
  const [w, owned] = await Promise.all([redis.hGetAll(k.wallet(user)), redis.hGetAll(k.owned(user))]);
  return { coins: num(w['coins']), owned: Object.keys(owned), lastReward: parseJson<Reward>(w['lastReward']) };
};

export type UnlockResult = { ok: true; wallet: Wallet } | { ok: false; message: string };

export const unlock = async (user: string, kind: unknown, id: unknown): Promise<UnlockResult> => {
  let key: string;
  let cost: number;
  if (kind === 'item' && typeof id === 'string') {
    const it = itemById(id);
    if (!it) return { ok: false, message: 'Unknown item.' };
    if (isStarter(it.id)) return { ok: false, message: 'That one is already yours.' };
    key = it.id;
    cost = unlockCost(it);
  } else if (kind === 'species' && typeof id === 'string') {
    const sp = SPECIES.find((x) => x.id === id);
    if (!sp || sp.cost === 0) return { ok: false, message: 'Unknown character.' };
    key = speciesKey(sp.id);
    cost = sp.cost;
  } else return { ok: false, message: 'Bad request.' };
  await readWallet(user);
  // Claim the item first, so two taps at once can only ever pay once for it…
  if (!(await redis.hSetNX(k.owned(user), key, String(Date.now())))) return { ok: true, wallet: await readWallet(user) };
  // …then spend, and undo both if the balance went negative (two different unlocks can't overspend)
  const left = await redis.hIncrBy(k.wallet(user), 'coins', -cost);
  if (left < 0) {
    await redis.hIncrBy(k.wallet(user), 'coins', cost);
    await redis.hDel(k.owned(user), [key]);
    return { ok: false, message: `You need ${cost - (left + cost)} more coins.` };
  }
  return { ok: true, wallet: await readWallet(user) };
};

const giveCoins = async (user: string, amount: number) => {
  if (amount > 0) await redis.hIncrBy(k.wallet(user), 'coins', amount);
};

// Everyone on the closed runway is paid by final rank. Idempotent per (day, user).
const payRunwayRewards = async (day: number, runway: Entry[]) => {
  for (let i = 0; i < runway.length; i++) {
    const e = runway[i]!;
    if (!(await redis.hSetNX(k.rewards(day), e.username, String(i + 1)))) continue;
    const coins = rewardFor(i + 1);
    await giveCoins(e.username, coins);
    const reward: Reward = { day, rank: i + 1, of: runway.length, coins };
    await redis.hSet(k.wallet(e.username), { lastReward: JSON.stringify(reward) });
  }
};

/** a print's maker earns ROYALTY coins the first time each other player posts a fit wearing it that day */
const payRoyalties = async (day: number, user: string, look: Look) => {
  for (const id of artsIn(look)) {
    const art = parseJson<ArtDef>(await redis.get(k.art(id)));
    if (!art) continue;
    await redis.zIncrBy(k.artsTop, id, 1);
    await redis.set(k.art(id), JSON.stringify({ ...art, uses: art.uses + 1 }));
    if (art.by === user) continue;
    if (!(await redis.hSetNX(k.royalty(day), `${id}:${user}`, '1'))) continue;
    await giveCoins(art.by, ROYALTY);
  }
};

export const seenReward = async (user: string) => {
  await redis.hDel(k.wallet(user), ['lastReward']);
};

// ---------------- community prints ----------------

export const MAX_PRINTS_PER_DAY = 3;

export const createArt = async (day: number, user: string, rawName: unknown, rawPx: unknown): Promise<{ ok: true; art: ArtDef } | { ok: false; message: string }> => {
  const name = cleanArtName(rawName);
  if (!name) return { ok: false, message: 'Give your print a name (2–24 letters).' };
  if (!validPx(rawPx)) return { ok: false, message: 'Draw something first.' };
  const n = await redis.hIncrBy(k.artCount(day), user, 1);
  if (n > MAX_PRINTS_PER_DAY) {
    await redis.hIncrBy(k.artCount(day), user, -1);
    return { ok: false, message: `${MAX_PRINTS_PER_DAY} new prints a day. Come back tomorrow!` };
  }
  const id = 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0');
  if (!isArtId(id)) return { ok: false, message: 'Try again.' };
  const art: ArtDef = { id, name, by: user, px: rawPx, uses: 0, at: Date.now() };
  await redis.set(k.art(id), JSON.stringify(art));
  await redis.zAdd(k.artsTop, { member: id, score: 0 });
  await redis.zAdd(k.artsNew, { member: id, score: art.at });
  await redis.zAdd(k.artsBy(user), { member: id, score: art.at });
  return { ok: true, art };
};

const loadArts = async (ids: string[]): Promise<ArtDef[]> => {
  const out: ArtDef[] = [];
  for (const id of ids) {
    const a = parseJson<ArtDef>(await redis.get(k.art(id)));
    if (a) out.push(a);
  }
  return out;
};

export const readArts = async (user: string | null) => {
  const [top, fresh, mine] = await Promise.all([
    redis.zRange(k.artsTop, 0, 23, { by: 'rank', reverse: true }),
    redis.zRange(k.artsNew, 0, 23, { by: 'rank', reverse: true }),
    user ? redis.zRange(k.artsBy(user), 0, 11, { by: 'rank', reverse: true }) : Promise.resolve([]),
  ]);
  const [t, n, m] = await Promise.all([loadArts(top.map((x) => x.member)), loadArts(fresh.map((x) => x.member)), loadArts(mine.map((x) => x.member))]);
  return { top: t, fresh: n, mine: m };
};

/** prints worn by the fits on a runway, so the client can draw them */
export const readArtsById = async (ids: string[]) => loadArts([...new Set(ids)].slice(0, 40));

// ---------------- Reddit-native extras: pinned runway thread, flair, join ----------------

export const THREAD_TEXT = (day: number, title: string) =>
  `**The runway for Fit Check #${day}: “${title}”**\n\nEvery picture in the comments below is someone’s fit, posted from the game. Upvote the ones that nailed it. The most upvoted fit at 00:00 UTC takes the crown and 300 coins; everyone who walks gets paid.`;

/** The app's pinned comment explaining the runway. Created with the post, or lazily on the first fit. */
export const ensureThread = async (day: number, postId: string): Promise<string | null> => {
  const existing = await redis.get(k.thread(day));
  if (existing) return existing;
  try {
    const c = await reddit.submitComment({ id: postId as `t3_${string}`, text: THREAD_TEXT(day, dayInfo(day).theme.title) });
    await redis.set(k.thread(day), c.id);
    try {
      await c.distinguish(true);
    } catch (e) {
      console.log('could not pin the runway thread', e);
    }
    return c.id;
  } catch (e) {
    console.log('runway thread skipped', e);
    return null;
  }
};

export const flairText = (me: { streak: number; wins: number }) =>
  [me.wins > 0 ? `👑 ${me.wins}` : '', me.streak > 1 ? `🔥 ${me.streak}-day streak` : ''].filter(Boolean).join(' · ') || 'On the runway';

/** user flair = crowns + current streak, refreshed whenever the player posts */
const syncFlair = async (user: string) => {
  const sub = context.subredditName;
  if (!sub) return;
  try {
    await reddit.setUserFlair({ subredditName: sub, username: user, text: flairText(await readMe(user)) });
  } catch (e) {
    console.log('flair skipped', e);
  }
};

export const readProfile = async (user: string | null) => {
  if (!user) return { avatar: null, joined: false };
  const avatar = await reddit.getSnoovatarUrl(user).then((u) => u ?? null, () => null);
  return { avatar, joined: (await redis.hGet(k.user(user), 'joined')) === '1' };
};

export const joinSubreddit = async (user: string) => {
  await reddit.subscribeToCurrentSubreddit();
  await redis.hSet(k.user(user), { joined: '1' });
};
