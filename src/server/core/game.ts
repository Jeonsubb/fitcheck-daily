import { context, media, redis, reddit } from '@devvit/web/server';
import { RichTextBuilder } from '@devvit/shared-types/richtext/RichTextBuilder.js';
import {
  SPECIES,
  WELCOME_COINS,
  checkRules,
  cleanNote,
  fitCredit,
  lockedSpecies,
  rewardFor,
  validateLook,
  validateWardrobe,
  type Look,
  type Wardrobe,
  COLORS,
  MAX_PRINTS_PER_DAY,
  ROYALTY,
  artsIn,
  cleanArtName,
  isArtId,
  validPx,
  type ArtDef,
} from '../../shared/wardrobe';
import {
  ROUND_SECONDS,
  type Entry,
  type Reward,
  type Wallet,
} from '../../shared/api';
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
  start: (d: number) => `fc:${d}:start`,
  /** fit comment id -> `${day}:${username}`, so a deleted comment can be found again */
  fitByComment: 'fc:fit-by-comment',
  /** hash: coins, welcomed, lastReward (JSON) */
  wallet: (u: string) => `fc:wallet:${u}`,
  /** hash: animal id → '1' */
  owned: (u: string) => `fc:owned:${u}`,
  /** hash: user → coins paid for that day's runway (makes the payout idempotent) */
  rewards: (d: number) => `fc:${d}:rewards`,
  /** the app's pinned comment that explains a day's runway */
  thread: (d: number) => `fc:${d}:thread`,
  /** community prints: one JSON per print, ranked lists, per-day counters */
  art: (id: string) => `fc:art:${id}`,
  artsTop: 'fc:arts:top',
  artsNew: 'fc:arts:new',
  artsBy: (u: string) => `fc:arts:by:${u}`,
  artCount: (d: number) => `fc:${d}:artcount`,
  /** hash: print id → JSON {mod, at}: prints taken down by a moderator (also the audit log) */
  artsRemoved: 'fc:arts:removed',
  // print id -> number of players who reported it; one report per player per print
  artsReported: 'fc:arts:reported',
  artReports: (id: string) => `fc:art:reports:${id}`,
  /** hash: `${printId}:${wearer}` → '1', so a maker is paid once per wearer per day */
  royalty: (d: number) => `fc:${d}:royalty`,
};
const k = keys;
// situations can contain their own quotes (“u up?”); strip them before wrapping the title in quotes
export const bare = (t: string) => t.replace(/[“”"]/g, '');

type Stored = {
  mediaUrl: string;
  commentId: string;
  permalink: string;
  look: Look;
  secs?: number;
  note?: string;
};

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
  ...(typeof s.secs === 'number' ? { secs: s.secs } : {}),
  ...(s.note ? { note: s.note } : {}),
  ...lookOf(s),
});
function lookOf(s: Stored): { look?: Look } {
  const l = s.look && Object.keys(s.look).length ? validateLook(s.look) : null;
  return l ? { look: l } : {};
}

// ---- the 180-second round: the server keeps the start time so a reload can't reset the clock
export const readStart = async (
  day: number,
  user: string | null
): Promise<number | null> => {
  if (!user) return null;
  const v = num(await redis.hGet(k.start(day), user));
  return v > 0 ? v : null;
};
export const startRound = async (
  day: number,
  user: string
): Promise<number> => {
  await redis.hSetNX(k.start(day), user, String(Date.now()));
  return (await readStart(day, user)) ?? Date.now();
};

/** Test subreddit only: wipe the caller's round for `day` so the whole flow (timer, music,
 *  posting) can be played again. The old comment stays on Reddit but leaves the runway. */
export const TEST_SUBREDDIT = 'fitcheck_daily_dev';
export const replayRound = async (day: number, user: string) => {
  const s = parse(await redis.hGet(k.entries(day), user));
  if (s?.commentId) await redis.hDel(k.fitByComment, [s.commentId]);
  await redis.hDel(k.entries(day), [user]);
  await redis.zRem(k.scores(day), [user]);
  await redis.hDel(k.start(day), [user]);
};

export const readMine = async (
  day: number,
  user: string | null
): Promise<Entry | null> => {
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
            await forgetFit(s.commentId);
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

/** A player deleted their fit comment (or it was removed): take it off the runway and forget
 *  it. Devvit Rules ask apps to respect deletions; coins already paid out stay paid. */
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

export const readRunway = async (
  day: number,
  limit = 24
): Promise<{ runway: Entry[]; entries: number }> => {
  const [top, entries] = await Promise.all([
    redis.zRange(k.scores(day), 0, limit - 1, { by: 'rank', reverse: true }),
    redis.hLen(k.entries(day)),
  ]);
  const raws = top.length
    ? await redis.hMGet(
        k.entries(day),
        top.map((t) => t.member)
      )
    : [];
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

export const submitFit = async (
  day: number,
  user: string,
  rawLook: unknown,
  image: unknown,
  rawNote?: unknown
): Promise<SubmitResult> => {
  if (isClosed(day))
    return { ok: false, message: 'This runway has closed. Try today’s post!' };
  const look = validateLook(rawLook);
  if (!look) return { ok: false, message: 'That outfit could not be read.' };
  const info = dayInfo(day);
  const owned = Object.keys(await redis.hGetAll(k.owned(user)));
  const locked = lockedSpecies(look, owned);
  if (locked)
    return {
      ok: false,
      message: `Buy the ${locked.name} first (${locked.cost} coins).`,
    };
  for (const a of artsIn(look))
    if (!(await redis.get(k.art(a))) || (await redis.hGet(k.artsRemoved, a)))
      return {
        ok: false,
        message: 'One of your prints was removed. Pick another.',
      };
  const started = await readStart(day, user);
  if (!started)
    return { ok: false, message: 'Start the 180-second round first.' };
  const used = (Date.now() - started) / 1000;
  const secs = Math.min(ROUND_SECONDS, Math.max(1, Math.round(used)));
  // Rules gate an early post. When the clock runs out, whatever you're wearing goes out.
  if (used < ROUND_SECONDS) {
    const failing = checkRules(look, info.theme).filter((r) => !r.ok);
    if (failing.length)
      return { ok: false, message: `Rule not met: ${failing[0]!.label}` };
  }
  if (
    typeof image !== 'string' ||
    !/^data:image\/(jpeg|png);base64,/.test(image) ||
    image.length > 3_000_000
  ) {
    return { ok: false, message: 'Image missing or too large.' };
  }
  const postId = context.postId;
  if (!postId) return { ok: false, message: 'Missing post.' };
  // One fit per person per day.
  const claimed = await redis.hSetNX(k.entries(day), user, 'pending');
  if (!claimed) {
    const existing = parse(await redis.hGet(k.entries(day), user));
    return existing
      ? { ok: false, message: 'You already posted today’s fit.' }
      : { ok: false, message: 'Posting… try again in a moment.' };
  }

  try {
    const asset = await media.upload({ url: image, type: 'image' });
    // The pinned "how the runway works" comment goes up with the first fit if the post doesn't have it yet.
    const threadId = await ensureThread(day, postId);
    // The credit line always names the player: until an app version is approved, Reddit posts
    // runAs:'USER' comments from the app account for everyone except the app owner, with no error.
    const note = cleanNote(rawNote);
    // Devvit rule: a plain fit goes under the pinned runway comment; a fit with the player's own line
    // can stand as its own comment. If the pinned comment isn't there yet, it goes top-level.
    const parent = (note || !threadId ? postId : threadId) as `t1_${string}`;
    const credit = fitCredit(day, bare(info.theme.title), user, secs);
    const body = () => {
      const b = new RichTextBuilder();
      if (note) b.paragraph((p) => p.text({ text: note }));
      return b
        .paragraph((p) => p.text({ text: credit }))
        .image({ mediaUrl: asset.mediaUrl, caption: `styled by u/${user}` });
    };
    let postedAs: 'user' | 'app' = 'user';
    let comment;
    try {
      comment = await reddit.submitComment({
        id: parent,
        richtext: body(),
        runAs: 'USER',
      });
      if ((comment.authorName ?? user).toLowerCase() !== user.toLowerCase())
        postedAs = 'app';
    } catch (e) {
      // Fall back to an app comment (same text, it already credits the player) so the fit can still be voted on.
      console.log('user comment failed, falling back to app', e);
      postedAs = 'app';
      // (top-level, the path that has always worked)
      comment = await reddit.submitComment({ id: postId, richtext: body() });
    }
    const stored: Stored = {
      mediaUrl: asset.mediaUrl,
      commentId: comment.id,
      permalink: comment.permalink,
      look,
      secs,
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
  await redis.hSet(k.user(user), {
    lastDay: String(day),
    streak: String(streak),
    best: String(Math.max(num(u['best']), streak)),
  });
};

export const readMe = async (user: string | null) => {
  if (!user) return { streak: 0, wins: 0 };
  const [u, wins] = await Promise.all([
    redis.hGetAll(k.user(user)),
    redis.zScore(k.wins, user),
  ]);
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
  const { runway } = await readRunway(day, 1);
  const winner = runway[0] ?? null;
  await redis.set(k.winner(day), JSON.stringify(winner));
  await payRunway(day);
  if (winner) {
    await redis.zIncrBy(k.wins, winner.username, 1);
    // the winner's flair picks up the new crown (and their streak)
    await syncFlair(winner.username);
    const postId = await redis.get(k.posted(day));
    if (postId) {
      try {
        await reddit.submitComment({
          id: postId as `t3_${string}`,
          text: `👑 **Runway closed.** u/${winner.username} wins T.P.O #${day} (“${bare(dayInfo(day).theme.title)}”) with ${winner.score} upvotes. New theme is up on the subreddit!`,
        });
      } catch (e) {
        console.log('winner comment skipped', e);
      }
    }
  }
  return winner;
};

// ---- outfit drafts (server copy, so Reddit app webviews that drop localStorage don't lose work)
export const readDraft = async (
  user: string | null
): Promise<Wardrobe | null> => {
  if (!user) return null;
  try {
    return validateWardrobe(
      JSON.parse((await redis.get(k.draft(user))) ?? 'null')
    );
  } catch {
    return null;
  }
};
export const saveDraft = async (user: string, w: Wardrobe) => {
  await redis.set(k.draft(user), JSON.stringify(w), {
    expiration: new Date(Date.now() + 30 * 86400_000),
  });
};

// ---- coins: earned on the runway, spent on animal characters (clothes are free)
const parseReward = (raw: string | undefined): Reward | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Reward;
  } catch {
    return null;
  }
};

export const readWallet = async (user: string | null): Promise<Wallet> => {
  if (!user) return { coins: 0, owned: [], lastReward: null };
  // every player starts with a little, once
  if (await redis.hSetNX(k.wallet(user), 'welcomed', '1'))
    await redis.hIncrBy(k.wallet(user), 'coins', WELCOME_COINS);
  const [w, owned] = await Promise.all([
    redis.hGetAll(k.wallet(user)),
    redis.hGetAll(k.owned(user)),
  ]);
  return {
    coins: num(w['coins']),
    owned: Object.keys(owned),
    lastReward: parseReward(w['lastReward']),
  };
};

/** Pay every fit on a closed runway by final rank. Safe to run twice: each player is paid once. */
export const payRunway = async (day: number) => {
  const all = await redis.zRange(k.scores(day), 0, -1, {
    by: 'rank',
    reverse: true,
  });
  for (const [i, e] of all.entries()) {
    const coins = rewardFor(i + 1);
    if (!(await redis.hSetNX(k.rewards(day), e.member, String(coins))))
      continue;
    const reward: Reward = { day, rank: i + 1, of: all.length, coins };
    await redis.hIncrBy(k.wallet(e.member), 'coins', coins);
    await redis.hSet(k.wallet(e.member), {
      lastReward: JSON.stringify(reward),
    });
  }
};

export const seenReward = async (user: string) => {
  await redis.hDel(k.wallet(user), ['lastReward']);
};

export type BuyResult =
  { ok: true; wallet: Wallet } | { ok: false; message: string };
export const buySpecies = async (
  user: string,
  id: unknown
): Promise<BuyResult> => {
  const sp = SPECIES.find((s) => s.id === id);
  if (!sp || sp.cost === 0) return { ok: false, message: 'Nothing to buy.' };
  const w = await readWallet(user);
  if (w.owned.includes(sp.id)) return { ok: true, wallet: w };
  if (w.coins < sp.cost)
    return { ok: false, message: `You need ${sp.cost - w.coins} more coins.` };
  // Claim the animal first, so two taps at once (or two devices) can only ever pay once for it…
  if (!(await redis.hSetNX(k.owned(user), sp.id, String(Date.now()))))
    return { ok: true, wallet: await readWallet(user) };
  // …then spend, and undo both if the balance went negative (two different animals bought at
  // once can't overspend)
  const left = await redis.hIncrBy(k.wallet(user), 'coins', -sp.cost);
  if (left < 0) {
    await redis.hIncrBy(k.wallet(user), 'coins', sp.cost);
    await redis.hDel(k.owned(user), [sp.id]);
    return { ok: false, message: 'Not enough coins.' };
  }
  return { ok: true, wallet: await readWallet(user) };
};

// ---- Reddit-native extras: pinned runway comment, flair, avatar, join
export const THREAD_TEXT = (day: number, title: string) =>
  `**The runway for T.P.O #${day}: “${title}”**\n\nEvery picture in the replies to this comment is someone’s fit (fits with a line of their own stand as comments on the post), styled in 180 seconds in the game above. Upvote the ones that nailed it. The most upvoted fit at 00:00 UTC takes the crown and 300 coins; everyone who walks earns coins, which unlock animal characters in the game.\n\nGot a situation you’d like to dress for? Reply here with it. We read every pitch and add the best ones to the rotation.`;

/** The app's pinned comment explaining the runway. Created with the post, or lazily on the first fit. */
export const ensureThread = async (
  day: number,
  postId: string
): Promise<string | null> => {
  const existing = await redis.get(k.thread(day));
  if (existing) return existing;
  if (!(await redis.hSetNX(k.lock(day), 'thread', '1'))) return null;
  try {
    const c = await reddit.submitComment({
      id: postId as `t3_${string}`,
      text: THREAD_TEXT(day, bare(dayInfo(day).theme.title)),
    });
    await redis.set(k.thread(day), c.id);
    try {
      await c.distinguish(true);
    } catch (e) {
      console.log('could not pin the runway comment', e);
    }
    return c.id;
  } catch (e) {
    console.log('runway comment skipped', e);
    await redis.hDel(k.lock(day), ['thread']);
    return null;
  }
};

export const flairText = (me: { streak: number; wins: number }) =>
  [
    me.wins > 0 ? `👑 ${me.wins}` : '',
    me.streak > 1 ? `🔥 ${me.streak}-day streak` : '',
  ]
    .filter(Boolean)
    .join(' · ') || 'On the runway';

/** user flair = crowns + current streak, refreshed when the player posts and when they win */
export const syncFlair = async (user: string) => {
  const sub = context.subredditName;
  if (!sub) return;
  try {
    await reddit.setUserFlair({
      subredditName: sub,
      username: user,
      text: flairText(await readMe(user)),
    });
  } catch (e) {
    console.log('flair skipped', e);
  }
};

export const readProfile = async (user: string | null) => {
  if (!user) return { avatar: null, joined: false };
  const avatar = await reddit.getSnoovatarUrl(user).then(
    (u) => u ?? null,
    () => null
  );
  return { avatar, joined: (await redis.hGet(k.user(user), 'joined')) === '1' };
};

/** only from the player's own tap on Join (Devvit user-action rules) */
export const joinSubreddit = async (user: string) => {
  await reddit.subscribeToCurrentSubreddit();
  await redis.hSet(k.user(user), { joined: '1' });
};

// ---- community prints (player-made 12x12 pixel patterns anyone can wear)
const parseArt = (raw: string | undefined | null): ArtDef | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ArtDef;
  } catch {
    return null;
  }
};

/** The maker earns ROYALTY coins the first time each other player posts a fit wearing the print
 *  that day. Every wear counts toward the print's popularity. */
const payRoyalties = async (day: number, user: string, look: Look) => {
  for (const id of artsIn(look)) {
    // a moderator may have removed the print while this fit was being posted: never recreate it
    if (await redis.hGet(k.artsRemoved, id)) continue;
    const art = parseArt(await redis.get(k.art(id)));
    if (!art) continue;
    await redis.zIncrBy(k.artsTop, id, 1);
    await redis.set(k.art(id), JSON.stringify({ ...art, uses: art.uses + 1 }));
    if (art.by === user) continue;
    if (!(await redis.hSetNX(k.royalty(day), `${id}:${user}`, '1'))) continue;
    await redis.hIncrBy(k.wallet(art.by), 'coins', ROYALTY);
  }
};

export type ArtResult =
  { ok: true; art: ArtDef } | { ok: false; message: string };
export const createArt = async (
  day: number,
  user: string,
  rawName: unknown,
  rawPx: unknown
): Promise<ArtResult> => {
  const name = cleanArtName(rawName);
  if (!name)
    return { ok: false, message: 'Give your print a name (2–24 letters).' };
  if (!validPx(rawPx, COLORS.length))
    return { ok: false, message: 'Draw something first.' };
  const n = await redis.hIncrBy(k.artCount(day), user, 1);
  if (n > MAX_PRINTS_PER_DAY) {
    await redis.hIncrBy(k.artCount(day), user, -1);
    return {
      ok: false,
      message: `${MAX_PRINTS_PER_DAY} new prints a day. Come back tomorrow!`,
    };
  }
  const id =
    'p' +
    Date.now().toString(36) +
    Math.floor(Math.random() * 1296)
      .toString(36)
      .padStart(2, '0');
  if (!isArtId(id)) return { ok: false, message: 'Try again.' };
  const art: ArtDef = {
    id,
    name,
    by: user,
    px: rawPx,
    uses: 0,
    at: Date.now(),
  };
  await redis.set(k.art(id), JSON.stringify(art));
  await redis.zAdd(k.artsTop, { member: id, score: 0 });
  await redis.zAdd(k.artsNew, { member: id, score: art.at });
  await redis.zAdd(k.artsBy(user), { member: id, score: art.at });
  return { ok: true, art };
};

const loadArts = async (ids: string[]): Promise<ArtDef[]> => {
  const out: ArtDef[] = [];
  for (const id of ids) {
    if (!isArtId(id)) continue;
    if (await redis.hGet(k.artsRemoved, id)) continue;
    const a = parseArt(await redis.get(k.art(id)));
    if (a) out.push(a);
  }
  return out;
};

/** the gallery: most worn, newest, and the player's own */
export const readArts = async (user: string | null) => {
  const [top, fresh, mine] = await Promise.all([
    redis.zRange(k.artsTop, 0, 23, { by: 'rank', reverse: true }),
    redis.zRange(k.artsNew, 0, 23, { by: 'rank', reverse: true }),
    user
      ? redis.zRange(k.artsBy(user), 0, 11, { by: 'rank', reverse: true })
      : Promise.resolve([]),
  ]);
  const [t, f, m] = await Promise.all([
    loadArts(top.map((x) => x.member)),
    loadArts(fresh.map((x) => x.member)),
    loadArts(mine.map((x) => x.member)),
  ]);
  return { top: t, fresh: f, mine: m };
};

/** the prints worn by some looks (runway fits, the player's drafts), so the client can draw them */
export const readArtsById = async (ids: string[]) =>
  loadArts([...new Set(ids)].slice(0, 60));

// ---------------- moderation: take down a community print ----------------
/** prints a moderator can pick from: most worn ∪ newest, deduped */
export const artsForModeration = async (): Promise<
  (ArtDef & { reports: number })[]
> => {
  const [reported, top, fresh] = await Promise.all([
    redis.zRange(k.artsReported, 0, 24, { by: 'rank', reverse: true }),
    redis.zRange(k.artsTop, 0, 14, { by: 'rank', reverse: true }),
    redis.zRange(k.artsNew, 0, 24, { by: 'rank', reverse: true }),
  ]);
  // reported prints first, so a moderator sees them at the top of the list
  const count = new Map(reported.map((x) => [x.member, x.score]));
  const ids = [
    ...new Set([...reported, ...top, ...fresh].map((x) => x.member)),
  ];
  return (await loadArts(ids)).map((a) => ({
    ...a,
    reports: count.get(a.id) ?? 0,
  }));
};

/** a print this many different players report comes down on its own, before a moderator looks */
export const REPORTS_TO_HIDE = 3;

/** One report per player per print. Moderators see reported prints first in the takedown menu. */
export const reportArt = async (
  raw: unknown,
  user: string
): Promise<'ok' | 'gone' | 'bad'> => {
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!isArtId(id)) return 'bad';
  if (await redis.hGet(k.artsRemoved, id)) return 'gone';
  if (!(await redis.get(k.art(id)))) return 'gone';
  if (await redis.hSetNX(k.artReports(id), user, '1')) {
    const n = await redis.zIncrBy(k.artsReported, id, 1);
    console.log(`print ${id} reported by u/${user} (${n})`);
    if (n >= REPORTS_TO_HIDE) await removeArt(id, `${n} player reports`);
  }
  return 'ok';
};

/** Idempotent. Leaves a tombstone so a royalty payout racing the removal can't bring it back. */
export const removeArt = async (
  raw: unknown,
  mod: string
): Promise<ArtDef | 'gone' | 'bad'> => {
  const id = Array.isArray(raw) ? raw[0] : raw;
  if (!isArtId(id)) return 'bad';
  const art = parseArt(await redis.get(k.art(id)));
  await redis.hSet(k.artsRemoved, {
    [id]: JSON.stringify({ mod, at: Date.now() }),
  });
  await redis.zRem(k.artsTop, [id]);
  await redis.zRem(k.artsNew, [id]);
  if (art) await redis.zRem(k.artsBy(art.by), [id]);
  await redis.del(k.art(id));
  console.log(
    `print ${id} removed by u/${mod}`,
    art ? `("${art.name}" by u/${art.by})` : '(already gone)'
  );
  return art ?? 'gone';
};
