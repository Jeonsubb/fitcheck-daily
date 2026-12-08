// Renders the tile thumbnails (items, hairstyles, expressions, brows) into one sprite.
// Run through tools/build-icons.mjs, which writes public/icons.webp + src/shared/icons.json.
import { createDoll } from '../src/client/three/doll';
import { SPECIES, defaultLook, ITEMS, HAIRS, HAIR_FOR, FACES, BROWS, signature, type ItemDef, type Look } from '../src/shared/wardrobe';

const CELL = 112;
const COLS = 20;
const host = document.getElementById('h')!;
const d = createDoll(host);
d.setStyle({ bounce: 0 });

// showroom colour per slot, so tiles compare shapes, not colours
const SHOW: Record<string, number> = { top: 3, bottom: 9, dress: 12, outer: 15, shoes: 0, acc: 7 };
// square crop [x, y, size] in the 600x900 snapshot
const HEAD: [number, number, number] = [95, 90, 410];
const crop = (it: ItemDef): [number, number, number] => {
  const slot = it.slot, base = it.base, type = it.p['type'] ?? '';
  // hoods live on the head, onesies need the whole figure
  if (it.p['hoodup']) return slot === 'dress' ? [0, 40, 600] : [70, 40, 460];
  if (base === 'hat' && ['crown', 'party', 'witch', 'wizard', 'tophat', 'chef', 'halo', 'ears', 'horns', 'antenna', 'propeller', 'cowboy'].includes(type)) return [50, 0, 500];
  if (base === 'back') return type === 'tail' ? [150, 480, 380] : [20, 290, 560];
  if (base === 'held') return type === 'teddy' ? [40, 440, 380] : [180, 330, 420];
  if (slot === 'shoes' && (it.p['ears'] || it.p['wings'] || it.p['toe'] === 'curl')) return [190, 678, 220];
  if (slot === 'bottom' && (it.p['shape'] === 'tutu' || it.p['leg'] === 'bell' || it.p['leg'] === 'harem')) return [100, 498, 400];
  if (slot === 'dress' && it.p['skirt'] === 'tutu') return [50, 398, 500];
  if (slot === 'top') return [140, 435, 320];
  if (slot === 'outer') return [110, 430, 370];
  if (slot === 'bottom') return [110, 560, 340];
  if (slot === 'dress') return [70, 430, 460];
  if (slot === 'shoes') return [205, 730, 170];
  if (['hat', 'hair', 'eyewear', 'tech'].includes(base) || ['hoop', 'stud', 'drop', 'bandana', 'earmuffs'].includes(type)) return HEAD;
  if (base === 'bag') return [40, 400, 500];
  if (base === 'legs') return [130, 580, 320];
  if (base === 'hand' || ['bangle', 'bracelet', 'watch', 'rings'].includes(type)) return [60, 520, 260];
  return [140, 430, 320];
};

const shot = (l: Look) => d.snapshot({ title: '', user: '', day: 0 });
const draw = async (g: CanvasRenderingContext2D, url: string, k: number, box: [number, number, number]) => {
  const im = new Image();
  im.src = url;
  await im.decode();
  g.drawImage(im, box[0], box[1], box[2], box[2], (k % COLS) * CELL, Math.floor(k / COLS) * CELL, CELL, CELL);
};

(window as any).build = async () => {
  const jobs: { key: string; look: Look; box: [number, number, number] }[] = [];
  for (const it of ITEMS) {
    const l: Look = { ...defaultLook(it.gender === 'm' ? 'm' : 'f'), bg: 0 };
    const g = { id: it.id, color: SHOW[it.slot] ?? 3, pattern: 'solid' as const, pcolor: 17, ...signature(it) };
    if (it.slot === 'acc') l.acc = [g];
    else if (it.slot === 'dress') Object.assign(l, { dress: g, top: null, bottom: null });
    else (l as any)[it.slot] = g;
    if (it.slot === 'acc' && it.base === 'hair' && it.p['type'] === 'scrunchie') l.hair = 'h_bun';
    jobs.push({ key: it.id, look: l, box: crop(it) });
  }
  for (const [id] of HAIRS) jobs.push({ key: id, look: { ...defaultLook(HAIR_FOR.f.includes(id) ? 'f' : 'm'), hair: id, hairColor: 1 }, box: [60, 40, 480] });
  for (const [id] of FACES) jobs.push({ key: id, look: { ...defaultLook(), face: id }, box: [185, 205, 280] });
  for (const [id] of BROWS) jobs.push({ key: id, look: { ...defaultLook(), brows: id }, box: [195, 200, 270] });
  const cv = document.createElement('canvas');
  cv.width = COLS * CELL;
  cv.height = Math.ceil(jobs.length / COLS) * CELL;
  const g = cv.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  const map: Record<string, number> = {};
  for (let k = 0; k < jobs.length; k++) {
    const j = jobs[k]!;
    d.setLook(j.look);
    await draw(g, shot(j.look), k, j.box);
    map[j.key] = k;
  }
  return { url: cv.toDataURL('image/webp', 0.82), map, cols: COLS, cell: CELL, w: cv.width, h: cv.height };
};

// window.buildSpecies() -> { url }: one 180x200 cell per SPECIES entry, saved as public/species.webp
(window as any).buildSpecies = async () => {
  const W = 180, H = 200;
  const cv = document.createElement('canvas');
  cv.width = SPECIES.length * W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  for (let k = 0; k < SPECIES.length; k++) {
    const sp = SPECIES[k]!;
    const l: Look = { ...defaultLook(), species: sp.id, skin: sp.id === 'human' ? 1 : 0, bg: k % 6 };
    d.setLook(l);
    const im = new Image();
    im.src = shot(l);
    await im.decode();
    g.drawImage(im, SP_BOX[0], SP_BOX[1], SP_BOX[2], SP_BOX[3], k * W, 0, W, H);
  }
  return { url: cv.toDataURL('image/webp', 0.86) };
};
const SP_BOX: [number, number, number, number] = [90, 0, 420, 467];
(window as any).probe = (patch: Partial<Look> = {}) => {
  const l = { ...defaultLook(), ...patch } as Look;
  d.setLook(l);
  return shot(l);
};
