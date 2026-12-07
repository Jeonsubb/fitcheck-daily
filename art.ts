import type { Placed } from '../../shared/wardrobe';
// Sticker shapes (point details), drawn as SVG and used as decal textures on the 3D doll.
const INK = '#2b211c';
const path = (d: string, fill: string) =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>`;
const line = (d: string, w = 1.6) =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;


// ---------- stickers (point details) ----------
export const stickerSvg = (s: Placed['s'], color: string) => {
  const f = color;
  switch (s) {
    case 'star':
      return path('M0,-14 L4,-4 L14,-4 L6,3 L9,13 L0,7 L-9,13 L-6,3 L-14,-4 L-4,-4 Z', f);
    case 'heart':
      return path('M0,12 C-16,0 -14,-14 -6,-14 C-2,-14 0,-10 0,-8 C0,-10 2,-14 6,-14 C14,-14 16,0 0,12 Z', f);
    case 'flower':
      return [0, 72, 144, 216, 288].map((a) => `<ellipse rx="5" ry="8" transform="rotate(${a}) translate(0,-8)" fill="${f}" stroke="${INK}" stroke-width="1.8"/>`).join('') + `<circle r="4.5" fill="#f4c542" stroke="${INK}" stroke-width="1.8"/>`;
    case 'bolt':
      return path('M3,-15 L-9,2 L-1,2 L-4,15 L9,-3 L1,-3 Z', f);
    case 'cherry':
      return line('M-5,0 Q-2,-12 6,-14 M5,2 Q4,-8 6,-14', 1.8) + `<circle cx="-6" cy="5" r="6" fill="${f}" stroke="${INK}" stroke-width="1.8"/><circle cx="6" cy="7" r="6" fill="${f}" stroke="${INK}" stroke-width="1.8"/>`;
    case 'moon':
      return path('M4,-13 C-10,-12 -14,6 -2,12 C6,15 12,10 13,6 C2,9 -6,-2 4,-13 Z', f);
    case 'sparkle':
      return path('M0,-14 Q2,-2 14,0 Q2,2 0,14 Q-2,2 -14,0 Q-2,-2 0,-14 Z', f);
    case 'smile':
      return `<circle r="12" fill="${f}" stroke="${INK}" stroke-width="1.8"/><circle cx="-4" cy="-3" r="1.6" fill="${INK}"/><circle cx="4" cy="-3" r="1.6" fill="${INK}"/>` + line('M-6,3 Q0,9 6,3', 1.8);
    case 'patch':
      return `<rect x="-14" y="-10" width="28" height="20" rx="3" fill="${f}" stroke="${INK}" stroke-width="1.8" stroke-dasharray="3 2"/><text x="0" y="4" font-family="Courier New, monospace" font-size="10" font-weight="700" text-anchor="middle" fill="${INK}">OK</text>`;
    case 'stud':
      return `<circle r="5" fill="${f}" stroke="${INK}" stroke-width="1.6"/><circle cx="-1.5" cy="-1.5" r="1.4" fill="#fff" opacity=".7"/>`;
  }
};

