// Pure game rules: payouts, royalties and the community-print format.
// No JSON or DOM imports, so `npm run test:unit` can load this file directly.

export const WELCOME_COINS = 100;

/** Daily runway rewards, by final rank (1-based). Everyone who posted gets something. */
export const rewardFor = (rank: number): number => (rank === 1 ? 300 : rank === 2 ? 200 : rank === 3 ? 150 : rank <= 10 ? 80 : 30);
export const REWARD_TABLE: [string, number][] = [
  ['1st', 300],
  ['2nd', 200],
  ['3rd', 150],
  ['4th–10th', 80],
  ['Everyone who posts', 30],
];
/** coins a print's maker earns each time someone else posts a fit wearing it */
export const ROYALTY = 5;

// ---------------- Community prints (player-made assets) ----------------
// A print is a 12x12 pixel tile drawn in the garment palette. Anyone can publish one;
// anyone can wear it on a top, bottom, dress, outerwear piece, bag, hat or scarf.

export const PRINT_SIZE = 12;
/** one char per pixel: '.' = see-through to the garment color, '0'-'9','a'-'i' = COLORS index */
export const PRINT_CHARS = '0123456789abcdefghi';
export type ArtDef = { id: string; name: string; by: string; px: string; uses: number; at: number };
export const isArtId = (x: unknown): x is string => typeof x === 'string' && /^p[0-9a-z]{3,16}$/.test(x);
export const validPx = (px: unknown): px is string =>
  typeof px === 'string' && px.length === PRINT_SIZE * PRINT_SIZE && [...px].every((c) => c === '.' || PRINT_CHARS.includes(c)) && /[^.]/.test(px);
/** optional line a player adds to their fit comment: one line, no control characters, 140 max */
export const NOTE_MAX = 140;
export const cleanNote = (x: unknown): string => {
  if (typeof x !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return x.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX);
};
export const cleanArtName = (x: unknown): string | null => {
  if (typeof x !== 'string') return null;
  const t = x.replace(/[^\w '’!?&-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return t.length >= 2 ? t : null;
};
