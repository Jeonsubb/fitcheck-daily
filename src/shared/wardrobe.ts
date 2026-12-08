import { isArtId, type ArtDef } from './economy';
import STYLE from './style.json';
import SITUATIONS from './situations.json';
import CATALOG from './catalog.json';

// Catalog, palettes, daily themes and rule checking. Shared by client and server.

export type Slot =
  'hair' | 'brows' | 'top' | 'bottom' | 'dress' | 'outer' | 'shoes' | 'acc';

/** 'print' = a community pixel print (not in PATTERNS); the garment then carries `art` */
export type Pattern =
  | 'print'
  | 'solid'
  | 'stripes'
  | 'dots'
  | 'check'
  | 'flowers'
  | 'zigzag'
  | 'hearts'
  | 'stars'
  | 'leopard'
  | 'cow'
  | 'camo'
  | 'tiedye'
  | 'argyle';
export const PATTERNS: Pattern[] = [
  'solid',
  'stripes',
  'dots',
  'check',
  'flowers',
  'zigzag',
  'hearts',
  'stars',
  'leopard',
  'cow',
  'camo',
  'tiedye',
  'argyle',
];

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
  /** uses the second colour even without a pattern (prints, colour blocking, trims) */
  twoTone: boolean;
};

export type Family =
  | 'red'
  | 'pink'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'brown'
  | 'black'
  | 'white'
  | 'grey';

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
export const HAIR_COLORS = [
  '#1e1814',
  '#3b2a1f',
  '#6b4428',
  '#a8743f',
  '#e1c27a',
  '#c4552e',
  '#e8e3da',
  '#e889b0',
  '#5b7fd1',
  '#7cc5a6',
];
export const LIP_COLORS = [
  '#c96a6a',
  '#b0283a',
  '#e0607e',
  '#8e3b5c',
  '#d9826b',
  '#5a2a3a',
];
export const SHADOW_COLORS = [
  '#c58bd6',
  '#d9a066',
  '#6fa0d9',
  '#e07a8a',
  '#7fbf8f',
  '#c9b38a',
];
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
  ['h_twin', 'Twin tails'],
  ['h_spacebuns', 'Space buns'],
  ['h_wavy', 'Long waves'],
  ['h_hime', 'Hime cut'],
  ['h_halfup', 'Half-up knot'],
  ['h_sidepony', 'Side ponytail'],
  ['h_afro', 'Afro'],
  ['h_bowl', 'Bowl cut'],
  ['h_spiky', 'Spiky'],
  ['h_pomp', 'Pompadour'],
  ['h_mohawk', 'Mohawk'],
  ['h_bald', 'Bald'],
];
export type Body = 'f' | 'm';
/** hair shown first for each body; every style stays pickable */
export const HAIR_FOR: Record<Body, string[]> = {
  f: [
    'h_bob',
    'h_long',
    'h_pony',
    'h_bun',
    'h_curls',
    'h_pixie',
    'h_braids',
    'h_wolf',
    'h_twin',
    'h_spacebuns',
    'h_wavy',
    'h_hime',
    'h_halfup',
    'h_sidepony',
    'h_afro',
    'h_bowl',
  ],
  m: [
    'h_crew',
    'h_side',
    'h_mop',
    'h_buzz',
    'h_wolf',
    'h_curls',
    'h_pixie',
    'h_bun',
    'h_spiky',
    'h_pomp',
    'h_mohawk',
    'h_bowl',
    'h_afro',
    'h_bald',
  ],
};
export const fitsBody = (it: { gender: 'f' | 'm' | 'u' }, body: Body) =>
  it.gender === 'u' || it.gender === body;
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
  gender?: string;
  id: string;
  category: string;
  name_en: string;
  base: string;
  params: string;
  coins: number;
  features?: string;
  no?: number;
};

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
    slot === 'top' ||
    slot === 'bottom' ||
    slot === 'dress' ||
    slot === 'outer' ||
    (slot === 'acc' && ['bag', 'hat', 'scarf', 'back', 'neck'].includes(r.base));
  const twoTone =
    ['print', 'block', 'belly', 'apron', 'patch', 'suspenders', 'tail', 'raglan', 'sleevecolor'].some(
      (k) => !!p[k]
    ) ||
    (!!p['hoodup'] && p['hoodup'] !== 'plain' && p['hoodup'] !== 'shark') ||
    ['sailor', 'tie', 'bowtie', 'ruff'].includes(p['neck'] ?? '') ||
    (r.base === 'hat' &&
      ['witch', 'wizard', 'tophat', 'flowercrown', 'propeller'].includes(
        p['type'] ?? ''
      )) ||
    (r.base === 'back' &&
      ['butterfly', 'fairy', 'fox', 'dino'].includes(p['kind'] ?? ''));
  return {
    twoTone,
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
};
export { parseParams };

export const itemById = (id: string) => ITEMS.find((i) => i.id === id);

/** Statement pieces arrive with their own colours and pattern (catalog params c / pc / pattern),
 *  so a cow onesie is a cow onesie the moment it is picked. The player can still restyle it. */
export const signature = (
  it: ItemDef | undefined
): { color?: number; pcolor?: number; pattern?: Pattern } => {
  if (!it) return {};
  const n = (v: string | undefined) =>
    v !== undefined && COLORS[Number(v)] ? Number(v) : undefined;
  const pat = it.p['pattern'] as Pattern | undefined;
  const o: { color?: number; pcolor?: number; pattern?: Pattern } = {};
  const c = n(it.p['c']);
  const pc = n(it.p['pc']);
  if (c !== undefined) o.color = c;
  if (pc !== undefined) o.pcolor = pc;
  if (pat && PATTERNS.includes(pat) && it.patternable) o.pattern = pat;
  return o;
};

export type Garment = {
  id: string;
  color: number;
  pattern: Pattern;
  pcolor: number;
  zip?: boolean;
  /** community print id, when pattern is 'print' */
  art?: string;
};

export type Look = {
  body?: Body;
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
  /** human (default) or one of the animals bought with coins; `skin` then picks a fur color */
  species?: Species;
  top: Garment | null;
  bottom: Garment | null;
  dress: Garment | null;
  outer: Garment | null;
  shoes: Garment | null;
  acc: Garment[];
  bg: number;
};

export const MAX_ACC = 8;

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
  bg: 0,
});

export const garmentsOf = (l: Look): Garment[] =>
  [l.top, l.bottom, l.dress, l.outer, l.shoes, ...l.acc].filter(
    (g): g is Garment => g !== null
  );

export const lookCost = (l: Look) =>
  garmentsOf(l).reduce((a, g) => a + (itemById(g.id)?.price ?? 0), 0);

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
  | { kind: 'clash' };

/** `tint` is the day's paper colour: every situation has its own, so each day looks different. */
export type Theme = { title: string; blurb: string; rules: Rule[]; tint: string };
export const DEFAULT_TINT = '#f4f1ea';
type Situation = { title: string; twist: string; tint?: string };

// Daily situations live in situations.json so they can be edited in Fit Check Studio.
const toTheme = (x: Situation): Theme => ({
  title: x.title,
  blurb: x.twist,
  rules: [],
  tint: /^#[0-9a-f]{6}$/i.test(x.tint ?? '') ? x.tint! : DEFAULT_TINT,
});
export const THEMES: Theme[] = (SITUATIONS as Situation[]).map(toTheme);

export const setSituations = (list: Situation[]) => {
  THEMES.splice(0, THEMES.length, ...list.map(toTheme));
};
export const themeFor = (day: number): Theme =>
  THEMES[(day - 1) % THEMES.length]!;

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
      return r.slot === 'acc'
        ? 'At least one accessory'
        : `Wear ${r.slot === 'outer' ? 'outerwear' : 'a dress'}`;
    case 'noSlot':
      return r.slot === 'acc'
        ? 'No accessories'
        : `No ${r.slot === 'outer' ? 'outerwear' : 'dresses'}`;
    case 'mustItem':
      return `Wear ${r.label}`;
    case 'mustPattern':
      return `Something with ${r.pattern === 'check' ? 'gingham check' : r.pattern}`;
    case 'clash':
      return 'Two or more different patterns';
  }
};

export const checkRules = (l: Look, theme: Theme): RuleCheck[] => {
  const fams = familiesOf(l);
  const gs = garmentsOf(l);
  const pats = new Set(
    gs.filter((g) => g.pattern !== 'solid').map((g) => g.pattern)
  );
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
    }
    return { label: describeRule(r), ok };
  });
};

const inRange = (n: unknown, max: number) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < max;

const validGarment = (g: unknown, slot: Slot): g is Garment => {
  if (!g || typeof g !== 'object') return false;
  const o = g as Record<string, unknown>;
  const it = typeof o['id'] === 'string' ? itemById(o['id']) : undefined;
  return (
    !!it &&
    it.slot === slot &&
    inRange(o['color'], COLORS.length) &&
    inRange(o['pcolor'], COLORS.length) &&
    (PATTERNS.includes(o['pattern'] as Pattern) ||
      (o['pattern'] === 'print' && isArtId(o['art']))) &&
    (o['art'] === undefined || isArtId(o['art'])) &&
    (o['zip'] === undefined || typeof o['zip'] === 'boolean')
  );
};

// Server-side validation of an untrusted look.
export const validateLook = (x: unknown): Look | null => {
  if (!x || typeof x !== 'object') return null;
  const l = x as Record<string, unknown>;
  const slotOk = (k: 'top' | 'bottom' | 'dress' | 'outer' | 'shoes') =>
    l[k] === null || validGarment(l[k], k);
  const spec = SPECIES.find((x) => x.id === (l['species'] ?? 'human'));
  if (!spec) return null;
  if (
    !inRange(l['skin'], spec.id === 'human' ? SKINS.length : spec.furs.length) ||
    !inRange(l['hairColor'], HAIR_COLORS.length) ||
    !inRange(l['lips'], LIP_COLORS.length) ||
    !inRange(l['bg'], BACKDROPS.length)
  )
    return null;
  if (l['face'] !== undefined && !FACES.some(([id]) => id === l['face']))
    return null;
  if (
    !HAIRS.some(([id]) => id === l['hair']) ||
    !BROWS.some(([id]) => id === l['brows'])
  )
    return null;
  if (!(l['shadow'] === null || inRange(l['shadow'], SHADOW_COLORS.length)))
    return null;
  if (!(l['blush'] === null || inRange(l['blush'], BLUSH_COLORS.length)))
    return null;
  if (!(l['body'] === undefined || l['body'] === 'f' || l['body'] === 'm'))
    return null;
  if (
    !slotOk('top') ||
    !slotOk('bottom') ||
    !slotOk('dress') ||
    !slotOk('outer') ||
    !slotOk('shoes')
  )
    return null;
  if (l['dress'] !== null && (l['top'] !== null || l['bottom'] !== null))
    return null;
  if (
    !Array.isArray(l['acc']) ||
    l['acc'].length > MAX_ACC ||
    !l['acc'].every((g) => validGarment(g, 'acc'))
  )
    return null;
  // outfits saved before stickers were removed may still carry a `stickers` list: drop it
  const out: Record<string, unknown> = { ...l };
  delete out['stickers'];
  return out as unknown as Look;
};

/** Accessories in the same group replace each other (one hat, one pair of glasses…);
 *  everything else stacks. Returns a key, or null if the item stacks freely. */
export const accGroup = (it: {
  base: string;
  p: Record<string, string>;
}): string | null => {
  const t = it.p['type'] ?? '';
  if (
    ['hat', 'eyewear', 'tech', 'belt', 'hand', 'legs', 'scarf', 'neck', 'held'].includes(
      it.base
    )
  )
    return it.base;
  // one thing on the back at a time (wings or a cape), one tail
  if (it.base === 'back') return t === 'tail' ? 'tail' : 'back';
  if (it.base === 'jewelry' && ['hoop', 'stud', 'drop'].includes(t))
    return 'earrings';
  if (it.base === 'bag' && t === 'backpack') return 'backpack';
  return null;
};

/** Everything the player has dressed, kept separately for each body. */
export type Wardrobe = { body: Body; looks: Record<Body, Look>; at: number };
export const newWardrobe = (): Wardrobe => ({
  body: 'f',
  looks: { f: defaultLook('f'), m: defaultLook('m') },
  at: 0,
});
export const validateWardrobe = (x: unknown): Wardrobe | null => {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const body = o['body'] === 'm' ? 'm' : o['body'] === 'f' ? 'f' : null;
  const looks = o['looks'] as Record<string, unknown> | undefined;
  if (!body || !looks || typeof looks !== 'object') return null;
  const f = validateLook({ ...(looks['f'] as object), body: 'f' });
  const m = validateLook({ ...(looks['m'] as object), body: 'm' });
  if (!f || !m) return null;
  const at =
    typeof o['at'] === 'number' && Number.isFinite(o['at']) ? o['at'] : 0;
  return { body, looks: { f, m }, at };
};

// ---------------- Characters and coins ----------------
// The pure rules (species list, payouts, what is locked) live in ./economy so they can be unit-tested.
export * from './economy';

/** client-side registry of community prints the doll can draw (filled from /api/arts) */
export const ARTS = new Map<string, ArtDef>();
export const addArts = (list: ArtDef[]) => list.forEach((a) => ARTS.set(a.id, a));
/** print ids worn anywhere in a look */
export const artsIn = (l: Look): string[] => [
  ...new Set(
    garmentsOf(l)
      .map((g) => (g.pattern === 'print' ? g.art : undefined))
      .filter((x): x is string => !!x)
  ),
];
import { SPECIES, type Species, type SpeciesDef } from './economy';
export const speciesOf = (l: Pick<Look, 'species'>): SpeciesDef =>
  SPECIES.find((x) => x.id === (l.species ?? 'human')) ?? SPECIES[0]!;
export const isAnimal = (l: Pick<Look, 'species'>) =>
  (l.species ?? 'human') !== 'human';
/** the color used for skin (humans) or fur (animals) */
export const skinOf = (l: Pick<Look, 'species' | 'skin'>): string => {
  const sp = speciesOf(l);
  return sp.id === 'human'
    ? (SKINS[l.skin] ?? SKINS[0]!)
    : (sp.furs[l.skin] ?? sp.furs[0]!);
};
