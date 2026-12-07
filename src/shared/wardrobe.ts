import STYLE from './style.json';
import SITUATIONS from './situations.json';
import CATALOG from './catalog.json';

// Catalog, palettes, daily themes and rule checking. Shared by client and server.

export type Slot =
  | 'hair'
  | 'brows'
  | 'top'
  | 'bottom'
  | 'dress'
  | 'outer'
  | 'shoes'
  | 'acc';

/** 'print' = a community-made pixel print; the garment then carries `art` (the print id). */
export type Pattern = 'solid' | 'stripes' | 'dots' | 'check' | 'flowers' | 'zigzag' | 'print';
export const PATTERNS: Pattern[] = ['solid', 'stripes', 'dots', 'check', 'flowers', 'zigzag'];

export type ItemDef = {
  id: string;
  slot: Slot;
  name: string;
  /** 'f' = shown first for the female body, 'u' = everyone, 'm' = male body */
  gender: 'f' | 'm' | 'u';
  /** one-line English description shown under the name */
  blurb: string;
  price: number;
  base: string;
  p: Record<string, string>;
  colorable: boolean;
  patternable: boolean;
};

export type Family = 'red' | 'pink' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'brown' | 'black' | 'white' | 'grey';

// Garment / accessory palette
export const COLORS: { hex: string; name: string; family: Family }[] = [
  { hex: '#d9412b', name: 'Tomato', family: 'red' },
  { hex: '#9e1f2c', name: 'Wine', family: 'red' },
  { hex: '#f19bb4', name: 'Bubblegum', family: 'pink' },
  { hex: '#e8608f', name: 'Raspberry', family: 'pink' },
  { hex: '#f08a24', name: 'Tangerine', family: 'orange' },
  { hex: '#f4c542', name: 'Butter', family: 'yellow' },
  { hex: '#e6d36b', name: 'Mustard', family: 'yellow' },
  { hex: '#3f8f5a', name: 'Fern', family: 'green' },
  { hex: '#a9c97d', name: 'Matcha', family: 'green' },
  { hex: '#2d5fb3', name: 'Cobalt', family: 'blue' },
  { hex: '#8fbfe6', name: 'Sky', family: 'blue' },
  { hex: '#22335c', name: 'Navy', family: 'blue' },
  { hex: '#7e57b8', name: 'Grape', family: 'purple' },
  { hex: '#c9b2e8', name: 'Lilac', family: 'purple' },
  { hex: '#8a5a3b', name: 'Cocoa', family: 'brown' },
  { hex: '#d7b98e', name: 'Camel', family: 'brown' },
  { hex: '#26221f', name: 'Ink', family: 'black' },
  { hex: '#f4efe6', name: 'Cream', family: 'white' },
  { hex: '#9a9a98', name: 'Pebble', family: 'grey' },
];

export const SKINS: string[] = STYLE.skins;
export const HAIR_COLORS = ['#1e1814', '#3b2a1f', '#6b4428', '#a8743f', '#e1c27a', '#c4552e', '#e8e3da', '#e889b0', '#5b7fd1', '#7cc5a6'];
export const LIP_COLORS = ['#c96a6a', '#b0283a', '#e0607e', '#8e3b5c', '#d9826b', '#5a2a3a'];
export const SHADOW_COLORS = ['#c58bd6', '#d9a066', '#6fa0d9', '#e07a8a', '#7fbf8f', '#c9b38a'];
export const BLUSH_COLORS = ['#f09a9a', '#f0a77a', '#e88bb8'];
export const BACKDROPS: string[] = STYLE.backdrops;

export const HAIRS: [string, string][] = [
  ['h_bob', 'Bob'],
  ['h_long', 'Long & straight'],
  ['h_pony', 'High ponytail'],
  ['h_bun', 'Top bun'],
  ['h_curls', 'Big curls'],
  ['h_pixie', 'Pixie'],
  ['h_braids', 'Two braids'],
  ['h_wolf', 'Wolf cut'],
  ['h_crew', 'Crew cut'],
  ['h_side', 'Side part'],
  ['h_mop', 'Curtain bangs'],
  ['h_buzz', 'Buzz cut'],
];
export type Body = 'f' | 'm';
/** hair shown first for each body; every style stays pickable */
export const HAIR_FOR: Record<Body, string[]> = {
  f: ['h_bob', 'h_long', 'h_pony', 'h_bun', 'h_curls', 'h_pixie', 'h_braids', 'h_wolf'],
  m: ['h_crew', 'h_side', 'h_mop', 'h_buzz', 'h_wolf', 'h_curls', 'h_pixie', 'h_bun'],
};
export const fitsBody = (it: { gender: 'f' | 'm' | 'u' }, body: Body) => it.gender === 'u' || it.gender === body;
export const FACES: [string, string][] = [
  ['neutral', 'Normal'],
  ['smug', 'Smug'],
  ['dead', 'Dead inside'],
  ['panic', 'Panic'],
  ['cry', 'Crying'],
  ['derp', 'Derp'],
  ['sparkle', 'Main character'],
  ['wink', 'Wink'],
];
export const BROWS: [string, string][] = [
  ['b_soft', 'Soft'],
  ['b_arch', 'Arched'],
  ['b_bold', 'Bold'],
  ['b_thin', '90s thin'],
  ['b_worried', 'Worried'],
];

const SLOT_BY_CATEGORY: Record<string, Slot> = {
  Tops: 'top',
  Bottoms: 'bottom',
  'Dresses & Sets': 'dress',
  Outerwear: 'outer',
  Shoes: 'shoes',
  Accessories: 'acc',
};

export type RawItem = {
  gender?: string; id: string; category: string; name_en: string; base: string; params: string; coins: number;
  features?: string; no?: number };

const parseParams = (s: string): Record<string, string> => {
  const o: Record<string, string> = {};
  for (const kv of s.split(';')) {
    const [k, v] = kv.split('=');
    if (k) o[k.trim()] = (v ?? '1').trim();
  }
  return o;
};

const toItem = (r: RawItem): ItemDef => {
  const slot = SLOT_BY_CATEGORY[r.category] ?? 'acc';
  const p = parseParams(r.params);
  const patternable =
    slot === 'top' || slot === 'bottom' || slot === 'dress' || slot === 'outer' ||
    (slot === 'acc' && ['bag', 'hat', 'scarf'].includes(r.base));
  return {
    id: r.id,
    slot,
    name: r.name_en,
    gender: r.gender === 'f' || r.gender === 'm' ? r.gender : 'u',
    blurb: r.features ?? '',
    price: r.coins,
    base: r.base,
    p,
    colorable: !(p['pearl'] === '1' && r.base === 'jewelry'),
    patternable,
  };
};
export const ITEMS: ItemDef[] = (CATALOG as RawItem[]).map(toItem);
/** Replace the catalog in place (used by the Studio for live editing). */
export const setCatalog = (raw: RawItem[]) => {
  ITEMS.splice(0, ITEMS.length, ...raw.map(toItem));
  starter = null;
};
export { parseParams };

export const STICKERS = ['star', 'heart', 'flower', 'bolt', 'cherry', 'moon', 'sparkle', 'smile', 'patch', 'stud'] as const;
export type StickerId = (typeof STICKERS)[number];

export const itemById = (id: string) => ITEMS.find((i) => i.id === id);

export type Garment = { id: string; color: number; pattern: Pattern; pcolor: number; zip?: boolean; art?: string };
export type Placed = { s: StickerId; p: [number, number, number]; n: [number, number, number]; k: number; c: number };

export type Look = {
  body?: Body;
  /** human (default) or one of the unlockable animals; `skin` then picks a fur color */
  species?: Species;
  skin: number;
  hair: string;
  hairColor: number;
  brows: string;
  shadow: number | null; // SHADOW_COLORS index
  liner: boolean;
  blush: number | null;
  lips: number;
  freckles: boolean;
  face?: string;
  top: Garment | null;
  bottom: Garment | null;
  dress: Garment | null;
  outer: Garment | null;
  shoes: Garment | null;
  acc: Garment[];
  stickers: Placed[];
  bg: number;
};

export const MAX_ACC = 8;
export const MAX_STICKERS = 8;

export const defaultLook = (body: Body = 'f'): Look => ({
  body,
  skin: 1,
  hair: body === 'm' ? 'h_side' : 'h_bob',
  hairColor: 1,
  brows: body === 'm' ? 'b_bold' : 'b_soft',
  shadow: null,
  liner: false,
  blush: body === 'm' ? null : 0,
  lips: 0,
  freckles: false,
  top: { id: 'to01', color: 17, pattern: 'solid', pcolor: 16 },
  bottom: { id: 'bo01', color: 9, pattern: 'solid', pcolor: 17 },
  dress: null,
  outer: null,
  shoes: { id: 'sh01', color: 17, pattern: 'solid', pcolor: 16 },
  acc: [],
  stickers: [],
  bg: 0,
});

export const garmentsOf = (l: Look): Garment[] =>
  [l.top, l.bottom, l.dress, l.outer, l.shoes, ...l.acc].filter((g): g is Garment => g !== null);

export const lookCost = (l: Look) =>
  garmentsOf(l).reduce((a, g) => a + (itemById(g.id)?.price ?? 0), 0) + l.stickers.length * 2;

// ---------------- Daily themes ----------------

export type Rule =
  | { kind: 'mustColor'; family: Family }
  | { kind: 'avoidColor'; family: Family }
  | { kind: 'monochrome' }
  | { kind: 'budget'; max: number }
  | { kind: 'maxPieces'; max: number }
  | { kind: 'minPieces'; min: number }
  | { kind: 'minFamilies'; min: number }
  | { kind: 'mustSlot'; slot: 'outer' | 'dress' | 'acc' }
  | { kind: 'noSlot'; slot: 'dress' | 'outer' | 'acc' }
  | { kind: 'mustItem'; ids: string[]; label: string }
  | { kind: 'mustPattern'; pattern: Pattern }
  | { kind: 'clash' }
  | { kind: 'minStickers'; min: number };

export type Theme = { title: string; blurb: string; rules: Rule[] };

// Daily situations live in situations.json so they can be edited in Fit Check Studio.
export const THEMES: Theme[] = (SITUATIONS as { title: string; twist: string }[]).map((x) => ({
  title: x.title,
  blurb: x.twist,
  rules: [],
}));

export const setSituations = (list: { title: string; twist: string }[]) => {
  THEMES.splice(0, THEMES.length, ...list.map((x) => ({ title: x.title, blurb: x.twist, rules: [] })));
};
export const themeFor = (day: number): Theme => THEMES[(day - 1) % THEMES.length]!;

export type RuleCheck = { label: string; ok: boolean };

const familiesOf = (l: Look) =>
  garmentsOf(l)
    .filter((g) => itemById(g.id)?.colorable !== false)
    .map((g) => COLORS[g.color]?.family);

export const describeRule = (r: Rule): string => {
  switch (r.kind) {
    case 'mustColor':
      return `Wear something ${r.family}`;
    case 'avoidColor':
      return `No ${r.family}`;
    case 'monochrome':
      return 'Every piece in one color family';
    case 'budget':
      return `Total under $${r.max}`;
    case 'maxPieces':
      return `${r.max} pieces max (shoes & accessories count)`;
    case 'minPieces':
      return `At least ${r.min} pieces`;
    case 'minFamilies':
      return `At least ${r.min} different color families`;
    case 'mustSlot':
      return r.slot === 'acc' ? 'At least one accessory' : `Wear ${r.slot === 'outer' ? 'outerwear' : 'a dress'}`;
    case 'noSlot':
      return r.slot === 'acc' ? 'No accessories' : `No ${r.slot === 'outer' ? 'outerwear' : 'dresses'}`;
    case 'mustItem':
      return `Wear ${r.label}`;
    case 'mustPattern':
      return `Something with ${r.pattern === 'check' ? 'gingham check' : r.pattern}`;
    case 'clash':
      return 'Two or more different patterns';
    case 'minStickers':
      return `At least ${r.min} sticker${r.min > 1 ? 's' : ''} (point details)`;
  }
};

export const checkRules = (l: Look, theme: Theme): RuleCheck[] => {
  const fams = familiesOf(l);
  const gs = garmentsOf(l);
  const pats = new Set(gs.filter((g) => g.pattern !== 'solid').map((g) => g.pattern));
  return theme.rules.map((r) => {
    let ok = false;
    switch (r.kind) {
      case 'mustColor':
        ok = fams.includes(r.family);
        break;
      case 'avoidColor':
        ok = !fams.includes(r.family);
        break;
      case 'monochrome':
        ok = fams.length > 0 && fams.every((f) => f === fams[0]);
        break;
      case 'budget':
        ok = lookCost(l) <= r.max;
        break;
      case 'maxPieces':
        ok = gs.length <= r.max;
        break;
      case 'minPieces':
        ok = gs.length >= r.min;
        break;
      case 'minFamilies':
        ok = new Set(fams).size >= r.min;
        break;
      case 'mustSlot':
        ok = r.slot === 'acc' ? l.acc.length > 0 : l[r.slot] !== null;
        break;
      case 'noSlot':
        ok = r.slot === 'acc' ? l.acc.length === 0 : l[r.slot] === null;
        break;
      case 'mustItem':
        ok = gs.some((g) => r.ids.includes(g.id));
        break;
      case 'mustPattern':
        ok = gs.some((g) => g.pattern === r.pattern);
        break;
      case 'clash':
        ok = pats.size >= 2;
        break;
      case 'minStickers':
        ok = l.stickers.length >= r.min;
        break;
    }
    return { label: describeRule(r), ok };
  });
};

const inRange = (n: unknown, max: number) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < max;

const validGarment = (g: unknown, slot: Slot): g is Garment => {
  if (!g || typeof g !== 'object') return false;
  const o = g as Record<string, unknown>;
  const it = typeof o['id'] === 'string' ? itemById(o['id']) : undefined;
  return (
    !!it &&
    it.slot === slot &&
    inRange(o['color'], COLORS.length) &&
    inRange(o['pcolor'], COLORS.length) &&
    (PATTERNS.includes(o['pattern'] as Pattern) || (o['pattern'] === 'print' && isArtId(o['art']))) &&
    (o['art'] === undefined || isArtId(o['art'])) &&
    (o['zip'] === undefined || typeof o['zip'] === 'boolean')
  );
};

// Server-side validation of an untrusted look.
export const validateLook = (x: unknown): Look | null => {
  if (!x || typeof x !== 'object') return null;
  const l = x as Record<string, unknown>;
  const slotOk = (k: 'top' | 'bottom' | 'dress' | 'outer' | 'shoes') => l[k] === null || validGarment(l[k], k);
  const sp = l['species'] === undefined ? 'human' : l['species'];
  const spec = SPECIES.find((x) => x.id === sp);
  if (!spec) return null;
  if (!inRange(l['skin'], spec.id === 'human' ? SKINS.length : spec.furs.length)) return null;
  if (!inRange(l['hairColor'], HAIR_COLORS.length) || !inRange(l['lips'], LIP_COLORS.length) || !inRange(l['bg'], BACKDROPS.length)) return null;
  if (l['face'] !== undefined && !FACES.some(([id]) => id === l['face'])) return null;
  if (!HAIRS.some(([id]) => id === l['hair']) || !BROWS.some(([id]) => id === l['brows'])) return null;
  if (!(l['shadow'] === null || inRange(l['shadow'], SHADOW_COLORS.length))) return null;
  if (!(l['blush'] === null || inRange(l['blush'], BLUSH_COLORS.length))) return null;
  if (!(l['body'] === undefined || l['body'] === 'f' || l['body'] === 'm')) return null;
  if (!slotOk('top') || !slotOk('bottom') || !slotOk('dress') || !slotOk('outer') || !slotOk('shoes')) return null;
  if (l['dress'] !== null && (l['top'] !== null || l['bottom'] !== null)) return null;
  if (!Array.isArray(l['acc']) || l['acc'].length > MAX_ACC || !l['acc'].every((g) => validGarment(g, 'acc'))) return null;
  if (!Array.isArray(l['stickers']) || l['stickers'].length > MAX_STICKERS) return null;
  for (const s of l['stickers'] as unknown[]) {
    const o = s as Record<string, unknown>;
    if (!STICKERS.includes(o['s'] as StickerId)) return null;
    if (typeof o['k'] !== 'number' || !Number.isFinite(o['k']) || o['k'] < 0.3 || o['k'] > 3) return null;
    for (const v of ['p', 'n']) {
      const a = o[v];
      if (!Array.isArray(a) || a.length !== 3 || !a.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 5)) return null;
    }
    if (!inRange(o['c'], COLORS.length)) return null;
  }
  return x as Look;
};

/** Accessories in the same group replace each other (one hat, one pair of glasses…);
 *  everything else stacks. Returns a key, or null if the item stacks freely. */
export const accGroup = (it: { base: string; p: Record<string, string> }): string | null => {
  const t = it.p['type'] ?? '';
  if (['hat', 'eyewear', 'tech', 'belt', 'hand', 'legs', 'scarf'].includes(it.base)) return it.base;
  if (it.base === 'jewelry' && ['hoop', 'stud', 'drop'].includes(t)) return 'earrings';
  if (it.base === 'bag' && t === 'backpack') return 'backpack';
  return null;
};

/** Everything the player has dressed, kept separately for each body. */
export type Wardrobe = { body: Body; looks: Record<Body, Look>; at: number };
export const newWardrobe = (): Wardrobe => ({ body: 'f', looks: { f: defaultLook('f'), m: defaultLook('m') }, at: 0 });
export const validateWardrobe = (x: unknown): Wardrobe | null => {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const body = o['body'] === 'm' ? 'm' : o['body'] === 'f' ? 'f' : null;
  const looks = o['looks'] as Record<string, unknown> | undefined;
  if (!body || !looks || typeof looks !== 'object') return null;
  const f = validateLook({ ...(looks['f'] as object), body: 'f' });
  const m = validateLook({ ...(looks['m'] as object), body: 'm' });
  if (!f || !m) return null;
  const at = typeof o['at'] === 'number' && Number.isFinite(o['at']) ? o['at'] : 0;
  return { body, looks: { f, m }, at };
};

// ---------------- Characters: humans and unlockable animals ----------------

export type Species = 'human' | 'cat' | 'dog' | 'bunny' | 'bear' | 'fox' | 'panda' | 'frog' | 'gorilla';
export type SpeciesDef = {
  id: Species;
  name: string;
  /** unlock cost in coins (0 = free) */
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
export const speciesOf = (l: Pick<Look, 'species'>): SpeciesDef => SPECIES.find((x) => x.id === (l.species ?? 'human')) ?? SPECIES[0]!;
export const isAnimal = (l: Pick<Look, 'species'>) => (l.species ?? 'human') !== 'human';
/** the color used for skin (humans) or fur (animals) */
export const skinOf = (l: Pick<Look, 'species' | 'skin'>): string => {
  const sp = speciesOf(l);
  return sp.id === 'human' ? (SKINS[l.skin] ?? SKINS[0]!) : (sp.furs[l.skin] ?? sp.furs[0]!);
};

// ---------------- Coins & unlocks ----------------
// Every player starts with the cheaper half of each rack. Placing on the runway earns coins,
// coins unlock the rest of the rack and the animals. Try-ons are always free.

export const WELCOME_COINS = 100;
export const STARTER_PER_SLOT = 25;
let starter: Set<string> | null = null;
const starterSet = () => {
  if (starter) return starter;
  const bySlot = new Map<Slot, ItemDef[]>();
  for (const it of ITEMS) bySlot.set(it.slot, [...(bySlot.get(it.slot) ?? []), it]);
  starter = new Set();
  for (const list of bySlot.values()) {
    [...list].sort((a, b) => a.price - b.price || a.id.localeCompare(b.id)).slice(0, STARTER_PER_SLOT).forEach((it) => starter!.add(it.id));
  }
  return starter;
};
export const isStarter = (id: string) => starterSet().has(id);
export const unlockCost = (it: ItemDef) => it.price * 3;
export const speciesKey = (s: Species) => `sp:${s}`;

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

export type Locked = { items: ItemDef[]; species: SpeciesDef | null; cost: number };
/** what in this look the player has not unlocked yet (owned = item ids and `sp:<species>` keys) */
export const lockedIn = (l: Look, owned: Iterable<string>): Locked => {
  const have = new Set(owned);
  const items = [...new Map(garmentsOf(l).map((g) => [g.id, itemById(g.id)])).values()].filter(
    (it): it is ItemDef => !!it && !isStarter(it.id) && !have.has(it.id)
  );
  const sp = speciesOf(l);
  const species = sp.cost > 0 && !have.has(speciesKey(sp.id)) ? sp : null;
  return { items, species, cost: items.reduce((a, it) => a + unlockCost(it), 0) + (species?.cost ?? 0) };
};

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
export const cleanArtName = (x: unknown): string | null => {
  if (typeof x !== 'string') return null;
  const t = x.replace(/[^\w '’!?&-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return t.length >= 2 ? t : null;
};
/** client-side registry of prints the doll can draw (filled from /api/arts) */
export const ARTS = new Map<string, ArtDef>();
export const addArts = (list: ArtDef[]) => list.forEach((a) => ARTS.set(a.id, a));
export const artsIn = (l: Look) => [...new Set(garmentsOf(l).map((g) => (g.pattern === 'print' ? g.art : undefined)).filter((x): x is string => !!x))];
