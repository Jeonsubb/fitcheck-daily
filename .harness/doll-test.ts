import { createDoll } from '../src/client/three/doll';
import { defaultLook, type Look } from '../src/shared/wardrobe';
const looks: Look[] = [
  defaultLook(),
  { ...defaultLook(), skin: 4, hair: 'h_long', hairColor: 0, shadow: 0, liner: true, lips: 1, top: null, bottom: null, dress: { id: 'dr29', color: 12, pattern: 'solid', pcolor: 17 }, shoes: { id: 'sh45', color: 16, pattern: 'solid', pcolor: 0 }, acc: [{ id: 'ac31', color: 0, pattern: 'solid', pcolor: 0 }, { id: 'ac28', color: 5, pattern: 'solid', pcolor: 0 }], bg: 5 },
  { ...defaultLook(), skin: 2, hair: 'h_curls', hairColor: 3, freckles: true, top: { id: 'to08', color: 16, pattern: 'solid', pcolor: 0 }, bottom: { id: 'bo35', color: 7, pattern: 'check', pcolor: 17 }, outer: { id: 'ou05', color: 15, pattern: 'solid', pcolor: 0 }, shoes: { id: 'sh31', color: 14, pattern: 'solid', pcolor: 0 }, acc: [{ id: 'ac23', color: 16, pattern: 'solid', pcolor: 0 }, { id: 'ac01', color: 17, pattern: 'stripes', pcolor: 9 }], bg: 1 },
  { ...defaultLook(), skin: 6, hair: 'h_braids', hairColor: 0, blush: 2, top: { id: 'to23', color: 2, pattern: 'flowers', pcolor: 17 }, bottom: { id: 'bo03', color: 11, pattern: 'solid', pcolor: 0 }, shoes: { id: 'sh08', color: 17, pattern: 'solid', pcolor: 0 }, acc: [{ id: 'ac20', color: 3, pattern: 'dots', pcolor: 17 }], stickers: [{ s: 'heart', p: [0.1, 2.25, 0.27], n: [0, 0, 1], k: 1, c: 0 }], bg: 2 },
  { ...defaultLook(), skin: 0, hair: 'h_pony', hairColor: 7, top: { id: 'to16', color: 16, pattern: 'solid', pcolor: 0 }, bottom: { id: 'bo16', color: 8, pattern: 'solid', pcolor: 0 }, outer: { id: 'ou29', color: 13, pattern: 'solid', pcolor: 0 }, shoes: { id: 'sh04', color: 0, pattern: 'solid', pcolor: 0 }, acc: [{ id: 'ac25', color: 4, pattern: 'solid', pcolor: 0 }, { id: 'ac48', color: 9, pattern: 'solid', pcolor: 0 }], bg: 3 },
  { ...defaultLook(), skin: 3, hair: 'h_wolf', hairColor: 8, top: { id: 'to17', color: 17, pattern: 'stripes', pcolor: 9 }, bottom: { id: 'bo32', color: 16, pattern: 'zigzag', pcolor: 5 }, outer: { id: 'ou01', color: 0, pattern: 'solid', pcolor: 0 }, shoes: { id: 'sh09', color: 14, pattern: 'solid', pcolor: 0 }, acc: [{ id: 'ac15', color: 1, pattern: 'solid', pcolor: 0 }, { id: 'ac41', color: 5, pattern: 'check', pcolor: 0 }], bg: 4 },
  { ...defaultLook(), skin: 5, hair: 'h_bun', hairColor: 1, top: { id: 'to32', color: 5, pattern: 'solid', pcolor: 0 }, bottom: { id: 'bo27', color: 9, pattern: 'solid', pcolor: 0 }, outer: { id: 'ou15', color: 13, pattern: 'solid', pcolor: 0 }, acc: [{ id: 'ac12', color: 3, pattern: 'solid', pcolor: 0 }, { id: 'ac34', color: 16, pattern: 'solid', pcolor: 0 }], bg: 0 },
  { ...defaultLook(), skin: 7, hair: 'h_pixie', hairColor: 9, top: null, bottom: null, dress: { id: 'dr43', color: 9, pattern: 'solid', pcolor: 0 }, shoes: { id: 'sh30', color: 16, pattern: 'solid', pcolor: 0 }, acc: [{ id: 'ac14', color: 4, pattern: 'solid', pcolor: 0 }], bg: 1 },
];
const FACES = ['neutral', 'smug', 'panic', 'dead', 'sparkle', 'derp', 'cry', 'wink'];
looks.forEach((l, i) => (l.face = FACES[i]));
const grid = document.getElementById('g')!;
(window as any).__shots = [];
looks.forEach((l) => {
  const cell = document.createElement('div');
  cell.style.cssText = 'width:440px;height:760px;display:inline-block';
  grid.appendChild(cell);
  const d = createDoll(cell);
  d.setLook(l);
  cell.style.background = ['#f2e6d0', '#cfe3d4', '#f3cfc6', '#d2d9f0', '#f5e39a', '#e9d3ef'][l.bg]!;
});
(window as any).__ready = true;
