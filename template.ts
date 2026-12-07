import { renderLook } from '../src/client/art/art';
import { defaultLook } from '../src/shared/wardrobe';
import { writeFileSync } from 'fs';
// Bare body template for artists: no clothes, guides at 300x600.
const bare = renderLook({ ...defaultLook(), top: null, bottom: null, shoes: null, hair: 'h_pixie' }, { noBackdrop: true });
const guides = `<g stroke="#4aa3ff" stroke-width=".6" fill="none" opacity=".7">${[50, 100, 150, 200, 250].map((x) => `<line x1="${x}" y1="0" x2="${x}" y2="600"/>`).join('')}${[100, 200, 300, 400, 500].map((y) => `<line x1="0" y1="${y}" x2="300" y2="${y}"/>`).join('')}</g>`;
writeFileSync('.harness/template.svg', bare.replace('</svg>', guides + '</svg>'));
