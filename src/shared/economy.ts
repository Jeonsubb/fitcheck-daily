// Characters and coins: pure rules shared by the client and the server (no JSON imports, so
// `npm run test:unit` can load this file directly).
// Clothes are all free. Coins come from runway placings and buy animal characters only.
export type Species =
  | 'human'
  | 'cat'
  | 'dog'
  | 'bunny'
  | 'bear'
  | 'frog'
  | 'fox'
  | 'panda'
  | 'gorilla';
export type SpeciesDef = {
  id: Species;
  name: string;
  /** price in coins (0 = free) */
  cost: number;
  /** fur colors; `look.skin` indexes into this for animals */
  furs: string[];
  /** muzzle / belly color */
  muzzle: string;
};
export const SPECIES: SpeciesDef[] = [
  { id: 'human', name: 'Human', cost: 0, furs: [], muzzle: '' },
  { id: 'cat', name: 'Cat', cost: 120, furs: ['#f2a65a', '#8d8f99', '#2f2b2b', '#f4ede2', '#c98b5b'], muzzle: '#fbf3e6' },
  { id: 'dog', name: 'Dog', cost: 120, furs: ['#c98b52', '#f1dfc0', '#5a3c2a', '#2f2b2b', '#e8e0d4'], muzzle: '#fbf0dc' },
  { id: 'bunny', name: 'Bunny', cost: 150, furs: ['#f6f0e8', '#d8c3ad', '#9b8e86', '#f3c9cf'], muzzle: '#ffffff' },
  { id: 'bear', name: 'Bear', cost: 200, furs: ['#8a5a3b', '#4a3326', '#d9b48a', '#f2efe9'], muzzle: '#e8cfa8' },
  { id: 'frog', name: 'Frog', cost: 200, furs: ['#7cc36a', '#4f9e5a', '#c9d96b', '#6fb6c9'], muzzle: '#eaf3c8' },
  { id: 'fox', name: 'Fox', cost: 250, furs: ['#e8742c', '#c9562b', '#d9d4cc', '#3a3330'], muzzle: '#fbf5ec' },
  { id: 'panda', name: 'Panda', cost: 300, furs: ['#f6f3ee'], muzzle: '#ffffff' },
  { id: 'gorilla', name: 'Gorilla', cost: 400, furs: ['#3a3634', '#5b5450', '#8a7f78'], muzzle: '#a8968a' },
];
// ---------------- Fit comment ----------------
/** optional line a player adds to their fit comment: one line, no control characters */
export const NOTE_MAX = 140;
export const cleanNote = (x: unknown): string => {
  if (typeof x !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return x.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
};
/** the credit line under every fit, so the player is named even when the app account posts it */
export const fitCredit = (day: number, title: string, user: string, secs: number) =>
  `Fit Check #${day} · “${title}” · styled by u/${user} in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

// ---------------- Coins ----------------
export const WELCOME_COINS = 100;
/** coins paid to every fit on a closed runway, by final rank */
export const rewardFor = (rank: number): number =>
  rank === 1 ? 300 : rank === 2 ? 200 : rank === 3 ? 150 : rank <= 10 ? 80 : 30;
export const REWARD_TABLE: [string, number][] = [
  ['1st', 300],
  ['2nd', 200],
  ['3rd', 150],
  ['4th–10th', 80],
  ['Everyone else', 30],
];
/** an animal the player has not bought yet, or null */
export const lockedSpecies = (
  l: { species?: Species | undefined },
  owned: Iterable<string>
): SpeciesDef | null => {
  const sp = SPECIES.find((x) => x.id === (l.species ?? 'human')) ?? SPECIES[0]!;
  return sp.cost > 0 && !new Set(owned).has(sp.id) ? sp : null;
};

// ---------------- Community prints (player-made assets) ----------------
// A print is a 12x12 pixel tile drawn in the garment palette. Anyone can publish one; anyone
// can wear it on any garment that takes a pattern. Clothes stay free; the maker earns ROYALTY
// coins the first time each other player posts a fit wearing it on a given day.
export const ROYALTY = 5;
export const MAX_PRINTS_PER_DAY = 3;
export const PRINT_SIZE = 12;
/** one char per pixel: '.' = see-through to the garment color, '0'-'9','a'-'z' = COLORS index */
export const PRINT_CHARS = '0123456789abcdefghijklmnopqrstuvwxyz';
export type ArtDef = { id: string; name: string; by: string; px: string; uses: number; at: number };
export const isArtId = (x: unknown): x is string => typeof x === 'string' && /^p[0-9a-z]{3,16}$/.test(x);
/** a print is exactly 12x12, only palette chars (below `colors`), and not empty */
export const validPx = (px: unknown, colors = PRINT_CHARS.length): px is string =>
  typeof px === 'string' &&
  px.length === PRINT_SIZE * PRINT_SIZE &&
  [...px].every((c) => c === '.' || (PRINT_CHARS.indexOf(c) >= 0 && PRINT_CHARS.indexOf(c) < colors)) &&
  /[^.]/.test(px);
export const cleanArtName = (x: unknown): string | null => {
  if (typeof x !== 'string') return null;
  const t = x.replace(/[^\w '’!?&-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return t.length >= 2 ? t : null;
};
