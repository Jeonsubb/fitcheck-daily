import type { Wardrobe, Look, Theme, ArtDef } from './wardrobe';

export type Entry = {
  username: string;
  mediaUrl: string;
  commentId: string;
  permalink: string;
  score: number;
  /** seconds the player used out of the round (undefined for entries made before timed rounds) */
  secs?: number;
  /** the outfit itself, so the runway can show it in 3D and spin it */
  look?: Look;
  /** the line the player added to their comment, if any */
  note?: string;
};

/** Length of one styling round. The clock starts when the player taps Start and keeps running if they leave. */
export const ROUND_SECONDS = 180;
export const fmtClock = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

export type DayInfo = {
  day: number;
  dateLabel: string;
  theme: Theme;
  closesAt: number;
};

export type InitResponse = {
  type: 'init';
  username: string | null;
  todayDay: number;
  serverNow: number;
  info: DayInfo;
  closed: boolean;
  mine: Entry | null;
  runway: Entry[];
  entries: number;
  yesterday: { info: DayInfo; winner: Entry | null } | null;
  me: { streak: number; wins: number };
  /** closed posts only: the settled winner of this post's day, and where today's game is */
  winner?: Entry | null;
  today?: TodayLink | null;
  /** the player's saved outfits (both bodies), so nothing is lost between sessions/devices */
  draft: Wardrobe | null;
  /** when this player started today's 180-second round (server ms), or null if not started */
  startedAt: number | null;
  /** coins and the animal characters this player owns */
  wallet: Wallet;
  /** the player's Reddit avatar, if they have one */
  avatar: string | null;
  subreddit: string | null;
  /** joined the subreddit from the game before */
  joined: boolean;
  /** community prints worn by the runway fits and the player's outfits */
  arts: ArtDef[];
};

/** a closed runway's payout to this player, shown once */
export type Reward = { day: number; rank: number; of: number; coins: number };
/** `owned` holds bought animal ids ('cat', 'fox'…); clothes are always free */
export type Wallet = {
  coins: number;
  owned: string[];
  lastReward: Reward | null;
};
export type BuyRequest = { species: string };
export type BuyResponse = { type: 'buy'; wallet: Wallet };

export type StartResponse = {
  type: 'start';
  startedAt: number;
  serverNow: number;
};

export type SubmitRequest = { look: Look; image: string; note?: string };
export type SubmitResponse = {
  type: 'submit';
  entry: Entry;
  postedAs: 'user' | 'app';
  /** fits on today's runway after this one (server count) */
  entries?: number;
  /** streak and crowns after posting (missing if the stats read failed) */
  me?: { streak: number; wins: number };
};

/** On a closed post: where today's game is. `post` = today's post, `sub` = the subreddit (no post yet). */
export type TodayLink = { url: string; title: string; kind: 'post' | 'sub' };

export type RunwayResponse = {
  type: 'runway';
  runway: Entry[];
  entries: number;
  arts: ArtDef[];
};

export type ArtsResponse = {
  type: 'arts';
  top: ArtDef[];
  fresh: ArtDef[];
  mine: ArtDef[];
};
export type ArtCreateRequest = { name: string; px: string };
export type ArtCreateResponse = { type: 'art'; art: ArtDef };

export type SplashResponse = {
  type: 'splash';
  info: DayInfo;
  entries: number;
  posted: boolean;
  topImage: string | null;
  winnerImage: string | null;
  winnerName: string | null;
  /** the cover: leader's name and upvotes, yesterday's winner's upvotes, runway closed */
  topName: string | null;
  topScore: number;
  winnerScore: number;
  closed: boolean;
  /** closed posts only: the settled winner of this day, and where today's game is */
  dayWinner?: { name: string; score: number; image: string } | null;
  today?: TodayLink | null;
};

export type ErrorResponse = { status: 'error'; message: string };

/** keep a short quoted phrase like “Third Wheel” on one line when the title
 * wraps. Long quotes stay breakable, or they overflow a 390px screen. */
export const keepQuotes = (t: string) =>
  t.replace(/“[^”]*”/g, (m) => (m.length > 20 ? m : m.replace(/ /g, '\u00a0')));

/** a past day on the "Back issues" shelf */
export type Issue = {
  day: number;
  title: string;
  tint: string;
  date: string;
  url: string;
  winner: { name: string; score: number; image: string } | null;
  entries: number;
};
export type IssuesResponse = { type: 'issues'; issues: Issue[] };
