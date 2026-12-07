import type { Wardrobe, Look, Theme } from './wardrobe';

export type Entry = {
  username: string;
  mediaUrl: string;
  commentId: string;
  permalink: string;
  score: number;
};

export type DayInfo = { day: number; dateLabel: string; theme: Theme; closesAt: number };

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
  /** the player's saved outfits (both bodies), so nothing is lost between sessions/devices */
  draft: Wardrobe | null;
};

export type SubmitRequest = { look: Look; image: string };
export type SubmitResponse = { type: 'submit'; entry: Entry; postedAs: 'user' | 'app' };

export type RunwayResponse = { type: 'runway'; runway: Entry[]; entries: number };

export type SplashResponse = {
  type: 'splash';
  info: DayInfo;
  entries: number;
  posted: boolean;
  topImage: string | null;
  winnerImage: string | null;
  winnerName: string | null;
};

export type ErrorResponse = { status: 'error'; message: string };
