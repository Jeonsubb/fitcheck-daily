// Fit Check 3D: a toon-shaded vinyl-figure doll. Every garment is generated from its
// catalog parameters (fit, length, sleeve, neckline, leg shape...), so the 300-item
// catalog renders without hand-modelled meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BACKDROPS,
  BLUSH_COLORS,
  COLORS,
  HAIR_COLORS,
  LIP_COLORS,
  SHADOW_COLORS,
  isAnimal,
  skinOf,
  speciesOf,
  itemById,
  type Garment,
  type Look,
  type Pattern,
  ARTS,
  PRINT_CHARS,
  PRINT_SIZE,
} from '../../shared/wardrobe';

const INK = 0x2b211c;
const V = (x: number, y: number) => new THREE.Vector2(x, y);
const col = (i: number) => COLORS[i]?.hex ?? '#cccccc';

// ---------------- materials ----------------
import DEFAULT_STYLE from '../../shared/style.json';
import { createInk, paperGrain } from './ink';

export type Style = typeof DEFAULT_STYLE;
// Shared, mutable: wardrobe.ts reads skins/backdrops from the same object.
export const STYLE: Style = DEFAULT_STYLE;

let gradient = new THREE.DataTexture(new Uint8Array(4), 1, 1);
const rebuildGradient = () => {
  const bands = STYLE.toonBands;
  const data = new Uint8Array(bands.length * 4);
  bands.forEach((v, i) => {
    const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
    data.set([c, c, c, 255], i * 4);
  });
  const t = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  gradient = t;
};
rebuildGradient();
const faceGradient = () => {
  const lo = Math.round(Math.max(0.95, STYLE.toonBands[0] ?? 0.95) * 255);
  const t = new THREE.DataTexture(
    new Uint8Array([lo, lo, lo, 255, 255, 255, 255, 255]),
    2,
    1,
    THREE.RGBAFormat
  );
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
};

// Toon shading plus a soft rim light, so forms read as moulded vinyl instead of flat polygons.
// Optional hand-drawn fold lines: a tile of tapered crease strokes rising from hems,
// multiplied into the garment colour in the garment's own UVs (around x along).
// Shadow hatching: diagonal pen strokes in screen space wherever the key light doesn't reach
// (the toon shadow band), with a cross layer in the deepest part. Shared uniforms so every
// material follows the renderer's pixel ratio without a recompile.
const hatchU = {
  hatch: { value: 0 },
  hatchPx: { value: 6 },
  hatchInk: { value: new THREE.Color(INK) },
};
const HATCH_GLSL = `
  #if NUM_DIR_LIGHTS > 0
  {
    float ndl = dot(normalize(normal), directionalLights[0].direction);
    vec2 fc = gl_FragCoord.xy / hatchPx;
    // a slow wobble so the strokes don't look ruled
    float wob = sin(fc.y * 0.21 + fc.x * 0.05) * 0.18;
    float d1 = abs(fract((fc.x + fc.y) * 0.5 + wob) - 0.5);
    float d2 = abs(fract((fc.x - fc.y) * 0.5 - wob) - 0.5);
    float aa = 1.2 / hatchPx;
    float l1 = 1.0 - smoothstep(0.1, 0.1 + aa, d1);
    float l2 = 1.0 - smoothstep(0.08, 0.08 + aa, d2);
    // strokes fade in past the terminator; the cross layer only in the core shadow
    float m1 = smoothstep(0.0, -0.18, ndl);
    float m2 = smoothstep(-0.45, -0.7, ndl);
    float h = max(l1 * m1, l2 * m2) * hatch;
    outgoingLight = mix(outgoingLight, outgoingLight * mix(vec3(1.0), hatchInk * 2.2, 0.5) * 0.62, h);
  }
  #endif
`;
const addRim = (
  m: THREE.MeshToonMaterial | THREE.MeshPhongMaterial,
  folds = false
) => {
  const strength = STYLE.rim;
  const rc = new THREE.Color(STYLE.rimColor);
  const fold = folds && STYLE.folds > 0;
  if (fold) m.defines = { ...(m.defines ?? {}), USE_UV: '' };
  m.onBeforeCompile = (shader) => {
    shader.uniforms['rimStrength'] = { value: strength };
    shader.uniforms['rimColor'] = { value: rc };
    let head = 'uniform float rimStrength;\nuniform vec3 rimColor;\n';
    let frag = shader.fragmentShader;
    if (fold) {
      shader.uniforms['foldMap'] = { value: foldTexture() };
      shader.uniforms['foldStrength'] = { value: STYLE.folds };
      shader.uniforms['foldOff'] = { value: foldOffset(m) };
      head +=
        'uniform sampler2D foldMap;\nuniform float foldStrength;\nuniform vec3 foldOff;\n';
      // each garment shifts and rescales the crease tile (stable per colour), so a top and a
      // skirt don't share the same crease positions
      frag = frag.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         diffuseColor.rgb *= mix(1.0, texture2D(foldMap, vUv * vec2(foldOff.z, 1.0) + foldOff.xy).r, foldStrength);`
      );
    }
    const hatch = !m.userData['noHatch'];
    if (hatch) {
      shader.uniforms['hatch'] = hatchU.hatch;
      shader.uniforms['hatchPx'] = hatchU.hatchPx;
      shader.uniforms['hatchInk'] = hatchU.hatchInk;
      head +=
        'uniform float hatch;\nuniform float hatchPx;\nuniform vec3 hatchInk;\n';
    }
    shader.fragmentShader =
      head +
      frag.replace(
        '#include <opaque_fragment>',
        `float rimF = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
         outgoingLight += rimColor * smoothstep(0.55, 1.0, rimF) * rimStrength;
         ${hatch ? HATCH_GLSL : ''}
         #include <opaque_fragment>`
      );
  };
  m.customProgramCacheKey = () =>
    `rim-${strength}-${STYLE.rimColor}-${fold ? STYLE.folds : 0}-${m.userData['noHatch'] ? 0 : 1}`;
  return m;
};

// a stable per-material crease offset: hashed from the colour (or map), never random, so
// re-dressing the doll doesn't make the folds jump
const foldOffset = (m: THREE.MeshToonMaterial | THREE.MeshPhongMaterial) => {
  const key =
    (m.map ? String(m.map.repeat.x) + (m.map.source.uuid ?? '') : '') +
    m.color.getHexString();
  let h = 2166136261;
  for (let i = 0; i < key.length; i++)
    h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const r = (k: number) => ((h >>> (k * 8)) & 255) / 255;
  return new THREE.Vector3(r(0), r(1) * 0.15 - 0.075, 2.5 + r(2) * 1.5);
};
let maxAniso = 1;
let foldTex: THREE.Texture | null = null;
const foldTexture = () => {
  if (foldTex) return foldTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 256);
  // seeded so every garment gets the same, stable creases
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.lineCap = 'round';
  const stroke = (
    x: number,
    fromY: number,
    len: number,
    bend: number,
    w: number
  ) => {
    // a tapered, slightly curved crease drawn as short segments that thin out
    const N = 14;
    let px = x;
    let py = fromY;
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const nx = x + Math.sin(t * Math.PI * 0.9) * bend;
      const ny = fromY + Math.sign(len) * Math.abs(len) * t;
      g.lineWidth = Math.max(0.6, w * (1 - t * 0.85));
      g.strokeStyle = `rgba(0,0,0,${0.7 * (1 - t * 0.55)})`;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(nx, ny);
      g.stroke();
      px = nx;
      py = ny;
    }
  };
  // canvas y is flipped against UV v: canvas bottom (y=256) = v 0 = the hem of a lathe shell
  for (let i = 0; i < 3; i++) {
    const x = 30 + i * 85 + rnd() * 30;
    stroke(x, 258, -(80 + rnd() * 70), (rnd() - 0.5) * 22, 7);
  }
  for (let i = 0; i < 2; i++) {
    const x = 70 + i * 110 + rnd() * 30;
    stroke(x, -2, 45 + rnd() * 35, (rnd() - 0.5) * 16, 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  foldTex = t;
  return t;
};

// --- small 2D drawing helpers for pattern tiles and chest prints ---
const seeded = (seed: number) => {
  let v = seed;
  return () => (v = (v * 16807) % 2147483647) / 2147483647;
};
const wrapDraw = (fn: (ox: number, oy: number) => void) => {
  for (const ox of [-128, 0, 128]) for (const oy of [-128, 0, 128]) fn(ox, oy);
};
const heartPath = (
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number
) => {
  g.moveTo(cx, cy + s * 0.9);
  g.bezierCurveTo(
    cx - s * 1.5,
    cy - s * 0.1,
    cx - s * 0.6,
    cy - s * 1.1,
    cx,
    cy - s * 0.35
  );
  g.bezierCurveTo(
    cx + s * 0.6,
    cy - s * 1.1,
    cx + s * 1.5,
    cy - s * 0.1,
    cx,
    cy + s * 0.9
  );
};
const starPath = (
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  n: number
) => {
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
};

const patternCache = new Map<string, THREE.Texture>();
const patternTexture = (
  p: Pattern,
  bg: string,
  fg: string,
  extra: string
): THREE.Texture | null => {
  if (p === 'solid' && !extra) return null;
  const key = `${p}|${bg}|${fg}|${extra}`;
  const hit = patternCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = bg;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = fg;
  g.strokeStyle = fg;
  switch (p) {
    case 'stripes':
      for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 14);
      break;
    case 'dots':
      for (let y = 0; y < 128; y += 32)
        for (let x = 0; x < 128; x += 32) {
          g.beginPath();
          g.arc(x + 16 + ((y / 32) % 2) * 16 - 8, y + 16, 6, 0, Math.PI * 2);
          g.fill();
        }
      break;
    case 'check':
      g.globalAlpha = 0.5;
      for (let i = 0; i < 128; i += 32) {
        g.fillRect(i, 0, 16, 128);
        g.fillRect(0, i, 128, 16);
      }
      g.globalAlpha = 1;
      break;
    case 'flowers':
      for (const [x, y] of [
        [32, 32],
        [96, 96],
        [96, 32],
        [32, 96],
      ] as const) {
        for (let a = 0; a < 5; a++) {
          g.beginPath();
          g.ellipse(
            x + Math.cos((a * 2 * Math.PI) / 5) * 8,
            y + Math.sin((a * 2 * Math.PI) / 5) * 8,
            6,
            4,
            (a * 2 * Math.PI) / 5,
            0,
            Math.PI * 2
          );
          g.fill();
        }
        g.fillStyle = bg;
        g.beginPath();
        g.arc(x, y, 3.5, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = fg;
      }
      break;
    case 'zigzag':
      g.lineWidth = 7;
      for (let y = 16; y < 128; y += 32) {
        g.beginPath();
        for (let x = 0; x <= 128; x += 16)
          g.lineTo(x, y + (x % 32 === 0 ? -8 : 8));
        g.stroke();
      }
      break;
    case 'hearts':
    case 'stars': {
      // staggered motifs; each is drawn 9 times so it wraps across the tile edges
      const spots: [number, number][] = [
        [32, 30],
        [96, 94],
      ];
      for (const [cx, cy] of spots)
        wrapDraw((ox, oy) => {
          g.beginPath();
          if (p === 'hearts') heartPath(g, cx + ox, cy + oy, 22);
          else starPath(g, cx + ox, cy + oy, 24, 5);
          g.fill();
        });
      break;
    }
    case 'leopard': {
      const rnd = seeded(11);
      for (let i = 0; i < 9; i++) {
        const cx = (i % 3) * 43 + 12 + rnd() * 16;
        const cy = Math.floor(i / 3) * 43 + 12 + rnd() * 16;
        const r = 9 + rnd() * 5;
        const rot = rnd() * 6.28;
        wrapDraw((ox, oy) => {
          // dark broken ring around a warmer centre
          g.fillStyle = fg;
          g.globalAlpha = 0.45;
          g.beginPath();
          g.ellipse(cx + ox, cy + oy, r * 0.62, r * 0.5, rot, 0, 6.3);
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = '#2b211c';
          g.lineWidth = 5;
          g.lineCap = 'round';
          for (let k = 0; k < 3; k++) {
            g.beginPath();
            g.ellipse(
              cx + ox,
              cy + oy,
              r,
              r * 0.82,
              rot,
              k * 2.1,
              k * 2.1 + 1.45
            );
            g.stroke();
          }
        });
      }
      g.strokeStyle = fg;
      break;
    }
    case 'cow':
    case 'camo': {
      const rnd = seeded(p === 'cow' ? 5 : 23);
      const tones = p === 'cow' ? [fg] : [fg, '#2b211c', fg];
      const n = p === 'cow' ? 5 : 9;
      for (let i = 0; i < n; i++) {
        const cx = rnd() * 128;
        const cy = rnd() * 128;
        const r = (p === 'cow' ? 20 : 15) + rnd() * 12;
        const lobes = Array.from({ length: 7 }, () => 0.65 + rnd() * 0.55);
        g.fillStyle = tones[i % tones.length]!;
        g.globalAlpha =
          p === 'camo' && i % 3 === 1 ? 0.55 : p === 'camo' ? 0.8 : 1;
        wrapDraw((ox, oy) => {
          g.beginPath();
          for (let k = 0; k <= 28; k++) {
            const a = (k / 28) * Math.PI * 2;
            const f = (a / (Math.PI * 2)) * 7;
            const l0 = lobes[Math.floor(f) % 7]!;
            const l1 = lobes[(Math.floor(f) + 1) % 7]!;
            const u = f - Math.floor(f);
            const rr = r * (l0 + (l1 - l0) * (u * u * (3 - 2 * u)));
            g.lineTo(
              cx + ox + Math.cos(a) * rr,
              cy + oy + Math.sin(a) * rr * 0.8
            );
          }
          g.fill();
        });
      }
      g.globalAlpha = 1;
      g.fillStyle = fg;
      break;
    }
    case 'tiedye': {
      // concentric rings bleeding from a centre; wraps because the rings repeat every 128 px
      const img = g.getImageData(0, 0, 128, 128);
      const A = new THREE.Color(bg),
        B = new THREE.Color(fg),
        W = new THREE.Color('#fff8ee');
      const tmp = new THREE.Color();
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 128; x++) {
          // one bullseye per tile; past the tile's inscribed circle the dye settles to a flat
          // colour, so neighbouring tiles join without a seam
          const dx = x - 64,
            dy = y - 64;
          const r0 = Math.sqrt(dx * dx + dy * dy);
          const fade = Math.max(0, 1 - r0 / 64);
          const d = Math.min(
            64,
            r0 + 7 * fade * Math.sin(Math.atan2(dy, dx) * 7 + r0 * 0.1)
          );
          const t = (Math.sin(d * 0.2) + 1) / 2;
          const w = Math.max(0, Math.sin(d * 0.2 + 2.2)) ** 3;
          tmp
            .copy(A)
            .lerp(B, t * t * (3 - 2 * t))
            .lerp(W, w * 0.6);
          const i = (y * 128 + x) * 4;
          img.data[i] = tmp.r * 255;
          img.data[i + 1] = tmp.g * 255;
          img.data[i + 2] = tmp.b * 255;
        }
      g.putImageData(img, 0, 0);
      break;
    }
    case 'argyle': {
      for (const [cx, cy] of [
        [32, 32],
        [96, 96],
      ] as const)
        wrapDraw((ox, oy) => {
          g.beginPath();
          g.moveTo(cx + ox, cy + oy - 32);
          g.lineTo(cx + ox + 32, cy + oy);
          g.lineTo(cx + ox, cy + oy + 32);
          g.lineTo(cx + ox - 32, cy + oy);
          g.closePath();
          g.fill();
        });
      g.strokeStyle = '#2b211c';
      g.globalAlpha = 0.55;
      g.lineWidth = 2;
      for (const d of [0, 64]) {
        g.beginPath();
        g.moveTo(d - 64, 0);
        g.lineTo(d + 64, 128);
        g.moveTo(d + 64, 0);
        g.lineTo(d - 64, 128);
        g.moveTo(d, 0);
        g.lineTo(d + 128, 128);
        g.moveTo(d + 128, 0);
        g.lineTo(d, 128);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.strokeStyle = fg;
      break;
    }
    case 'solid':
      break;
  }
  // texture overlays from catalog params
  if (extra.includes('knit')) {
    g.globalAlpha = 0.18;
    g.fillStyle = '#000';
    for (let x = 0; x < 128; x += 8) g.fillRect(x, 0, 2, 128);
    g.globalAlpha = 1;
  }
  if (extra.includes('denim')) {
    g.globalAlpha = 0.12;
    g.strokeStyle = '#fff';
    g.lineWidth = 1;
    for (let i = -128; i < 128; i += 6) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 128, 128);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  if (extra.includes('quilt')) {
    g.globalAlpha = 0.3;
    g.strokeStyle = '#000';
    g.lineWidth = 2;
    for (let y = 0; y < 128; y += 32) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(128, y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  if (extra.includes('cord')) {
    g.globalAlpha = 0.2;
    g.fillStyle = '#000';
    for (let x = 0; x < 128; x += 6) g.fillRect(x, 0, 2, 128);
    g.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  patternCache.set(key, t);
  return t;
};

// Community print: the 12x12 pixel tile over the garment color, crisp (nearest) pixels.
// Cached by print id + garment color, so toon()'s repeatCache keeps reusing the same copy.
const artTexture = (artId: string, bg: string): THREE.Texture | null => {
  const art = ARTS.get(artId);
  if (!art) return null;
  const key = `art|${artId}|${bg}`;
  const hit = patternCache.get(key);
  if (hit) return hit;
  const N = PRINT_SIZE;
  const cell = 8;
  const c = document.createElement('canvas');
  c.width = c.height = N * cell;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < N * N; i++) {
    const k = PRINT_CHARS.indexOf(art.px[i] ?? '.');
    if (k < 0) continue;
    g.fillStyle = col(k);
    g.fillRect((i % N) * cell, Math.floor(i / N) * cell, cell, cell);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  patternCache.set(key, t);
  return t;
};

const repeatCache = new Map<string, THREE.Texture>();
const toon = (
  color: string | number,
  map: THREE.Texture | null = null,
  repeat: [number, number] = [6, 6],
  shiny = false,
  folds = false
) => {
  let m: THREE.MeshToonMaterial | THREE.MeshPhongMaterial;
  if (map) {
    // one repeated copy per pattern + repeat, reused across outfit changes: a fresh clone each
    // time meant a new GPU upload (and mipmaps) on every tap, and the copies were never freed
    const key = `${map.uuid}|${repeat[0]}|${repeat[1]}|${maxAniso}`;
    let t = repeatCache.get(key);
    if (!t) {
      t = map.clone();
      t.repeat.set(repeat[0], repeat[1]);
      // anisotropic + mipmapped sampling keeps stripes/checks from turning into moire at grazing angles
      t.anisotropy = maxAniso;
      t.needsUpdate = true;
      repeatCache.set(key, t);
    }
    m = new THREE.MeshToonMaterial({ map: t, gradientMap: gradient });
  } else {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradient });
    if (shiny) m.emissive = new THREE.Color(color).multiplyScalar(0.12);
  }
  return addRim(m, folds);
};

const outlineMat = new THREE.MeshBasicMaterial({
  color: INK,
  side: THREE.BackSide,
});
const syncOutline = () => outlineMat.color.set(STYLE.outlineColor);

// Mesh with an inverted-hull ink outline.
const inked = (geo: THREE.BufferGeometry, mat: THREE.Material, w = 0.012) => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat);
  m.userData['ink'] = w;
  g.add(m);
  return g;
};

// Average normals of vertices that share a position (lathe seams, sphere poles), so
// shading and outlines don't crack along seams.
const smoothSeams = (geo: THREE.BufferGeometry) => {
  geo.computeVertexNormals();
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const nor = geo.attributes['normal'] as THREE.BufferAttribute;
  const key = (i: number) =>
    `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  const acc = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const v = acc.get(k) ?? new THREE.Vector3();
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
    acc.set(k, v);
  }
  for (let i = 0; i < pos.count; i++) {
    const v = acc.get(key(i))!.clone().normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  nor.needsUpdate = true;
};

// Inverted-hull outlines: a copy of each inked mesh pushed out along its normals.
const addOutlines = (root: THREE.Object3D) => {
  const todo: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && typeof o.userData['ink'] === 'number')
      todo.push(o);
  });
  for (const m of todo) {
    const parentScale = new THREE.Vector3();
    m.getWorldScale(parentScale);
    const w =
      ((m.userData['ink'] as number) * STYLE.outline) /
      Math.max(0.001, parentScale.x);
    const geo = m.geometry.clone();
    smoothSeams(geo);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const nor = geo.attributes['normal'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(
        i,
        pos.getX(i) + nor.getX(i) * w,
        pos.getY(i) + nor.getY(i) * w,
        pos.getZ(i) + nor.getZ(i) * w
      );
    }
    const hull = new THREE.Mesh(geo, outlineMat);
    hull.position.copy(m.position);
    hull.quaternion.copy(m.quaternion);
    hull.scale.copy(m.scale);
    m.parent?.add(hull);
  }
};

// Chibi proportions: garments are built at adult scale, then every body vertex is
// squashed through this height map and widened, and the head is scaled up.
const ADULT_Y = [0, 0.12, 0.85, 1.52, 1.68, 1.95, 2.36, 2.58, 2.7, 2.9, 3.05];
const CHIBI_Y = [0, 0.08, 0.4, 0.72, 0.82, 0.98, 1.22, 1.34, 1.42, 1.55, 1.62];
const remapY = (y: number) => {
  if (y <= 0) return y * 0.6;
  for (let i = 1; i < ADULT_Y.length; i++) {
    const a1 = ADULT_Y[i]!,
      a0 = ADULT_Y[i - 1]!;
    if (y <= a1) {
      const c0 = CHIBI_Y[i - 1]!,
        c1 = CHIBI_Y[i]!;
      return c0 + ((y - a0) / (a1 - a0)) * (c1 - c0);
    }
  }
  return (
    CHIBI_Y[CHIBI_Y.length - 1]! + (y - ADULT_Y[ADULT_Y.length - 1]!) * 0.5
  );
};
const widen = (y: number) => {
  const w = STYLE.bodyWiden;
  return y < 1.4 ? w : y > 1.6 ? w - 0.1 : w - ((y - 1.4) / 0.2) * 0.1;
};
const chibify = (root: THREE.Object3D) => {
  const done = new Set<THREE.BufferGeometry>();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || done.has(o.geometry)) return;
    o.updateMatrix();
    o.geometry.applyMatrix4(o.matrix);
    o.position.set(0, 0, 0);
    o.quaternion.identity();
    o.scale.set(1, 1, 1);
    const pos = o.geometry.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = widen(y);
      pos.setXYZ(
        i,
        pos.getX(i) * k,
        remapY(y) * (y < 1.52 ? STYLE.legLength : 1) +
          (y < 1.52 ? 0 : remapY(1.52) * (STYLE.legLength - 1)),
        pos.getZ(i) * k
      );
    }
    smoothSeams(o.geometry);
    o.geometry.computeBoundingSphere();
    done.add(o.geometry);
  });
};

// Lathe with optional radial modulation (pleats) and an elliptical cross-section.
const lathe = (
  pts: THREE.Vector2[],
  opts: { depth?: number; gap?: number; pleats?: number; segs?: number } = {}
) => {
  const gap = opts.gap ?? 0;
  const geo = new THREE.LatheGeometry(
    pts,
    opts.segs ?? 48,
    gap / 2,
    Math.PI * 2 - gap
  );
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  const depth = opts.depth ?? 0.72;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let z = pos.getZ(i);
    if (opts.pleats) {
      const a = Math.atan2(x, z);
      const f = 1 + 0.035 * Math.sin(a * opts.pleats);
      x *= f;
      z *= f;
    }
    pos.setXYZ(i, x, pos.getY(i), z * depth);
  }
  geo.computeVertexNormals();
  return geo;
};

// Tube along a segment from a to b with radius ra..rb (for limbs, sleeves, pant legs).
const limb = (
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
  profile?: (t: number) => number
) => {
  const len = a.distanceTo(b);
  const pts: THREE.Vector2[] = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = profile ? profile(t) : ra + (rb - ra) * t;
    pts.push(V(Math.max(0.001, r), len * (1 - t)));
  }
  pts.unshift(V(0.001, len));
  pts.push(V(0.001, 0));
  pts.reverse(); // lathe wants y increasing for outward normals
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  const dir = new THREE.Vector3().subVectors(a, b).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir
  );
  geo.applyQuaternion(q);
  geo.translate(b.x, b.y, b.z);
  return geo;
};

// ---------------- body measurements ----------------
const Y = {
  floor: 0,
  ankle: 0.12,
  knee: 0.85,
  crotch: 1.52,
  hip: 1.68,
  waist: 1.95,
  bust: 2.36,
  shoulder: 2.58,
  neck: 2.7,
  chin: 2.82,
  head: 3.12,
};
const TORSO_F: [number, number][] = [
  [1.48, 0.3],
  [1.6, 0.335],
  [1.72, 0.33],
  [1.95, 0.245],
  [2.18, 0.275],
  [2.36, 0.3],
  [2.52, 0.305],
  [2.6, 0.24],
  [2.66, 0.12],
  [2.7, 0.085],
];
// boxier: no waist pinch, no hip flare, broader chest and shoulders
const TORSO_M: [number, number][] = [
  [1.48, 0.29],
  [1.6, 0.305],
  [1.72, 0.3],
  [1.95, 0.285],
  [2.18, 0.305],
  [2.36, 0.33],
  [2.52, 0.335],
  [2.6, 0.26],
  [2.66, 0.13],
  [2.7, 0.09],
];
let TORSO = TORSO_F;
let MALE = false;
const setBody = (b: 'f' | 'm' | undefined) => {
  MALE = b === 'm';
  TORSO = MALE ? TORSO_M : TORSO_F;
};
const torsoR = (y: number) => {
  if (y <= TORSO[0]![0]) return TORSO[0]![1];
  for (let i = 1; i < TORSO.length; i++) {
    const [y1, r1] = TORSO[i]!;
    const [y0, r0] = TORSO[i - 1]!;
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return TORSO[TORSO.length - 1]![1];
};
// The two bodies stand differently. Guy: feet planted wide, arms hanging a little out from the
// body. Girl: feet close together, hands tucked behind her back (in front when they hold a
// bag or a prop), head tipped (see HEAD_TILT) and a side-to-side sway when idle. Every limb, sleeve, trouser leg, shoe and
// bracelet is built from these four points, so clothes follow the pose.
const SHOULDER = (s: 1 | -1) =>
  new THREE.Vector3((MALE ? 0.385 : 0.36) * s, 2.52, 0);
// the girl only tucks her hands behind her back when they are empty (no bag or held prop)
let HANDS_BACK = false;
const WRIST = (s: 1 | -1) =>
  MALE
    ? new THREE.Vector3(0.6 * s, 1.6, 0.0)
    : HANDS_BACK
      ? new THREE.Vector3(0.43 * s, 1.64, -0.13)
      : new THREE.Vector3(0.5 * s, 1.6, 0.04);
const HIP = (s: 1 | -1) =>
  new THREE.Vector3((MALE ? 0.15 : 0.155) * s, Y.crotch + 0.05, 0);
const ANKLE = (s: 1 | -1) =>
  new THREE.Vector3((MALE ? 0.205 : 0.108) * s, Y.ankle, MALE ? 0 : 0.015);
/** head tilt (radians) per body; the girl tips her head toward her right shoulder */
const HEAD_TILT = () => (MALE ? 0 : 0.13);
let IDLE_SWAY = 0;
const lerp3 = (a: THREE.Vector3, b: THREE.Vector3, t: number) =>
  a.clone().lerp(b, t);

const LEN: Record<string, number> = {
  bust: 2.22,
  crop: 2.05,
  waist: 1.9,
  hip: 1.62,
  thigh: 1.3,
  micro: 1.42,
  mini: 1.32,
  knee: 0.86,
  midi: 0.55,
  calf: 0.5,
  maxi: 0.16,
  floor: 0.03,
  ankle: 0.22,
  full: 0.17,
};
const FIT: Record<string, number> = {
  slim: 0.018,
  regular: 0.035,
  relaxed: 0.055,
  oversized: 0.085,
};

// ---------------- builders ----------------
type Ctx = {
  root: THREE.Group;
  mat: (g: Garment, rep?: [number, number], extra?: string) => THREE.Material;
};

const addBody = (g: THREE.Group, skin: string, limbs?: string) => {
  const m = toon(skin);
  // pandas get dark arms and legs; everyone else is one color
  const lm = limbs ? toon(limbs) : m;
  const pts = TORSO.map(([y, r]) => V(r, y));
  pts.unshift(V(0.001, 1.46));
  g.add(inked(lathe(pts), m));
  for (const s of [1, -1] as const) {
    g.add(inked(limb(SHOULDER(s), WRIST(s), 0.075, 0.048), lm));
    const hand = new THREE.SphereGeometry(0.065, 16, 12);
    hand.scale(0.8, 1.2, 0.6);
    hand.translate(WRIST(s).x + 0.01 * s, WRIST(s).y - 0.07, WRIST(s).z);
    g.add(inked(hand, lm));
    g.add(
      inked(
        limb(
          HIP(s),
          ANKLE(s),
          0.13,
          0.058,
          (t) => 0.135 - 0.06 * t + 0.012 * Math.sin(t * Math.PI)
        ),
        lm
      )
    );
    const foot = new THREE.SphereGeometry(0.09, 16, 12);
    foot.scale(0.75, 0.45, 1.6);
    foot.translate(ANKLE(s).x, 0.05, 0.07);
    g.add(inked(foot, lm));
  }
  // neck
  g.add(
    inked(
      limb(
        new THREE.Vector3(0, 2.84, -0.01),
        new THREE.Vector3(0, 2.62, 0),
        0.075,
        0.085
      ),
      m
    )
  );
};

// ---- animals (bought with coins): ears on the head, a tail on the body ----
const PANDA_DARK = '#2a2626';
const addAnimalEars = (g: THREE.Group, l: Look) => {
  const sp = speciesOf(l);
  const fur = skinOf(l);
  const m = toon(fur);
  const inner = toon(
    sp.id === 'panda'
      ? PANDA_DARK
      : sp.id === 'bunny' || sp.id === 'cat'
        ? '#f3b6c2'
        : sp.muzzle
  );
  const H = Y.head;
  for (const s of [1, -1] as const) {
    switch (sp.id) {
      case 'cat':
      case 'fox': {
        const h = sp.id === 'fox' ? 0.24 : 0.18;
        const e = new THREE.ConeGeometry(0.1, h, 4, 1);
        e.scale(1, 1, 0.45);
        e.rotateZ(-0.38 * s);
        e.translate(0.2 * s, H + 0.27 + h * 0.3, -0.02);
        g.add(inked(e, m, 0.006));
        const i = new THREE.ConeGeometry(0.055, h * 0.62, 4, 1);
        i.scale(1, 1, 0.3);
        i.rotateZ(-0.38 * s);
        i.translate(0.195 * s, H + 0.26 + h * 0.28, 0.025);
        g.add(new THREE.Mesh(i, inner));
        break;
      }
      case 'dog': {
        const e = new THREE.SphereGeometry(0.1, 16, 12);
        e.scale(0.62, 1.5, 0.45);
        e.rotateZ(0.32 * s);
        e.translate(0.33 * s, H + 0.02, -0.01);
        g.add(
          inked(
            e,
            toon(new THREE.Color(fur).multiplyScalar(0.72).getStyle()),
            0.006
          )
        );
        break;
      }
      case 'bunny': {
        const e = new THREE.SphereGeometry(0.075, 16, 12);
        e.scale(0.85, 3.1, 0.5);
        e.rotateZ(-0.12 * s);
        e.translate(0.12 * s, H + 0.52, -0.03);
        g.add(inked(e, m, 0.006));
        const i = new THREE.SphereGeometry(0.04, 12, 10);
        i.scale(0.8, 3.6, 0.3);
        i.rotateZ(-0.12 * s);
        i.translate(0.115 * s, H + 0.5, 0.005);
        g.add(new THREE.Mesh(i, inner));
        break;
      }
      case 'bear':
      case 'panda': {
        const e = new THREE.SphereGeometry(0.095, 16, 12);
        e.scale(1, 1, 0.6);
        e.translate(0.24 * s, H + 0.25, -0.02);
        g.add(inked(e, sp.id === 'panda' ? toon(PANDA_DARK) : m, 0.006));
        if (sp.id === 'bear') {
          const i = new THREE.CircleGeometry(0.05, 16);
          i.translate(0.24 * s, H + 0.25, 0.04);
          g.add(new THREE.Mesh(i, inner));
        }
        break;
      }
      case 'frog': {
        const e = new THREE.SphereGeometry(0.1, 18, 14);
        e.translate(0.16 * s, H + 0.26, 0.13);
        g.add(inked(e, m, 0.006));
        break;
      }
      case 'gorilla': {
        // heavy brow ridge instead of ears
        if (s === 1) {
          const b = new THREE.SphereGeometry(
            0.2,
            20,
            10,
            0,
            Math.PI * 2,
            0,
            Math.PI / 2
          );
          b.scale(1.35, 0.32, 0.7);
          b.translate(0, H + 0.075, 0.12);
          g.add(
            inked(
              b,
              toon(new THREE.Color(fur).multiplyScalar(0.8).getStyle()),
              0.006
            )
          );
        }
        break;
      }
      default:
        break;
    }
  }
};

const addAnimalTail = (g: THREE.Group, l: Look) => {
  const sp = speciesOf(l);
  const fur = skinOf(l);
  const base = new THREE.Vector3(0, Y.hip - 0.1, -0.24);
  switch (sp.id) {
    case 'cat':
      g.add(
        inked(
          limb(base, new THREE.Vector3(0.18, Y.hip + 0.32, -0.46), 0.05, 0.04),
          toon(fur)
        )
      );
      break;
    case 'dog':
      g.add(
        inked(
          limb(base, new THREE.Vector3(0.06, Y.hip + 0.22, -0.4), 0.05, 0.03),
          toon(fur)
        )
      );
      break;
    case 'fox': {
      const t = new THREE.SphereGeometry(0.15, 18, 14);
      t.scale(0.75, 1.7, 0.75);
      t.rotateX(0.75);
      t.translate(0.05, Y.hip + 0.08, -0.42);
      g.add(inked(t, toon(fur)));
      const tip = new THREE.SphereGeometry(0.08, 14, 10);
      tip.translate(0.05, Y.hip + 0.3, -0.6);
      g.add(inked(tip, toon('#fbf5ec')));
      break;
    }
    case 'bunny':
    case 'bear':
    case 'panda': {
      const r = sp.id === 'bunny' ? 0.1 : 0.075;
      const t = new THREE.SphereGeometry(r, 14, 10);
      t.translate(0, Y.hip - 0.08, -0.27);
      g.add(
        inked(
          t,
          toon(
            sp.id === 'bunny' ? '#ffffff' : sp.id === 'panda' ? PANDA_DARK : fur
          )
        )
      );
      break;
    }
    default:
      break;
  }
};

const addHead = (g: THREE.Group, l: Look) => {
  const skin = skinOf(l);
  const animal = isAnimal(l);
  const sp = speciesOf(l);
  const head = new THREE.SphereGeometry(0.33, 40, 30);
  head.scale(1.04, 1.0, 0.95);
  head.translate(0, Y.head, 0.02);
  // faces stay evenly lit: a terminator line across the cheeks reads as a render artefact
  const headMat = toon(skin) as THREE.MeshToonMaterial;
  headMat.gradientMap = faceGradient();
  headMat.userData['noHatch'] = true;
  g.add(inked(head, headMat, 0.008));
  if (animal) addAnimalEars(g, l);
  for (const s of animal && sp.id !== 'gorilla' ? [] : [1, -1]) {
    const ear = new THREE.SphereGeometry(0.05, 12, 10);
    ear.scale(0.5, 0.9, 0.8);
    ear.translate(0.34 * s, Y.head - 0.03, 0);
    g.add(inked(ear, toon(skin), 0.005));
  }
  // polygonOffset keeps every drawn feature in front of the skin even where a triangle sags a hair below it
  const basic = (color: THREE.ColorRepresentation, opacity = 1) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });
  const faceZ = (x: number, y: number) => {
    const nx = x / 0.343,
      ny = (y - Y.head) / 0.33;
    return (
      0.02 + 0.3135 * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) + 0.003
    );
  };
  // Face features are flat 2D shapes draped onto the head: every vertex is projected onto the
  // skin, so layers (iris over sclera over shadow) never tilt into each other or into the head.
  // (They used to be flat planes aimed roughly outward, which cut eyes and lashes in half.)
  const onFace = (
    geoIn: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    rot = 0,
    lift = 0
  ) => {
    let geo = geoIn;
    if (
      geoIn instanceof THREE.PlaneGeometry &&
      geoIn.parameters.widthSegments === 1
    ) {
      // a one-quad plane would be a straight chord through the curved face
      geo = new THREE.PlaneGeometry(
        geoIn.parameters.width,
        geoIn.parameters.height,
        10,
        3
      );
      geoIn.dispose();
    }
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const c = Math.cos(rot),
      sn = Math.sin(rot);
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i),
        dy = pos.getY(i);
      const vx = x + dx * c - dy * sn;
      const vy = y + dx * sn + dy * c;
      pos.setXYZ(i, vx, vy, faceZ(vx, vy) + lift);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    g.add(mesh);
    return mesh;
  };
  // four-point sparkle
  const starGeo = (r: number) => {
    const sh = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rr = i % 2 ? r * 0.32 : r;
      if (i === 0) sh.moveTo(Math.sin(a) * rr, Math.cos(a) * rr);
      else sh.lineTo(Math.sin(a) * rr, Math.cos(a) * rr);
    }
    return new THREE.ShapeGeometry(sh);
  };
  const ink = basic(INK);
  const white = basic(0xffffff);
  const hair = HAIR_COLORS[l.hairColor] ?? HAIR_COLORS[0]!;
  // animal face markings go down first so eyes, nose and mouth draw on top of them
  // (a disc with radial rings: a plain fan circle this wide sags under the curved skin)
  if (animal) {
    const disc = (r: number) => new THREE.RingGeometry(0.0001, r, 36, 8);
    if (sp.id === 'panda')
      for (const s of [1, -1])
        onFace(
          disc(0.13).scale(0.95, 1.2, 1),
          basic(PANDA_DARK),
          0.13 * s,
          Y.head - 0.02,
          -0.45 * s
        );
    if (sp.id === 'gorilla')
      onFace(
        disc(0.2).scale(1.25, 1.05, 1),
        basic(sp.muzzle),
        0,
        Y.head - 0.04
      );
    if (sp.id !== 'frog' && sp.id !== 'gorilla')
      onFace(
        disc(0.12).scale(1.3, 0.85, 1),
        basic(sp.muzzle),
        0,
        Y.head - 0.12,
        0,
        0.0004
      );
  }
  const face = l.face ?? 'neutral';
  const ey = Y.head - 0.01;
  for (const s of [1, -1] as const) {
    const ex = 0.125 * s;
    if (l.shadow !== null)
      onFace(
        new THREE.CircleGeometry(0.085, 24).scale(1, 0.55, 1),
        basic(SHADOW_COLORS[l.shadow]!, 0.75),
        ex,
        ey + 0.06
      );
    if (l.blush !== null && face !== 'dead')
      onFace(
        new THREE.CircleGeometry(0.055, 20).scale(1.4, 0.75, 1),
        basic(BLUSH_COLORS[l.blush]!, 0.6 * STYLE.blushStrength),
        0.2 * s,
        Y.head - 0.1
      );
    // eyes by expression (big chibi eyes)
    const big = (r: number) =>
      new THREE.CircleGeometry(r * STYLE.eyeSize, 28).scale(0.82, 1.12, 1);
    // layered anime-style eye: dark sclera rim, coloured iris with a lighter lower half,
    // pupil, two highlights and a heavy upper lash line.
    const richEye = (r0In: number) => {
      const r0 = MALE ? r0In * 0.88 : r0In;
      const r = r0 * STYLE.eyeSize;
      const iris = new THREE.Color(STYLE.eyeColor);
      onFace(big(r0 * 1.06), ink, ex, ey);
      onFace(big(r0 * 0.86), basic(iris), ex, ey - r * 0.04, 0, 0.001);
      onFace(
        new THREE.CircleGeometry(r * 0.62, 24, Math.PI, Math.PI).scale(
          0.82,
          0.9,
          1
        ),
        basic(iris.clone().lerp(new THREE.Color('#ffffff'), 0.35)),
        ex,
        ey - r * 0.12,
        0,
        0.0015
      );
      onFace(big(r0 * 0.42), ink, ex, ey - r * 0.02, 0, 0.002);
      onFace(
        new THREE.CircleGeometry(r * 0.24, 14),
        white,
        ex + r * 0.28 * s,
        ey + r * 0.38,
        0,
        0.003
      );
      onFace(
        new THREE.CircleGeometry(r * 0.13, 10),
        white,
        ex - r * 0.3 * s,
        ey - r * 0.42,
        0,
        0.003
      );
      if (STYLE.lashes && !MALE) {
        onFace(
          new THREE.RingGeometry(
            r * 0.98,
            r * 1.24,
            28,
            1,
            Math.PI * 0.08,
            Math.PI * 0.84
          ).scale(0.86, 1.12, 1),
          ink,
          ex,
          ey,
          0,
          0.0025
        );
        onFace(
          new THREE.PlaneGeometry(r * 0.5, r * 0.14),
          ink,
          ex + r * 0.92 * s,
          ey + r * 0.72,
          0.55 * s,
          0.0025
        );
      }
    };
    switch (face) {
      case 'dead':
        onFace(new THREE.PlaneGeometry(0.1, 0.016), ink, ex, ey);
        break;
      case 'smug': {
        // half-lidded: only the lower half of the eye is drawn, under a heavy straight lid line
        const r = 0.062 * STYLE.eyeSize;
        onFace(
          new THREE.CircleGeometry(r, 28, Math.PI, Math.PI).scale(0.9, 1.0, 1),
          ink,
          ex,
          ey + 0.012,
          0.12 * -s
        );
        onFace(
          new THREE.CircleGeometry(0.015, 12),
          white,
          ex + 0.02,
          ey - 0.012,
          0,
          0.001
        );
        onFace(
          new THREE.PlaneGeometry(r * 2.15, 0.016),
          ink,
          ex,
          ey + 0.012,
          0.12 * -s,
          0.0015
        );
        break;
      }
      case 'panic':
        onFace(big(0.068), white, ex, ey);
        onFace(
          new THREE.RingGeometry(
            0.066 * STYLE.eyeSize,
            0.078 * STYLE.eyeSize,
            28
          ).scale(0.82, 1.12, 1),
          ink,
          ex,
          ey,
          0,
          0.001
        );
        onFace(new THREE.CircleGeometry(0.016, 12), ink, ex, ey, 0, 0.002);
        break;
      case 'cry':
        onFace(
          new THREE.RingGeometry(0.045, 0.06, 20, 1, 0, Math.PI),
          ink,
          ex,
          ey - 0.02
        );
        onFace(
          new THREE.PlaneGeometry(0.035, 0.2),
          basic('#7fc4f0', 0.85),
          ex,
          ey - 0.12,
          0,
          0.001
        );
        break;
      case 'derp': {
        const r = s === 1 ? 0.075 : 0.04;
        onFace(big(r), white, ex, ey);
        onFace(
          new THREE.RingGeometry(
            (r - 0.004) * STYLE.eyeSize,
            (r + 0.01) * STYLE.eyeSize,
            28
          ).scale(0.82, 1.12, 1),
          ink,
          ex,
          ey,
          0,
          0.001
        );
        onFace(
          new THREE.CircleGeometry(r * 0.35, 12),
          ink,
          ex + (s === 1 ? 0.03 : -0.01),
          ey + (s === 1 ? -0.02 : 0.01),
          0,
          0.002
        );
        break;
      }
      case 'sparkle': {
        richEye(0.072);
        onFace(starGeo(0.026), white, ex - 0.012 * s, ey + 0.005, 0, 0.004);
        onFace(
          starGeo(0.04),
          basic('#f4c542'),
          ex + 0.105 * s,
          ey + 0.105,
          0,
          0.001
        );
        break;
      }
      case 'wink':
        if (s === -1)
          onFace(
            new THREE.RingGeometry(0.045, 0.06, 20, 1, 0, Math.PI),
            ink,
            ex,
            ey - 0.02
          );
        else richEye(0.064);
        break;
      default:
        richEye(0.064);
    }
    if (l.liner && face !== 'dead' && face !== 'cry')
      onFace(
        new THREE.PlaneGeometry(0.06, 0.016),
        ink,
        ex + 0.07 * s,
        ey + 0.045,
        0.6 * s,
        0.002
      );
    // brows
    const bw =
      l.brows === 'b_bold' ? 0.032 : l.brows === 'b_thin' ? 0.01 : 0.02;
    let tilt =
      l.brows === 'b_arch' ? 0.25 : l.brows === 'b_worried' ? -0.35 : 0.1;
    if (face === 'panic' || face === 'cry') tilt = -0.4;
    if (face === 'smug') tilt = s === 1 ? 0.35 : -0.05;
    onFace(
      new THREE.PlaneGeometry(0.11, bw),
      basic(new THREE.Color(hair).multiplyScalar(0.75)),
      ex,
      ey + 0.13 + (face === 'panic' ? 0.03 : 0),
      tilt * s,
      0.002
    );
    if (l.freckles)
      for (const [dx, dy] of [
        [0.17, -0.07],
        [0.2, -0.09],
        [0.23, -0.065],
        [0.185, -0.11],
      ] as const)
        onFace(
          new THREE.CircleGeometry(0.008, 8),
          basic(new THREE.Color(skin).multiplyScalar(0.62)),
          dx * s,
          Y.head + dy,
          0,
          0.001
        );
  }
  if (face === 'panic') {
    const drop = new THREE.SphereGeometry(0.04, 12, 10);
    drop.scale(0.7, 1.2, 0.5);
    drop.translate(0.3, Y.head + 0.16, 0.2);
    g.add(new THREE.Mesh(drop, toon('#8fd0f5')));
  }
  // drawn details: blush hatching and a tiny nose
  if (l.blush !== null && face !== 'dead') {
    const hatch = basic(
      new THREE.Color(BLUSH_COLORS[l.blush]!).multiplyScalar(0.62),
      Math.min(1, 0.85 * STYLE.blushStrength + 0.2)
    );
    for (const s of [1, -1])
      for (let i = 0; i < 3; i++)
        onFace(
          new THREE.PlaneGeometry(0.008, 0.042),
          hatch,
          0.2 * s + (i - 1) * 0.026,
          Y.head - 0.1,
          -0.45,
          0.0012
        );
  }
  if (!animal)
    onFace(
      new THREE.CircleGeometry(0.011, 10).scale(1.3, 0.8, 1),
      basic(new THREE.Color(skin).multiplyScalar(0.72)),
      0,
      Y.head - 0.085,
      0,
      0.0008
    );
  else if (sp.id === 'frog') {
    for (const s of [1, -1])
      onFace(
        new THREE.CircleGeometry(0.009, 8),
        ink,
        0.03 * s,
        Y.head - 0.08,
        0,
        0.0008
      );
  } else {
    // animal nose: a soft upside-down triangle, plus whiskers on cats and foxes
    const nose = new THREE.Shape();
    nose.moveTo(-0.034, 0.012);
    nose.quadraticCurveTo(0, 0.024, 0.034, 0.012);
    nose.quadraticCurveTo(0.012, -0.022, 0, -0.026);
    nose.quadraticCurveTo(-0.012, -0.022, -0.034, 0.012);
    onFace(
      new THREE.ShapeGeometry(nose, 6),
      basic(sp.id === 'bunny' ? '#e98aa0' : '#2a2222'),
      0,
      Y.head - 0.075,
      0,
      0.0012
    );
    if (sp.id === 'cat' || sp.id === 'fox')
      for (const s of [1, -1])
        for (const k of [-1, 1])
          onFace(
            new THREE.PlaneGeometry(0.11, 0.006),
            ink,
            0.2 * s,
            Y.head - 0.105 + k * 0.02,
            k * 0.12 * s,
            0.0012
          );
  }
  // mouth
  const lipC = LIP_COLORS[l.lips] ?? LIP_COLORS[0]!;
  const my = Y.head - 0.15;
  switch (face) {
    case 'panic':
    case 'sparkle':
      onFace(
        new THREE.CircleGeometry(0.05, 20).scale(
          1,
          face === 'panic' ? 1.2 : 0.75,
          1
        ),
        basic('#5a2224'),
        0,
        my
      );
      onFace(
        new THREE.RingGeometry(0.05, 0.062, 20).scale(
          1,
          face === 'panic' ? 1.2 : 0.75,
          1
        ),
        basic(lipC),
        0,
        my,
        0,
        0.001
      );
      break;
    case 'dead':
      onFace(new THREE.PlaneGeometry(0.06, 0.012), ink, 0, my);
      break;
    case 'smug':
      onFace(
        new THREE.RingGeometry(
          0.04,
          0.054,
          20,
          1,
          Math.PI * 1.1,
          Math.PI * 0.6
        ),
        basic(lipC),
        0.03,
        my + 0.02
      );
      break;
    case 'cry':
      onFace(
        new THREE.RingGeometry(0.035, 0.05, 20, 1, 0.2, Math.PI - 0.4),
        basic(lipC),
        0,
        my - 0.03
      );
      break;
    case 'derp':
      onFace(new THREE.PlaneGeometry(0.09, 0.016), ink, 0, my, 0.1);
      onFace(
        new THREE.CircleGeometry(0.03, 16).scale(1, 1.3, 1),
        basic('#e8708a'),
        0.02,
        my - 0.03,
        0,
        0.001
      );
      break;
    default:
      onFace(
        new THREE.RingGeometry(
          0.035,
          0.05,
          20,
          1,
          Math.PI * 1.15,
          Math.PI * 0.7
        ),
        basic(lipC),
        0,
        my + 0.025
      );
  }
};

// ---- hair ----
const capGeo = (
  r: number,
  phiLen: number,
  thetaLen: number,
  thetaStart = 0
) => {
  const geo = new THREE.SphereGeometry(
    r,
    32,
    20,
    0,
    phiLen,
    thetaStart,
    thetaLen
  );
  geo.scale(1, 1.1, 0.98);
  return geo;
};
// hats that cover the crown: hair volume on top (buns, spikes, quiffs) tucks away under them
const HAT_COVERS = [
  'cap',
  'beanie',
  'beret',
  'bucket',
  'fedora',
  'wide',
  'cowboy',
  'witch',
  'tophat',
  'chef',
  'propeller',
  'sombrero',
  'pirate',
];
const addHair = (g: THREE.Group, l: Look, hooded = false) => {
  if (isAnimal(l)) return; // animals wear their fur; hats still go on
  const c = HAIR_COLORS[l.hairColor] ?? HAIR_COLORS[0]!;
  const m = toon(c);
  m.side = THREE.DoubleSide;
  const at = (geo: THREE.BufferGeometry, x = 0, y = Y.head, z = 0.0) => {
    geo.translate(x, y, z);
    g.add(inked(geo, m, 0.01));
  };
  // a single tapered lock of hair, curved to lie on the skull
  const lock = (ang: number, y: number, len: number, w: number, tilt = 0) => {
    const geo = new THREE.SphereGeometry(1, 14, 12);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vy = pos.getY(i);
      const taper = 0.25 + 0.75 * Math.pow((vy + 1) / 2, 0.7);
      pos.setXYZ(
        i,
        pos.getX(i) * w * taper,
        vy * len,
        pos.getZ(i) * 0.035 + Math.pow(Math.max(0, -vy), 2) * 0.03
      );
    }
    geo.computeVertexNormals();
    geo.rotateZ(tilt);
    geo.rotateY(ang);
    geo.translate(Math.sin(ang) * 0.345, y, Math.cos(ang) * 0.32);
    g.add(inked(geo, m, 0.003));
  };
  // under a hat the fringe tucks under the brim instead of poking through the crown
  const hatted =
    hooded ||
    l.acc.some((a) => {
      const it = itemById(a.id);
      return it?.base === 'hat' && HAT_COVERS.includes(it.p['type'] ?? '');
    });
  const fringe = (n: number, spread: number, len: number, part = 0) => {
    const dy = hatted && !hooded ? -0.1 : 0;
    const k = hatted && !hooded ? 0.6 : 1;
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1) - 0.5;
      const a = t * spread + part;
      lock(
        a,
        Y.head + 0.2 + dy - Math.abs(t) * 0.05,
        len * k * (1 - Math.abs(t) * 0.35) * (i % 2 ? 0.88 : 1),
        0.095,
        -t * 0.55
      );
    }
  };
  // shared cap (front hairline at forehead) with an anime-style shine: a broken band of
  // light dashes across the crown, which reads as drawn hair instead of a plastic shell
  const shineMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(c).lerp(new THREE.Color('#ffffff'), 0.3),
    side: THREE.DoubleSide,
  });
  const shine = (r: number, rotX: number, y: number, z: number) => {
    if (hatted) return;
    const dashes: [number, number][] = [
      [-0.95, 0.32],
      [-0.55, 0.42],
      [-0.06, 0.3],
      [0.3, 0.38],
      [0.74, 0.22],
    ];
    for (const [a0, len] of dashes) {
      // phi 0 faces +z after the -PI/2 offset; theta band sits above the fringe roots
      const geo = new THREE.SphereGeometry(
        r * 1.012,
        10,
        3,
        Math.PI / 2 + a0 - len / 2,
        len,
        Math.PI * 0.295,
        Math.PI * 0.03
      );
      geo.scale(1, 1.1, 0.98);
      geo.rotateX(rotX);
      geo.translate(0, y, z);
      const m2 = new THREE.Mesh(geo, shineMat);
      m2.userData['noInk'] = true;
      g.add(m2);
    }
  };
  // hair down the back of the skull to the nape, ending in a soft point like a real hairline
  const nape = (r = 0.355) => {
    const geo = new THREE.SphereGeometry(
      r * 0.997,
      28,
      10,
      Math.PI * 1.5 - 1.45,
      2.9,
      Math.PI * 0.28,
      Math.PI * 0.4
    );
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const a = Math.atan2(x, -z); // 0 at the back
      const low = Math.max(0, -y / r - 0.2);
      // sides stop higher (behind the ear), centre dips to the nape
      const lift =
        low * (0.25 + 0.75 * Math.pow(Math.abs(a) / 1.45, 2)) * r * 0.9;
      pos.setY(i, y + lift);
    }
    geo.scale(1, 1.1, 0.98);
    geo.computeVertexNormals();
    at(geo, 0, Y.head + 0.02, -0.01);
  };
  const cap = () => {
    const geo = capGeo(0.355, Math.PI * 2, Math.PI * 0.48);
    geo.rotateX(-0.28);
    at(geo, 0, Y.head + 0.02, -0.01);
    nape();
    shine(0.355, -0.28, Y.head + 0.02, -0.01);
  };
  // --- strand toolkit -------------------------------------------------------------------
  const H = (x: number, y: number, z: number) =>
    new THREE.Vector3(x, Y.head + y, z);
  // tapered tube along a smooth curve: the building block for tails, tufts and loose locks
  const strand = (
    pts: THREE.Vector3[],
    r0: number,
    r1: number,
    o: { bulge?: number; blunt?: boolean; flat?: number; w?: number } = {}
  ) => {
    const geo = tubeGeo(pts, r0, r1, o);
    g.add(inked(geo, m, o.w ?? 0.006));
  };
  // hanging curtain of hair behind the head: strand grooves, and ends cut at their own lengths
  const curtain = (
    pts: THREE.Vector2[],
    o: {
      depth?: number;
      gap?: number;
      z?: number;
      scallop?: number;
      wave?: number;
      grooves?: number;
    } = {}
  ) => {
    const geo = lathe(pts, {
      depth: o.depth ?? 0.8,
      gap: o.gap ?? 1.8,
      segs: 72,
    });
    const top =
      pts[0]!.y > pts[pts.length - 1]!.y ? pts[0]!.y : pts[pts.length - 1]!.y;
    const end = Math.min(pts[0]!.y, pts[pts.length - 1]!.y);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      const a = Math.atan2(x, z);
      const below = Math.max(0, Math.min(1, (top - 0.15 - y) / (top - end)));
      let k = 1 + 0.035 * below * Math.sin(a * (o.grooves ?? 22));
      if (o.wave)
        k += o.wave * below * Math.sin(y * 17 + Math.sin(a * 3) * 1.2);
      const sc =
        y < end + 0.03
          ? -(o.scallop ?? 0.035) * Math.pow(Math.abs(Math.sin(a * 5.5)), 0.6)
          : 0;
      pos.setXYZ(i, x * k, y + sc, z * k);
    }
    geo.computeVertexNormals();
    at(geo, 0, Y.head, o.z ?? -0.04);
  };
  const tie = (p: THREE.Vector3, r: number, rx = Math.PI / 2, rz = 0) => {
    const band = new THREE.TorusGeometry(r, 0.022, 8, 18);
    band.rotateX(rx);
    band.rotateZ(rz);
    band.translate(p.x, p.y, p.z);
    g.add(
      new THREE.Mesh(
        band,
        toon(new THREE.Color(c).multiplyScalar(0.45).getStyle())
      )
    );
  };
  // straight-cut bangs: a band of hair across the forehead
  const bangs = (drop = 0.5, spread = 1.75) => {
    const geo = new THREE.SphereGeometry(
      0.362,
      28,
      8,
      Math.PI / 2 - spread / 2,
      spread,
      Math.PI * 0.2,
      Math.PI * (drop - 0.2)
    );
    geo.scale(1, 1.1, 0.98);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getX(i), pos.getZ(i));
      const k = 1 + 0.012 * Math.sin(a * 26);
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
    }
    geo.computeVertexNormals();
    at(geo, 0, Y.head + (hatted ? -0.04 : 0.0), 0.0);
  };
  const longBack = (len: number, o: Parameters<typeof curtain>[1] = {}) =>
    curtain(
      [
        V(0.3, -len - 0.02),
        V(0.37, -len),
        V(0.385, -len * 0.5),
        V(0.39, 0.0),
        V(0.33, 0.24),
        V(0.001, 0.32),
      ],
      o
    );
  // under a hood only the fringe shows
  if (hooded) {
    if (l.hair !== 'h_bald') fringe(5, 1.2, 0.1);
    return;
  }
  switch (l.hair) {
    case 'h_bob': {
      cap();
      fringe(7, 1.5, 0.11);
      curtain(
        [
          V(0.3, -0.25),
          V(0.33, -0.255),
          V(0.375, -0.2),
          V(0.395, -0.08),
          V(0.385, 0.08),
          V(0.32, 0.25),
          V(0.001, 0.32),
        ],
        { depth: 0.95, gap: 1.6, z: -0.02, scallop: 0.03 }
      );
      for (const sg of [1, -1])
        for (let i = 0; i < 2; i++)
          lock(
            sg * (1.05 + i * 0.3),
            Y.head - 0.1 - i * 0.02,
            0.16,
            0.085,
            sg * 0.12
          );
      break;
    }
    case 'h_long': {
      cap();
      fringe(5, 1.3, 0.1, 0.15);
      longBack(0.66);
      // two front pieces fall forward over the shoulders
      for (const s of [1, -1])
        strand(
          [
            H(0.33 * s, 0.12, 0.06),
            H(0.38 * s, -0.12, 0.12),
            H(0.36 * s, -0.42, 0.16),
            H(0.31 * s, -0.7, 0.17),
          ],
          0.075,
          0.03,
          { bulge: 0.015 }
        );
      break;
    }
    case 'h_wavy': {
      cap();
      for (const sg of [1, -1])
        for (let i = 0; i < 3; i++)
          lock(
            sg * (0.2 + i * 0.3),
            Y.head + 0.19 - i * 0.025,
            0.14 + i * 0.03,
            0.1,
            -sg * 0.4
          );
      longBack(0.74, { wave: 0.05, scallop: 0.05, grooves: 14 });
      for (const s of [1, -1])
        strand(
          [
            H(0.33 * s, 0.1, 0.06),
            H(0.43 * s, -0.1, 0.12),
            H(0.34 * s, -0.3, 0.17),
            H(0.44 * s, -0.5, 0.17),
            H(0.33 * s, -0.7, 0.19),
            H(0.38 * s, -0.84, 0.18),
          ],
          0.085,
          0.03,
          { bulge: 0.02 }
        );
      break;
    }
    case 'h_hime': {
      cap();
      bangs(0.445, 1.5);
      longBack(0.78, { scallop: 0, grooves: 30 });
      // cheek-length side panels, cut straight
      for (const s of [1, -1])
        strand(
          [
            H(0.3 * s, 0.2, 0.14),
            H(0.36 * s, 0.0, 0.17),
            H(0.355 * s, -0.24, 0.18),
          ],
          0.085,
          0.08,
          { blunt: true, flat: 0.5 }
        );
      break;
    }
    case 'h_halfup': {
      cap();
      fringe(6, 1.4, 0.1);
      longBack(0.52);
      if (!hatted) {
        const bun = new THREE.SphereGeometry(0.12, 18, 14);
        at(bun, 0, Y.head + 0.37, -0.14);
        tie(H(0, 0.3, -0.12), 0.085, Math.PI / 2.4);
      }
      for (const s of [1, -1])
        strand(
          [
            H(0.33 * s, 0.1, 0.08),
            H(0.38 * s, -0.15, 0.13),
            H(0.34 * s, -0.42, 0.15),
          ],
          0.06,
          0.02
        );
      break;
    }
    case 'h_pony': {
      cap();
      fringe(4, 0.9, 0.08, -0.2);
      strand(
        [
          H(0, 0.26, -0.26),
          H(0, 0.46, -0.44),
          H(0.02, 0.3, -0.66),
          H(0.05, -0.1, -0.66),
          H(0.02, -0.46, -0.52),
        ],
        0.085,
        0.03,
        { bulge: 0.06, w: 0.01 }
      );
      strand(
        [H(0, 0.3, -0.5), H(-0.07, 0.0, -0.7), H(-0.1, -0.3, -0.62)],
        0.05,
        0.02
      );
      tie(H(0, 0.34, -0.33), 0.075, Math.PI / 4);
      for (const sg of [1, -1])
        lock(1.15 * sg, Y.head - 0.0, 0.13, 0.045, -0.15 * sg);
      break;
    }
    case 'h_sidepony': {
      cap();
      for (let i = 0; i < 6; i++)
        lock(
          -0.75 + i * 0.27,
          Y.head + 0.2 - i * 0.008,
          0.1 + i * 0.012,
          0.1,
          0.55
        );
      strand(
        [
          H(0.3, 0.18, -0.08),
          H(0.52, 0.2, -0.04),
          H(0.6, -0.08, 0.04),
          H(0.5, -0.4, 0.12),
          H(0.42, -0.62, 0.16),
        ],
        0.08,
        0.03,
        { bulge: 0.055, w: 0.01 }
      );
      tie(H(0.4, 0.21, -0.06), 0.075, 0, Math.PI / 2.3);
      break;
    }
    case 'h_twin': {
      cap();
      fringe(7, 1.5, 0.11);
      for (const s of [1, -1]) {
        strand(
          [
            H(0.27 * s, 0.24, -0.1),
            H(0.5 * s, 0.34, -0.12),
            H(0.63 * s, 0.08, -0.1),
            H(0.58 * s, -0.32, -0.06),
            H(0.5 * s, -0.6, -0.02),
          ],
          0.075,
          0.025,
          { bulge: 0.055, w: 0.01 }
        );
        tie(H(0.38 * s, 0.3, -0.11), 0.07, 0, (Math.PI / 2.6) * s);
      }
      break;
    }
    case 'h_bun': {
      cap();
      for (const sg of [1, -1])
        lock(1.15 * sg, Y.head - 0.0, 0.14, 0.05, -0.15 * sg);
      if (!hatted) {
        const bun = new THREE.SphereGeometry(0.17, 24, 18);
        const pos = bun.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const a = Math.atan2(pos.getX(i), pos.getZ(i));
          const k = 1 + 0.03 * Math.sin(a * 3 + pos.getY(i) * 30);
          pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
        }
        bun.computeVertexNormals();
        at(bun, 0, Y.head + 0.4, -0.08);
      }
      break;
    }
    case 'h_spacebuns': {
      cap();
      fringe(7, 1.5, 0.11);
      for (const s of [1, -1]) {
        lock(1.12 * s, Y.head - 0.02, 0.16, 0.05, -0.12 * s);
        if (hatted) continue;
        at(
          new THREE.SphereGeometry(0.15, 20, 16),
          0.25 * s,
          Y.head + 0.36,
          -0.06
        );
        tie(H(0.2 * s, 0.27, -0.05), 0.1, Math.PI / 2, -0.6 * s);
      }
      break;
    }
    case 'h_curls': {
      cap();
      const pts: [number, number, number, number][] = [];
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const ring = i % 2 === 0 ? 0.38 : 0.33;
        pts.push([
          Math.sin(a) * ring,
          0.05 + Math.cos(a) * ring * 0.95,
          -0.12 + (i % 3) * 0.05,
          0.13 + (i % 3) * 0.02,
        ]);
      }
      for (let i = 0; i < 10; i++) {
        const a = -0.9 + (i / 9) * 1.8;
        pts.push([Math.sin(a) * 0.26, 0.24 + Math.cos(a) * 0.08, 0.2, 0.08]);
      }
      for (const [x, y, z, r] of pts)
        at(new THREE.SphereGeometry(r, 12, 10), x, Y.head + y, z);
      break;
    }
    case 'h_afro': {
      // a round cloud of tight curls: puffs spread over the skull, clear of the face
      const N = 70;
      for (let i = 0; i < N; i++) {
        const yy = 1 - (i / (N - 1)) * 1.35;
        const rr = Math.sqrt(Math.max(0, 1 - yy * yy));
        const a = i * 2.39996;
        const d = new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr);
        if (d.z > 0.3 && d.y < 0.62) continue; // face
        if (d.z > -0.1 && d.y < -0.05) continue; // ears and cheeks
        const r = 0.15 + (i % 3) * 0.015;
        at(
          new THREE.SphereGeometry(r, 12, 10),
          d.x * 0.36,
          Y.head + 0.06 + d.y * 0.37,
          -0.04 + d.z * 0.34
        );
      }
      break;
    }
    case 'h_crew': {
      // short back & sides, a little volume on top
      const geo = capGeo(0.352, Math.PI * 2, Math.PI * 0.5);
      geo.rotateX(-0.18);
      at(geo, 0, Y.head + 0.01, -0.01);
      nape(0.352);
      fringe(7, 1.3, 0.05);
      break;
    }
    case 'h_side': {
      cap();
      // swept fringe: locks lean to one side
      for (let i = 0; i < 6; i++)
        lock(
          -0.75 + i * 0.27,
          Y.head + 0.2 - i * 0.008,
          0.1 + i * 0.012,
          0.1,
          0.55
        );
      break;
    }
    case 'h_mop': {
      cap();
      // curtain bangs parted in the middle
      for (const sg of [1, -1])
        for (let i = 0; i < 3; i++)
          lock(
            sg * (0.18 + i * 0.28),
            Y.head + 0.19 - i * 0.02,
            0.15 + i * 0.02,
            0.1,
            -sg * 0.35
          );
      break;
    }
    case 'h_buzz': {
      const geo = capGeo(0.345, Math.PI * 2, Math.PI * 0.47);
      geo.rotateX(-0.22);
      at(geo, 0, Y.head + 0.005, -0.005);
      nape(0.345);
      break;
    }
    case 'h_bowl': {
      // one smooth helmet of hair with a dead-straight edge from ear to ear
      cap();
      bangs(0.455, 3.3);
      break;
    }
    case 'h_pixie': {
      const geo = capGeo(0.36, Math.PI * 2, Math.PI * 0.44);
      geo.rotateX(-0.22);
      at(geo, 0, Y.head + 0.02, -0.02);
      nape(0.36);
      // choppy swept fringe and a few flicks at the crown and nape
      for (let i = 0; i < 7; i++)
        lock(
          -0.85 + i * 0.26,
          Y.head + 0.21 - Math.abs(i - 2) * 0.012,
          0.07 + (i % 3) * 0.035,
          0.085,
          -0.5
        );
      if (!hatted)
        for (let i = 0; i < 3; i++)
          strand(
            [
              H(-0.1 + i * 0.1, 0.36, -0.02 - i * 0.05),
              H(-0.02 + i * 0.12, 0.45, 0.0 - i * 0.05),
              H(0.1 + i * 0.12, 0.44, 0.04 - i * 0.05),
            ],
            0.05,
            0.01
          );
      for (let i = 0; i < 5; i++) {
        const a = Math.PI + (i - 2) * 0.32;
        strand(
          [
            H(Math.sin(a) * 0.3, -0.04, Math.cos(a) * 0.3),
            H(Math.sin(a) * 0.335, -0.2, Math.cos(a) * 0.33),
            H(Math.sin(a) * 0.38, -0.27, Math.cos(a) * 0.38),
          ],
          0.06,
          0.01
        );
      }
      break;
    }
    case 'h_braids': {
      cap();
      fringe(6, 1.3, 0.09);
      for (const s of [1, -1]) {
        // plaited beads zig-zag and shrink toward the tie
        for (let i = 0; i < 6; i++) {
          const b = new THREE.SphereGeometry(0.075 - i * 0.005, 12, 10);
          b.scale(1.05, 1.15, 0.9);
          b.rotateZ((i % 2 ? 0.5 : -0.5) * s);
          at(
            b,
            (0.33 + (i % 2 ? 0.018 : -0.018)) * s,
            Y.head - 0.14 - i * 0.095,
            0.07 + i * 0.012
          );
        }
        tie(H(0.33 * s, -0.7, 0.14), 0.04);
        strand(
          [
            H(0.33 * s, -0.7, 0.14),
            H(0.335 * s, -0.8, 0.15),
            H(0.35 * s, -0.9, 0.16),
          ],
          0.05,
          0.015
        );
      }
      break;
    }
    case 'h_wolf': {
      cap();
      fringe(6, 1.6, 0.15);
      // shaggy layers: short flicks high on the head, longer ones at the nape
      for (let layer = 0; layer < 2; layer++)
        for (let i = 0; i < 11; i++) {
          const a =
            Math.PI * 0.42 + ((i + layer * 0.5) / 10.5) * Math.PI * 1.16;
          const sx = Math.sin(a),
            cz = Math.cos(a);
          // under a hat the top layer starts below the brim, so no flick tips poke through it
          const y0 = layer ? -0.02 : hatted ? 0.0 : 0.12;
          const len = layer ? 0.5 : hatted ? 0.24 : 0.3;
          strand(
            [
              H(sx * 0.3, y0, cz * 0.28),
              H(sx * 0.4, y0 - len * 0.55, cz * 0.36),
              H(sx * (0.45 + layer * 0.03), y0 - len, cz * 0.42),
            ],
            0.085,
            0.01,
            { bulge: 0.01 }
          );
        }
      break;
    }
    case 'h_spiky': {
      cap();
      fringe(5, 1.2, 0.07);
      if (hatted) break;
      const N = 17;
      for (let i = 0; i < N; i++) {
        const yy = 1 - (i / (N - 1)) * 0.75;
        const rr = Math.sqrt(1 - yy * yy);
        const a = i * 2.39996 + 0.5;
        const d = new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr);
        if (d.z > 0.55 && d.y < 0.6) continue;
        const len = 0.15 + (i % 3) * 0.04;
        strand(
          [
            H(d.x * 0.27, 0.02 + d.y * 0.3, -0.02 + d.z * 0.27),
            H(d.x * 0.44, 0.04 + d.y * 0.47, d.z * 0.42 + 0.02),
            H(
              d.x * (0.36 + len),
              0.06 + d.y * (0.4 + len),
              d.z * (0.34 + len) + 0.08
            ),
          ],
          0.09,
          0.005
        );
      }
      break;
    }
    case 'h_pomp': {
      const geo = capGeo(0.352, Math.PI * 2, Math.PI * 0.5);
      geo.rotateX(-0.18);
      at(geo, 0, Y.head + 0.01, -0.01);
      if (hatted) {
        nape(0.352);
        fringe(5, 1.1, 0.05);
        break;
      }
      nape(0.352);
      // the quiff: one tall swept roll over the forehead, combed back in ridges
      const q = new THREE.SphereGeometry(1, 28, 20);
      const qp = q.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < qp.count; i++) {
        const x = qp.getX(i),
          y = qp.getY(i),
          z = qp.getZ(i);
        const k = 1 + 0.08 * Math.sin(x * 14) * Math.max(0, y + 0.3);
        // taller at the front, sloping down toward the crown
        const tall = 0.8 + 0.35 * Math.max(-1, z);
        qp.setXYZ(i, x * 0.27, y * 0.17 * tall * k, z * 0.3);
      }
      q.computeVertexNormals();
      q.rotateX(-0.18);
      at(q, 0, Y.head + 0.33, 0.08);
      break;
    }
    case 'h_mohawk': {
      const geo = capGeo(0.343, Math.PI * 2, Math.PI * 0.47);
      geo.rotateX(-0.22);
      at(geo, 0, Y.head + 0.005, -0.005);
      nape(0.343);
      if (hatted) break;
      for (let i = 0; i < 8; i++) {
        const ph = 0.95 - i * 0.36;
        const dy = Math.cos(ph),
          dz = Math.sin(ph);
        const len = 0.3 - Math.abs(i - 2.5) * 0.022;
        strand(
          [
            H(0, dy * 0.3, dz * 0.28),
            H(0, dy * (0.36 + len * 0.5), dz * (0.34 + len * 0.5)),
            H(0, dy * (0.36 + len) + 0.02, dz * (0.34 + len) + 0.03),
          ],
          0.1,
          0.005,
          { flat: 0.55 }
        );
      }
      break;
    }
    case 'h_bald':
      break;
    default:
      cap();
  }
};

// Rolled hem / cuff: a thin ring that makes a tube read as fabric with an edge.
const hemRing = (
  r: number,
  y: number,
  mat: THREE.Material,
  opts: {
    x?: number;
    z?: number;
    depth?: number;
    tube?: number;
    axis?: THREE.Vector3;
  } = {}
) => {
  const geo = new THREE.TorusGeometry(r, opts.tube ?? 0.02, 8, 48);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, 1, opts.depth ?? 0.74);
  if (opts.axis) {
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      opts.axis.clone().normalize()
    );
    geo.applyQuaternion(q);
  }
  geo.translate(opts.x ?? 0, y, opts.z ?? 0);
  return inked(geo, mat, 0.006);
};
const darker = (m: THREE.Material, k = 0.82) => {
  const c = m.clone() as THREE.MeshToonMaterial;
  if (c.color) c.color.multiplyScalar(k);
  return c;
};
// Thin, bevelled flat piece (collars, lapels, pockets) with soft edges.
const softShape = (pts: [number, number][], depth = 0.012) => {
  const sh = new THREE.Shape();
  pts.forEach(([x, y], i) => (i === 0 ? sh.moveTo(x, y) : sh.lineTo(x, y)));
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
};

// ---------- shared shape helpers for statement pieces ----------
// Tapered tube along a smooth curve: hair strands, tails, curled toes, straps.
const tubeGeo = (
  pts: THREE.Vector3[],
  r0: number,
  r1: number,
  o: { bulge?: number; blunt?: boolean; flat?: number } = {}
) => {
  const curve = new THREE.CatmullRomCurve3(pts);
  const N = 22,
    R = 10;
  const fr = curve.computeFrenetFrames(N, false);
  const pos: number[] = [];
  const idx: number[] = [];
  const flat = o.flat ?? 1;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t);
    let r = r0 + (r1 - r0) * t + (o.bulge ?? 0) * Math.sin(Math.PI * t);
    r *= Math.min(1, Math.sqrt(t * 10 + 0.03)); // rounded root
    if (t > 0.8)
      r *= o.blunt
        ? i === N
          ? 0.02
          : 1
        : Math.pow(Math.max(0.01, (1 - t) / 0.2), 0.65); // pointed tip
    const n = fr.normals[i]!,
      b = fr.binormals[i]!;
    for (let j = 0; j < R; j++) {
      const a = (j / R) * Math.PI * 2;
      const cx = Math.cos(a) * r,
        sx = Math.sin(a) * r * flat;
      pos.push(
        p.x + n.x * cx + b.x * sx,
        p.y + n.y * cx + b.y * sx,
        p.z + n.z * cx + b.z * sx
      );
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < R; j++) {
      const a = i * R + j,
        b = i * R + ((j + 1) % R),
        c = (i + 1) * R + j,
        d = (i + 1) * R + ((j + 1) % R);
      idx.push(a, b, c, b, d, c);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
};
const P3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const twoSided = <T extends THREE.Material>(m: T): T => {
  const c = m.clone() as T;
  c.side = THREE.DoubleSide;
  return c;
};
// Lay a flat front-facing shape onto the torso (front, or the back with back=true).
const drape = (
  geo: THREE.BufferGeometry,
  add: number,
  back = false,
  lift = 0.012
) => {
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const R = torsoR(Math.max(1.48, Math.min(2.66, pos.getY(i)))) + add;
    const z =
      0.74 * Math.sqrt(Math.max(R * R * 0.05, R * R - x * x)) +
      lift +
      pos.getZ(i);
    pos.setZ(i, back ? -z : z);
  }
  geo.computeVertexNormals();
  return geo;
};
// A flat strip with a width profile, finely subdivided so it can follow the chest curve.
const ribbon = (
  y0: number,
  y1: number,
  w: (t: number) => number,
  segs = 14
) => {
  const geo = new THREE.PlaneGeometry(1, 1, 4, segs);
  const pos = geo.attributes['position'] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = 0.5 - pos.getY(i); // 0 at the top
    pos.setXYZ(i, pos.getX(i) * 2 * w(t), y0 + (y1 - y0) * t, 0);
  }
  return geo;
};
const tieShape = (y0: number, len: number, w: number) =>
  ribbon(y0, y0 - len, (t) =>
    t < 0.08
      ? w * 0.5 * (0.3 + t / 0.11)
      : t > 0.82
        ? w * Math.max(0.02, (1 - t) / 0.18)
        : w * (0.55 + (0.45 * t) / 0.82)
  );
const ellipsePts = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  n = 18
): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as [number, number];
  });

// Chest prints: one bold motif, drawn once per (motif, colour) and laid on the shirt front.
const printCache = new Map<string, THREE.CanvasTexture>();
const printTexture = (kind: string, color: string) => {
  const key = `${kind}|${color}`;
  const hit = printCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const poly = (pts: [number, number][]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  const dot = (x: number, y: number, r: number, ry = r) => {
    g.beginPath();
    g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
    g.fill();
  };
  const cut = (fn: () => void) => {
    g.globalCompositeOperation = 'destination-out';
    fn();
    g.globalCompositeOperation = 'source-over';
  };
  switch (kind) {
    case 'heart':
      g.beginPath();
      heartPath(g, 64, 62, 44);
      g.fill();
      break;
    case 'star':
      g.beginPath();
      starPath(g, 64, 68, 58, 5);
      g.fill();
      break;
    case 'bolt':
      poly([
        [78, 6],
        [28, 70],
        [58, 70],
        [44, 122],
        [100, 50],
        [68, 50],
      ]);
      break;
    case 'smile':
      dot(64, 64, 56);
      cut(() => {
        dot(46, 50, 7, 10);
        dot(82, 50, 7, 10);
        g.lineWidth = 8;
        g.beginPath();
        g.arc(64, 62, 32, 0.15 * Math.PI, 0.85 * Math.PI);
        g.stroke();
      });
      break;
    case 'flame':
      g.beginPath();
      g.moveTo(64, 6);
      g.bezierCurveTo(70, 40, 112, 52, 104, 90);
      g.bezierCurveTo(100, 112, 82, 124, 64, 124);
      g.bezierCurveTo(44, 124, 24, 110, 24, 86);
      g.bezierCurveTo(24, 68, 36, 60, 40, 44);
      g.bezierCurveTo(50, 54, 52, 62, 54, 66);
      g.bezierCurveTo(58, 44, 54, 24, 64, 6);
      g.fill();
      cut(() => {
        g.beginPath();
        g.moveTo(66, 70);
        g.bezierCurveTo(84, 88, 80, 112, 64, 112);
        g.bezierCurveTo(46, 112, 46, 92, 66, 70);
        g.fill();
      });
      break;
    case 'num':
      g.font = '900 118px "Arial Black", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('7', 64, 108);
      break;
    case 'cat':
      poly([
        [22, 14],
        [54, 40],
        [26, 62],
      ]);
      poly([
        [106, 14],
        [74, 40],
        [102, 62],
      ]);
      dot(64, 74, 46, 40);
      cut(() => {
        dot(46, 68, 6, 9);
        dot(82, 68, 6, 9);
        poly([
          [58, 84],
          [70, 84],
          [64, 92],
        ]);
      });
      break;
    case 'rainbow': {
      const cols = [
        '#d9412b',
        '#f08a24',
        '#f4c542',
        '#3f8f5a',
        '#2d5fb3',
        '#7e57b8',
      ];
      g.lineWidth = 9;
      g.lineCap = 'butt';
      cols.forEach((cc, i) => {
        g.strokeStyle = cc;
        g.beginPath();
        g.arc(64, 98, 56 - i * 9, Math.PI, Math.PI * 2);
        g.stroke();
      });
      g.fillStyle = '#f4efe6';
      dot(18, 100, 16, 10);
      dot(110, 100, 16, 10);
      break;
    }
    case 'skull':
      dot(64, 54, 46, 42);
      g.fillRect(40, 84, 48, 30);
      cut(() => {
        dot(46, 56, 11, 13);
        dot(82, 56, 11, 13);
        poly([
          [64, 70],
          [58, 82],
          [70, 82],
        ]);
        g.fillRect(52, 96, 4, 18);
        g.fillRect(62, 96, 4, 18);
        g.fillRect(72, 96, 4, 18);
      });
      break;
    case 'flower':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        dot(64 + Math.cos(a) * 32, 64 + Math.sin(a) * 32, 22);
      }
      dot(64, 64, 22);
      cut(() => dot(64, 64, 14));
      break;
    case 'sun':
      dot(64, 64, 28);
      g.lineWidth = 9;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        g.beginPath();
        g.moveTo(64 + Math.cos(a) * 38, 64 + Math.sin(a) * 38);
        g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
        g.stroke();
      }
      break;
    case 'moon':
      dot(60, 64, 50);
      cut(() => dot(84, 52, 42));
      break;
    case 'cherry':
      dot(40, 92, 24);
      dot(92, 86, 24);
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(40, 70);
      g.quadraticCurveTo(52, 30, 78, 12);
      g.quadraticCurveTo(88, 40, 92, 64);
      g.stroke();
      break;
    case 'paw':
      dot(64, 84, 30, 26);
      dot(26, 56, 12, 15);
      dot(50, 32, 12, 15);
      dot(78, 32, 12, 15);
      dot(102, 56, 12, 15);
      break;
    case 'target':
      g.lineWidth = 12;
      dot(64, 64, 14);
      for (const r of [34, 54]) {
        g.beginPath();
        g.arc(64, 64, r, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    case 'belly':
      dot(64, 64, 52, 62);
      break;
    default:
      dot(64, 64, 40);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  printCache.set(key, t);
  return t;
};
const decal = (
  kind: string,
  color: string,
  y: number,
  size: number,
  add: number,
  h = size
) => {
  const geo = new THREE.PlaneGeometry(size, h, 12, 12);
  geo.translate(0, y, 0);
  drape(geo, add, false, 0.006);
  const m = new THREE.MeshToonMaterial({
    map: printTexture(kind, color),
    gradientMap: gradient,
    transparent: true,
    alphaTest: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.userData['noInk'] = true;
  return mesh;
};

// Tails for onesies and clip-on accessories, anchored at the back of the hips.
const addTail = (
  root: THREE.Object3D,
  kind: string,
  mat: THREE.Material,
  accent: THREE.Material
) => {
  const put = (geo: THREE.BufferGeometry, m = mat, w = 0.008) =>
    root.add(inked(geo, m, w));
  switch (kind) {
    case 'bunny':
      put(
        new THREE.SphereGeometry(0.1, 16, 12).translate(0, 1.62, -0.3),
        accent
      );
      break;
    case 'dino': {
      put(
        tubeGeo(
          [
            P3(0, 1.66, -0.16),
            P3(0, 1.48, -0.48),
            P3(0, 1.28, -0.74),
            P3(0, 1.2, -0.95),
          ],
          0.17,
          0.02
        )
      );
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.ConeGeometry(
          0.05 - i * 0.006,
          0.12 - i * 0.012,
          4
        );
        sp.rotateX(-0.6);
        sp.translate(0, 1.72 - i * 0.115, -0.36 - i * 0.14);
        put(sp, accent, 0.005);
      }
      break;
    }
    case 'fox': {
      put(
        tubeGeo(
          [
            P3(0, 1.6, -0.22),
            P3(0.3, 1.4, -0.4),
            P3(0.62, 1.55, -0.3),
            P3(0.8, 1.98, -0.2),
          ],
          0.05,
          0.05,
          { bulge: 0.1, blunt: true }
        )
      );
      const tip = new THREE.SphereGeometry(0.09, 14, 12);
      tip.scale(1, 1.5, 1);
      tip.rotateZ(-0.3);
      tip.translate(0.83, 2.06, -0.19);
      put(tip, accent);
      break;
    }
    case 'devil': {
      put(
        tubeGeo(
          [
            P3(0, 1.6, -0.24),
            P3(0.3, 1.3, -0.38),
            P3(0.62, 1.4, -0.3),
            P3(0.78, 1.8, -0.2),
          ],
          0.035,
          0.028,
          { blunt: true }
        )
      );
      const tip = new THREE.ConeGeometry(0.1, 0.17, 4);
      tip.scale(1, 1, 0.4);
      tip.rotateZ(-0.35);
      tip.translate(0.81, 1.9, -0.2);
      put(tip);
      break;
    }
    default:
      // cat: a long question-mark curl
      put(
        tubeGeo(
          [
            P3(0, 1.6, -0.24),
            P3(0.28, 1.34, -0.4),
            P3(0.62, 1.42, -0.3),
            P3(0.8, 1.8, -0.2),
            P3(0.7, 2.1, -0.18),
          ],
          0.06,
          0.055,
          { blunt: true }
        )
      );
  }
};

// A hood worn up over the head. Animal hoods carry ears, eyes, fins and spikes.
const buildHood = (
  root: THREE.Object3D,
  mat0: THREE.Material,
  accentHex: string,
  kind: string
) => {
  const mat = twoSided(mat0);
  const accent = toon(accentHex);
  const white = toon('#f4efe6');
  const black = new THREE.MeshBasicMaterial({ color: INK });
  const put = (geo: THREE.BufferGeometry, m: THREE.Material = mat, w = 0.01) =>
    root.add(inked(geo, m, w));
  const hy = Y.head + 0.03;
  const place = (geo: THREE.BufferGeometry) => {
    geo.scale(1, 1.08, 0.98);
    geo.rotateX(0.1);
    geo.translate(0, hy, -0.03);
    return geo;
  };
  const shell = new THREE.SphereGeometry(
    0.415,
    36,
    24,
    0,
    Math.PI * 2,
    Math.PI * 0.3,
    Math.PI * 0.7
  );
  shell.rotateX(Math.PI / 2);
  put(place(shell));
  const rim = new THREE.TorusGeometry(0.336, 0.045, 10, 44);
  rim.translate(0, 0, 0.244);
  put(place(rim), mat, 0.006);
  const top = Y.head;
  for (const s of [1, -1]) {
    switch (kind) {
      case 'cat':
      case 'fox': {
        const ear = new THREE.ConeGeometry(0.115, 0.22, 14);
        ear.scale(1, 1, 0.6);
        ear.rotateZ(-0.38 * s);
        ear.translate(0.25 * s, top + 0.47, -0.04);
        put(ear);
        const inner = new THREE.ConeGeometry(0.07, 0.14, 12);
        inner.scale(1, 1, 0.4);
        inner.rotateZ(-0.38 * s);
        inner.translate(0.245 * s, top + 0.45, 0.01);
        put(inner, accent, 0.003);
        break;
      }
      case 'bunny': {
        const a = P3(0.26 * s, top + 0.98, -0.1);
        const b = P3(0.15 * s, top + 0.36, -0.04);
        put(
          limb(
            a,
            b,
            0,
            0,
            (t) => 0.035 + 0.07 * Math.sin(Math.PI * Math.pow(1 - t, 0.75))
          )
        );
        const ia = P3(0.25 * s, top + 0.9, -0.045);
        const ib = P3(0.17 * s, top + 0.46, -0.0);
        put(
          limb(
            ia,
            ib,
            0,
            0,
            (t) => 0.015 + 0.04 * Math.sin(Math.PI * Math.pow(1 - t, 0.75))
          ),
          accent,
          0.003
        );
        break;
      }
      case 'bear':
      case 'panda': {
        put(
          new THREE.SphereGeometry(0.12, 16, 12).translate(
            0.29 * s,
            top + 0.37,
            -0.04
          )
        );
        put(
          new THREE.SphereGeometry(0.07, 14, 10)
            .scale(1, 1, 0.5)
            .translate(0.29 * s, top + 0.37, 0.05),
          accent,
          0.003
        );
        break;
      }
      case 'frog': {
        put(
          new THREE.SphereGeometry(0.115, 16, 12).translate(
            0.18 * s,
            top + 0.44,
            0.06
          )
        );
        put(
          new THREE.SphereGeometry(0.085, 14, 10).translate(
            0.18 * s,
            top + 0.45,
            0.115
          ),
          white,
          0.003
        );
        root.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.04, 10, 8).translate(
              0.18 * s,
              top + 0.45,
              0.185
            ),
            black
          )
        );
        break;
      }
      case 'devil': {
        const horn = tubeGeo(
          [
            P3(0.2 * s, top + 0.36, 0.02),
            P3(0.3 * s, top + 0.5, 0.02),
            P3(0.26 * s, top + 0.64, 0.02),
          ],
          0.055,
          0.005
        );
        put(horn, accent, 0.005);
        break;
      }
      case 'shark': {
        root.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.03, 10, 8).translate(
              0.3 * s,
              top + 0.3,
              0.22
            ),
            black
          )
        );
        break;
      }
      default:
    }
  }
  if (kind === 'dino' || kind === 'dragon')
    for (let i = 0; i < 6; i++) {
      const ph = 0.75 - i * 0.42;
      const sp = new THREE.ConeGeometry(0.065, 0.15, 4);
      sp.scale(0.6, 1, 1);
      sp.rotateX(ph);
      sp.translate(0, hy + Math.cos(ph) * 0.5, -0.03 + Math.sin(ph) * 0.45);
      put(sp, accent, 0.005);
    }
  if (kind === 'shark') {
    const fin = new THREE.ConeGeometry(0.15, 0.3, 12);
    fin.scale(0.3, 1, 1);
    const fp = fin.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++)
      fp.setZ(i, fp.getZ(i) - (fp.getY(i) + 0.15) * 0.35); // swept back
    fin.computeVertexNormals();
    fin.translate(0, top + 0.6, -0.06);
    put(fin);
    // a row of teeth along the top of the face opening
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.2 + (i / 6) * 0.6);
      const tooth = new THREE.ConeGeometry(0.032, 0.075, 4);
      tooth.rotateX(Math.PI);
      tooth.translate(Math.cos(a) * 0.31, hy - 0.04 + Math.sin(a) * 0.32, 0.27);
      root.add(new THREE.Mesh(tooth, white));
    }
  }
  if (kind === 'frog' || kind === 'dino' || kind === 'dragon')
    for (const s of [1, -1])
      if (kind !== 'frog')
        root.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.03, 10, 8).translate(
              0.2 * s,
              top + 0.36,
              0.3
            ),
            black
          )
        );
};

// ---- garments ----
const sleeve = (
  g: THREE.Group,
  mat: THREE.Material,
  kind: string,
  extraR = 0.03
) => {
  const t: Record<string, number> = {
    cap: 0.12,
    short: 0.28,
    elbow: 0.45,
    '3q': 0.7,
    long: 1.02,
  };
  for (const s of [1, -1] as const) {
    const a = SHOULDER(s)
      .clone()
      .add(new THREE.Vector3(-0.02 * s, 0.06, 0));
    if (kind === 'puff') {
      const p = new THREE.SphereGeometry(0.16, 20, 14);
      p.scale(1, 1.1, 0.95);
      p.translate(SHOULDER(s).x + 0.04 * s, 2.44, 0);
      g.add(inked(p, mat));
      continue;
    }
    if (kind === 'bishop') {
      // balloon sleeve gathered into a tight cuff
      g.add(
        inked(
          limb(a, lerp3(SHOULDER(s), WRIST(s), 1.0), 0, 0, (x) =>
            x > 0.9
              ? 0.072
              : 0.095 + 0.09 * Math.sin(Math.PI * Math.pow(x, 1.7))
          ),
          mat
        )
      );
      continue;
    }
    if (kind === 'kimono') {
      g.add(
        inked(
          limb(
            a,
            lerp3(SHOULDER(s), WRIST(s), 0.92),
            0,
            0,
            (x) => 0.11 + 0.15 * x
          ),
          mat
        )
      );
      continue;
    }
    if (kind === 'bell') {
      g.add(
        inked(
          limb(
            a,
            lerp3(SHOULDER(s), WRIST(s), 1.0),
            0,
            0,
            (x) => 0.1 + 0.08 * x * x
          ),
          mat
        )
      );
      continue;
    }
    const len = t[kind];
    if (!len) continue;
    const b = lerp3(SHOULDER(s), WRIST(s), Math.min(1.02, len));
    const re = 0.068 + extraR * 0.45;
    g.add(inked(limb(a, b, 0.092 + extraR * 0.55, re), mat));
    const ra = 0.092 + extraR * 0.55;
    const rEnd = ra + (re - ra) * 1;
    g.add(
      hemRing(rEnd, b.y, darker(mat), {
        x: b.x,
        z: b.z,
        depth: 1,
        tube: 0.016,
        axis: new THREE.Vector3().subVectors(a, b),
      })
    );
  }
};

const necklineTop = (neck: string): number => {
  switch (neck) {
    case 'turtle':
      return 2.86;
    case 'mock':
      return 2.76;
    case 'crew':
    case 'polo':
    case 'collar':
    case 'henley':
    case 'bow':
    case 'tie':
    case 'bowtie':
    case 'ruff':
      return 2.69;
    case 'v':
    case 'scoop':
    case 'square':
    case 'sweetheart':
    case 'boat':
    case 'sailor':
      return 2.6;
    case 'cami':
    case 'strapless':
    case 'halter':
    case 'offshoulder':
    case 'oneshoulder':
      return 2.46;
    default:
      return 2.66;
  }
};

const torsoShell = (
  bottom: number,
  top: number,
  add: number,
  flare = 0
): THREE.Vector2[] => {
  const pts: THREE.Vector2[] = [];
  const N = 18;
  for (let i = 0; i <= N; i++) {
    const y = bottom + ((top - bottom) * i) / N;
    let r = torsoR(Math.max(1.48, y)) + add;
    if (y < 1.48) r = torsoR(1.48) + add + (1.48 - y) * (0.12 + flare);
    if (y > 2.6) r = Math.max(r, 0.1 + add * 0.6);
    pts.push(V(r, y));
  }
  return pts;
};

const buildTop = (
  ctx: Ctx,
  gm: Garment,
  p: Record<string, string>,
  opts: {
    outer?: boolean;
    len?: string;
    overBottom?: boolean;
    zipped?: boolean;
  } = {}
) => {
  const g = new THREE.Group();
  const extra = [
    p['knit'] ? 'knit' : '',
    p['denim'] ? 'denim' : '',
    p['quilt'] || p['puffer'] ? 'quilt' : '',
    p['texture'] === 'cord' ? 'cord' : '',
  ].join(',');
  const mat = ctx.mat(gm, [8, 4], extra);
  const fit = FIT[p['fit'] ?? 'regular'] ?? 0.035;
  // outerwear always clears the bulkiest top (oversized hoodie + pocket) so nothing pokes through
  const add =
    (opts.outer
      ? Math.max(fit, 0.085) + 0.055
      : Math.max(opts.overBottom ? 0.05 : 0, fit)) +
    (p['puffer'] ? 0.05 * Number(p['puffer'] === '2' ? 2 : 1) : 0);
  const bottom = LEN[opts.len ?? p['len'] ?? 'hip'] ?? 1.62;
  const neck = p['neck'] ?? (opts.outer ? 'open' : 'crew');
  const top = opts.outer ? 2.66 : necklineTop(neck);
  // Jackets are worn open by default so the top underneath stays visible; the player can
  // zip/button them up. Ponchos and capes have no front opening.
  const open = !!opts.outer && !p['cape'] && !opts.zipped;
  const fastened = !opts.outer || !open;
  const pts = torsoShell(bottom, top, add, p['peplum'] ? 0.4 : 0);
  if (p['peplum']) pts.unshift(V(torsoR(1.9) + 0.18, 1.72));
  if (open) {
    const shellMat = mat.clone();
    shellMat.side = THREE.DoubleSide;
    const shell = new THREE.Mesh(
      lathe(pts, { gap: 0.85, depth: 0.74 }),
      shellMat
    );
    g.add(shell);
  } else g.add(inked(lathe(pts, { depth: 0.74 }), mat));
  // statement details share one accent colour: the garment's second colour
  const accent = () =>
    ctx.mat({ ...gm, color: gm.pcolor, pattern: 'solid' }, [1, 1]);
  const zf = (y: number) => (torsoR(y) + add) * 0.74;
  const block =
    p['block'] ?? (p['raglan'] || p['sleevecolor'] ? 'sleeves' : '');
  if (!opts.outer && block) {
    const band = (y0: number, y1: number) =>
      g.add(
        inked(
          lathe(torsoShell(y0, y1, add + 0.007), { depth: 0.74 }),
          accent(),
          0.004
        )
      );
    if (block === 'band') band(2.1, 2.3);
    if (block === 'hem') band(bottom, Math.min(top - 0.1, bottom + 0.22));
    if (block === 'yoke') band(2.34, top);
    if (block === 'stripes') {
      band(2.24, 2.34);
      band(2.04, 2.14);
      if (bottom < 1.84) band(1.84, 1.94);
    }
    if (block === 'half') {
      // harlequin: one side in the second colour
      const half = new THREE.LatheGeometry(
        torsoShell(bottom, top, add + 0.007),
        24,
        0,
        Math.PI
      );
      half.scale(1, 1, 0.74);
      half.computeVertexNormals();
      g.add(inked(half, accent(), 0.004));
    }
  }
  if (p['sheer']) {
    // mesh / sheer fabric: skin and whatever is underneath shows through
    mat.transparent = true;
    mat.opacity = 0.55;
  }
  if (p['ruffle']) {
    // jabot: a cascade of ruffles down the chest
    for (let i = 0; i < 5; i++) {
      const y = 2.56 - i * 0.11;
      const r = new THREE.SphereGeometry(1, 12, 8);
      r.scale(0.085 - i * 0.008, 0.07, 0.03);
      r.translate(i % 2 ? 0.03 : -0.03, y, zf(y) + 0.02);
      g.add(inked(r, mat, 0.004));
    }
  }
  if (p['wrap']) {
    // crossover front: the top layer's edge runs from one shoulder to the opposite hip
    const y1 = Math.max(bottom + 0.06, 1.9);
    g.add(
      inked(
        tubeGeo(
          [
            P3(-0.12, 2.6, zf(2.6) * 0.9),
            P3(0.02, 2.3, zf(2.3) + 0.012),
            P3(0.2, y1, (torsoR(y1) + add) * 0.74 * 0.82 + 0.012),
          ],
          0.016,
          0.016,
          { blunt: true }
        ),
        darker(mat, 0.72),
        0.003
      )
    );
    g.add(
      inked(
        new THREE.SphereGeometry(0.035, 10, 8).translate(
          0.22,
          y1,
          (torsoR(y1) + add) * 0.74 * 0.8 + 0.02
        ),
        darker(mat, 0.72),
        0.003
      )
    );
  }
  if (p['corset']) {
    // boned front with criss-cross lacing
    const lace = new THREE.MeshBasicMaterial({ color: INK });
    const y0 = Math.max(bottom + 0.06, 1.9);
    const n = 4;
    const step = (2.4 - y0) / n;
    for (let i = 0; i < n; i++)
      for (const sgn of [1, -1]) {
        const ya = y0 + i * step,
          yb = ya + step;
        g.add(
          new THREE.Mesh(
            limb(
              P3(0.05 * sgn, yb, zf(yb) + 0.008),
              P3(-0.05 * sgn, ya, zf(ya) + 0.008),
              0.007,
              0.007
            ),
            lace
          )
        );
      }
  }
  if (!opts.outer && p['belly'])
    g.add(decal('belly', col(gm.pcolor), 2.02, 0.46, Math.max(add, 0.05), 0.6));
  if (!opts.outer && p['print'])
    g.add(
      // on a hoodie the print sits a little lower and smaller, under the drawstrings
      neck === 'hood'
        ? decal(
            p['print'],
            col(gm.pcolor),
            Math.max(2.07, bottom + 0.2),
            0.34,
            add
          )
        : decal(
            p['print'],
            col(gm.pcolor),
            Math.max(2.2, bottom + 0.2),
            0.44,
            add
          )
    );
  // straps for cami/halter
  if (neck === 'cami' || neck === 'halter') {
    for (const s of [1, -1]) {
      const strap = limb(
        new THREE.Vector3(0.14 * s, 2.47, 0.14),
        new THREE.Vector3(neck === 'halter' ? 0.05 * s : 0.16 * s, 2.66, 0.02),
        0.012,
        0.012
      );
      g.add(new THREE.Mesh(strap, mat));
    }
  }
  if (neck === 'oneshoulder')
    g.add(
      inked(
        limb(
          new THREE.Vector3(-0.2, 2.45, 0.08),
          new THREE.Vector3(-0.27, 2.62, 0),
          0.06,
          0.05
        ),
        mat
      )
    );
  // collars & hoods
  const collar = opts.outer ? p['collar'] : neck;
  if (p['hoodup']) {
    // the hood is up on the head (built with the head), nothing lies on the shoulders
  } else if (collar === 'hood') {
    // Hood down: a thick collar that wraps the neck and meets in a V on the chest, the empty
    // hood slumped on the upper back, and two drawstrings hanging from the V.
    const hm = twoSided(mat);
    const ring = new THREE.TorusGeometry(0.21, 0.075, 10, 30, Math.PI * 1.5);
    ring.rotateX(Math.PI / 2);
    ring.rotateY(Math.PI * 0.75);
    ring.scale(1.08, 1, 0.9);
    ring.translate(0, 2.67, -0.03);
    g.add(inked(ring, hm));
    const bag = new THREE.SphereGeometry(1, 20, 14);
    bag.scale(0.27, 0.2, 0.15);
    bag.translate(0, 2.52, -(torsoR(2.5) + add) * 0.74 - 0.07);
    g.add(inked(bag, hm));
    const yV = 2.44;
    const edgeX = (y: number) => (torsoR(y) + add) * Math.sin(0.425);
    const edgeZ = (y: number) => (torsoR(y) + add) * Math.cos(0.425) * 0.74;
    if (!open)
      for (const sgn of [1, -1])
        g.add(
          inked(
            tubeGeo(
              [
                P3(0.17 * sgn, 2.68, 0.12),
                P3(0.12 * sgn, 2.58, zf(2.58) * 0.86),
                P3(0.012 * sgn, yV, zf(yV) + 0.03),
              ],
              0.07,
              0.04,
              { blunt: true }
            ),
            hm
          )
        );
    const cord = toon('#f4efe6');
    for (const sgn of [1, -1]) {
      // open zip hoodies carry the strings on the jacket's own front edges
      const y0 = open ? 2.5 : yV + 0.04;
      const len = p['print'] ? 0.16 : sgn > 0 ? 0.3 : 0.25;
      const y1 = y0 - len;
      const at = (y: number) =>
        open
          ? P3((edgeX(y) + 0.035) * sgn, y, edgeZ(y) + 0.03)
          : P3(0.05 * sgn, y, zf(y) + 0.045);
      const a = at(y0),
        bb = at(y1);
      g.add(inked(limb(a, bb, 0.012, 0.012), cord, 0.004));
      const tip = new THREE.CylinderGeometry(0.018, 0.018, 0.05, 8);
      tip.translate(bb.x, bb.y - 0.02, bb.z);
      g.add(inked(tip, cord, 0.004));
    }
  } else if (collar === 'sailor') {
    const am = twoSided(accent());
    for (const sgn of [1, -1]) {
      const lap = softShape(
        [
          [0, 0],
          [0.18, 0.06],
          [0.2, -0.06],
          [0.02, -0.3],
        ],
        0.01
      );
      if (sgn === -1) lap.scale(-1, 1, 1);
      lap.rotateY(0.35 * sgn);
      lap.translate(0.05 * sgn, 2.6, zf(2.4) + 0.02);
      g.add(inked(lap, am, 0.005));
    }
    const flap = new THREE.PlaneGeometry(0.52, 0.3, 12, 4);
    flap.translate(0, 2.47, 0);
    g.add(inked(drape(flap, add, true, 0.016), am, 0.005));
    // neckerchief knot with two tails
    const km = ctx.mat({ ...gm, pattern: 'solid' }, [1, 1], 'dark');
    g.add(
      inked(
        new THREE.SphereGeometry(0.04, 10, 8).translate(0, 2.3, zf(2.3) + 0.04),
        km,
        0.004
      )
    );
    for (const sgn of [1, -1]) {
      const tl = softShape(
        [
          [0, 0],
          [0.05, -0.16],
          [-0.03, -0.18],
        ],
        0.008
      );
      tl.rotateZ(0.25 * sgn);
      tl.translate(0.012 * sgn, 2.29, zf(2.2) + 0.035);
      g.add(inked(tl, km, 0.004));
    }
  } else if (collar === 'ruff') {
    // pleated clown / pierrot ruff
    const ruff = new THREE.TorusGeometry(0.2, 0.075, 8, 72);
    ruff.rotateX(Math.PI / 2);
    const rp = ruff.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < rp.count; i++) {
      const x = rp.getX(i),
        z = rp.getZ(i);
      const out = Math.max(0, (Math.hypot(x, z) - 0.13) / 0.145);
      rp.setY(
        i,
        rp.getY(i) * 0.6 + 0.045 * out * Math.sin(Math.atan2(x, z) * 16)
      );
    }
    ruff.computeVertexNormals();
    ruff.scale(1.05, 1, 0.92);
    ruff.translate(0, 2.68, 0);
    g.add(inked(ruff, accent(), 0.006));
  } else if (
    collar === 'collar' ||
    collar === 'polo' ||
    collar === 'point' ||
    collar === 'tie' ||
    collar === 'bowtie'
  ) {
    if (collar === 'tie') {
      const tie = tieShape(2.64, 0.62, 0.085);
      g.add(inked(drape(tie, add, false, 0.016), twoSided(accent()), 0.004));
    }
    if (collar === 'bowtie') {
      const am = accent();
      for (const sgn of [1, -1]) {
        const wing = new THREE.ConeGeometry(0.085, 0.15, 4);
        wing.scale(1, 1, 0.45);
        wing.rotateZ((Math.PI / 2) * sgn);
        wing.translate(0.075 * sgn, 2.6, zf(2.55) + 0.05);
        g.add(inked(wing, am, 0.004));
      }
      g.add(
        inked(
          new THREE.SphereGeometry(0.026, 8, 6).translate(
            0,
            2.6,
            zf(2.55) + 0.06
          ),
          am,
          0.003
        )
      );
    }
    // shirt collar: two soft pointed flaps resting on the collarbone
    for (const sgn of [1, -1]) {
      const flap = softShape([
        [0, 0],
        [0.15, 0.02],
        [0.12, -0.1],
        [0.03, -0.12],
      ]);
      flap.rotateY(sgn === 1 ? -0.5 : Math.PI + 0.5);
      flap.rotateX(-0.55);
      flap.translate(0.03 * sgn, 2.69, 0.1 + add * 0.4);
      g.add(inked(flap, mat, 0.005));
    }
  } else if (
    collar === 'notch' ||
    collar === 'peak' ||
    collar === 'wide' ||
    collar === 'shawl' ||
    collar === 'biker'
  ) {
    // lapels lying on the chest, either side of the opening
    const wide =
      collar === 'wide' || collar === 'peak' || collar === 'shawl' ? 0.05 : 0;
    for (const sgn of [1, -1]) {
      const lap = softShape(
        [
          [0, 0],
          [0.1 + wide, 0.04],
          [0.14 + wide, -0.06],
          [0.02, -0.42],
        ],
        0.01
      );
      if (sgn === -1) lap.scale(-1, 1, 1);
      lap.rotateY(0.35 * sgn);
      lap.translate(0.06 * sgn, 2.62, (torsoR(2.4) + add) * 0.74 + 0.02);
      g.add(inked(lap, darker(mat, 0.92), 0.005));
    }
  } else if (
    collar === 'turtle' ||
    collar === 'mock' ||
    collar === 'stand' ||
    collar === 'rib' ||
    collar === 'balmacaan'
  ) {
    const h = collar === 'turtle' ? 0.22 : 0.12;
    g.add(
      inked(
        limb(
          new THREE.Vector3(0, 2.66 + h, -0.01),
          new THREE.Vector3(0, 2.64, 0),
          0.105 + add * 0.3,
          0.12 + add * 0.3
        ),
        mat
      )
    );
  } else if (collar === 'bow') {
    const bow = new THREE.TorusKnotGeometry(0.04, 0.015, 30, 6);
    bow.translate(0, 2.62, 0.2);
    g.add(new THREE.Mesh(bow, mat));
  } else if (collar === 'fur' || collar === 'wide-fur') {
    const fur = new THREE.TorusGeometry(0.2, 0.07, 10, 24);
    fur.rotateX(Math.PI / 2.2);
    fur.translate(0, 2.64, 0);
    g.add(inked(fur, toon('#efe6d6')));
  }
  sleeve(
    g,
    block === 'sleeves'
      ? ctx.mat({ ...gm, color: gm.pcolor, pattern: 'solid' }, [8, 4], extra)
      : mat,
    p['sleeve'] ?? (opts.outer ? 'long' : 'short'),
    add
  );
  if (p['shoulder'] === 'spike') {
    const steel = toon('#c9c9c9', null, [1, 1], true);
    for (const s of [1, -1] as const)
      for (let i = 0; i < 3; i++) {
        const sp = new THREE.ConeGeometry(0.05, 0.2, 8);
        sp.rotateZ(-0.5 * s);
        sp.translate(
          SHOULDER(s).x + (0.12 + add * 0.5) * s,
          SHOULDER(s).y + 0.14 + add * 0.5,
          (i - 1) * 0.1
        );
        g.add(inked(sp, steel, 0.004));
      }
  }
  if (p['shoulder'] === 'epaulet') {
    const gold = toon('#f4c542', null, [1, 1], true);
    for (const s of [1, -1] as const) {
      const pad = new THREE.CylinderGeometry(0.15, 0.16, 0.045, 20);
      pad.scale(1, 1, 0.85);
      pad.rotateZ(-0.35 * s);
      pad.translate(SHOULDER(s).x + 0.07 * s, SHOULDER(s).y + 0.075 + add, 0);
      g.add(inked(pad, gold, 0.005));
      for (let i = 0; i < 7; i++) {
        const a = (i / 6 - 0.5) * 2.4;
        const fr = new THREE.CylinderGeometry(0.016, 0.016, 0.11, 5);
        fr.translate(
          SHOULDER(s).x + (0.1 + Math.cos(a) * 0.13) * s,
          SHOULDER(s).y + 0.0 + add,
          Math.sin(a) * 0.12
        );
        g.add(new THREE.Mesh(fr, gold));
      }
    }
  }
  if (p['fringe']) {
    // western fringe: a row of strips along the hem and under each sleeve
    const hr = p['cape'] ? 0.62 : torsoR(Math.max(1.48, bottom)) + add;
    const hy = p['cape'] ? Math.max(1.4, bottom) : bottom;
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2;
      if (open && Math.abs(Math.sin(a / 2)) < 0.2) continue;
      const st = new THREE.ConeGeometry(0.02, 0.15, 4);
      st.rotateX(Math.PI);
      st.translate(
        Math.sin(a) * hr,
        hy - 0.06,
        Math.cos(a) * hr * (p['cape'] ? 0.7 : 0.74)
      );
      g.add(new THREE.Mesh(st, mat));
    }
    if (!p['cape'])
      for (const s of [1, -1] as const)
        for (let i = 1; i < 8; i++) {
          const at = lerp3(SHOULDER(s), WRIST(s), i / 8.5);
          const st = new THREE.ConeGeometry(0.018, 0.13, 4);
          st.rotateX(Math.PI);
          st.translate(at.x + 0.02 * s, at.y - 0.13, at.z - 0.02);
          g.add(new THREE.Mesh(st, mat));
        }
  }
  if (p['tails']) {
    // tailcoat: two long tails down the back
    const tm = twoSided(mat);
    for (const sgn of [1, -1]) {
      const tl = softShape(
        [
          [0.01, 0],
          [0.2, 0],
          [0.17, -0.5],
          [0.05, -0.78],
        ],
        0.012
      );
      if (sgn === -1) tl.scale(-1, 1, 1);
      tl.translate(0, bottom + 0.06, 0);
      g.add(inked(drape(tl, add, true, 0.014), tm, 0.006));
    }
  }
  if (!p['peplum'] && neck !== 'strapless') {
    const hr =
      torsoR(Math.max(1.48, bottom)) +
      add +
      (bottom < 1.48 ? (1.48 - bottom) * 0.12 : 0);
    void hr;
  }
  if (p['cape']) {
    const cape = lathe(
      [
        V(0.62, Math.max(p['cape'] === 'long' ? 0.9 : 1.4, bottom)),
        V(0.5, 2.3),
        V(0.16, 2.66),
      ],
      { depth: 0.7 }
    );
    g.add(inked(cape, mat));
  }
  // details
  const detailMat = new THREE.MeshBasicMaterial({ color: INK });
  if (
    fastened &&
    (p['buttons'] ||
      p['close'] === 'single' ||
      p['close'] === 'button' ||
      p['neck'] === 'henley')
  ) {
    const n = p['neck'] === 'henley' ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const y = 2.5 - i * ((2.5 - Math.max(bottom, 1.7)) / n);
      const b = new THREE.SphereGeometry(0.014, 8, 6);
      b.translate(0, y, (torsoR(y) + add) * 0.74 + 0.01);
      g.add(new THREE.Mesh(b, detailMat));
    }
  }
  if (fastened && p['close'] === 'double') {
    for (let i = 0; i < 3; i++)
      for (const s of [1, -1]) {
        const y = 2.25 - i * 0.18;
        const b = new THREE.SphereGeometry(0.018, 8, 6);
        b.translate(0.08 * s, y, (torsoR(y) + add) * 0.74 + 0.005);
        g.add(new THREE.Mesh(b, detailMat));
      }
  }
  if (fastened && (p['close'] === 'zip' || p['zip'])) {
    const z = new THREE.BoxGeometry(0.012, 2.6 - Math.max(bottom, 1.5), 0.01);
    z.translate(
      0,
      (2.6 + Math.max(bottom, 1.5)) / 2,
      (torsoR(2.1) + add) * 0.74 + 0.01
    );
    g.add(new THREE.Mesh(z, detailMat));
  }
  if (p['belt']) {
    // belt hugs the garment surface instead of floating as a ring
    const b = lathe(torsoShell(1.91, 1.99, add + 0.014), { depth: 0.74 });
    g.add(
      inked(
        b,
        ctx.mat({ ...gm, pattern: 'solid', color: gm.color }, [1, 1], 'dark')
      )
    );
  }
  if (p['pocket'] === 'kangaroo') {
    // pouch pocket lying on the belly, with slanted hand openings; a jacket worn open has
    // one half on each side instead of a pouch bridging the gap
    const py = Math.max(bottom, 1.6) + 0.15;
    const pm = darker(mat, 0.9);
    const patch = (x0: number, x1: number) => {
      const geo = new THREE.PlaneGeometry(1, 1, 10, 4);
      const pos = geo.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) + 0.5,
          v = pos.getY(i) + 0.5;
        // top edge is narrower than the bottom: the slanted sides are the openings
        const k = 1 - 0.22 * v;
        const x = x0 + (x1 - x0) * u;
        pos.setXYZ(i, x * (Math.abs(x) > 0.1 ? k : 1), py - 0.09 + 0.18 * v, 0);
      }
      g.add(inked(drape(geo, add, false, 0.012), twoSided(pm), 0.005));
    };
    if (open) {
      patch(0.21, 0.36);
      patch(-0.36, -0.21);
    } else patch(-0.2, 0.2);
  }
  if (p['rib'] === 'hem' || p['rib'] === 'all') {
    g.add(
      inked(
        lathe(torsoShell(bottom - 0.01, bottom + 0.07, add + 0.008), {
          depth: 0.74,
        }),
        ctx.mat(gm, [24, 1], 'knit')
      )
    );
  }
  if (p['fur'] === 'all') g.scale.set(1.04, 1, 1.06);
  ctx.root.add(g);
};

const legProfile =
  (leg: string, top: number, bottom: number) => (t: number) => {
    // t: 0 at hip, 1 at hem
    const thigh = 0.165;
    switch (leg) {
      case 'skinny':
      case 'skin':
        return 0.146 - 0.06 * t + 0.012 * Math.sin(t * Math.PI);
      case 'wide':
        return thigh + 0.08 * t;
      case 'flare':
        return t < 0.6 ? 0.15 - 0.05 * t : 0.12 + (t - 0.6) * 0.4;
      case 'bootcut':
        return t < 0.6 ? 0.16 - 0.06 * t : 0.124 + (t - 0.6) * 0.15;
      case 'barrel':
        return 0.15 + 0.06 * Math.sin(Math.PI * t) - 0.04 * t;
      case 'baggy':
        return 0.2 + 0.01 * t;
      case 'tapered':
      case 'slim':
        return thigh - 0.07 * t;
      case 'jogger':
        return t > 0.92 ? 0.08 : thigh - 0.05 * t;
      case 'harem':
        return t > 0.93
          ? 0.085
          : 0.17 + 0.13 * Math.sin(Math.PI * Math.pow(t, 0.8));
      case 'bell':
        return t < 0.5
          ? thigh - 0.08 * t
          : 0.125 + Math.pow(t - 0.5, 1.4) * 0.8;
      case 'relaxed':
        return 0.18 - 0.02 * t;
      default:
        void top;
        void bottom;
        return thigh - 0.02 * t;
    }
  };

const buildPants = (
  ctx: Ctx,
  gm: Garment,
  p: Record<string, string>,
  cap = 9
) => {
  const g = new THREE.Group();
  const extra = [
    p['denim'] ? 'denim' : '',
    p['knit'] ? 'knit' : '',
    p['texture'] === 'cord' ? 'cord' : '',
  ].join(',');
  // shorts are a fraction of the leg, so their pattern repeats fewer times down the length
  const mat = ctx.mat(
    gm,
    [4, (LEN[p['len'] ?? 'full'] ?? 0.05) > 0.8 ? 3 : 8],
    extra
  );
  const rise = Math.max(
    1.5,
    Math.min(
      cap,
      p['rise'] === 'low' ? 1.72 : p['rise'] === 'high' ? 2.0 : 1.88
    )
  );
  const len = p['len'] ?? 'full';
  const hemY = LEN[len] ?? 0.05;
  // seat
  g.add(
    inked(
      lathe(torsoShell(1.42, rise, p['leg'] === 'skin' ? 0.012 : 0.03), {
        depth: 0.74,
      }),
      // the seat is a short wide band: its own repeat keeps motifs the same size as on the legs
      ctx.mat(gm, [8, 3], extra)
    )
  );
  const leg = p['leg'] ?? 'straight';
  for (const s of [1, -1] as const) {
    const a = HIP(s)
      .clone()
      .add(new THREE.Vector3(0.01 * s, 0.02, 0));
    const t = (Y.crotch - hemY) / (Y.crotch - Y.ankle);
    const b = lerp3(HIP(s), ANKLE(s), Math.min(1.02, t));
    b.y = hemY;
    const prof = legProfile(leg, a.y, b.y);
    g.add(
      inked(
        limb(a, b, 0, 0, (u) => prof(u * Math.min(1, t))),
        mat
      )
    );
    if (leg !== 'jogger' && leg !== 'harem')
      g.add(
        hemRing(prof(Math.min(1, t)) + 0.004, b.y + 0.012, darker(mat), {
          x: b.x,
          z: b.z,
          depth: 1,
          tube: 0.016,
        })
      );
    else
      g.add(
        hemRing(0.085, b.y + 0.03, darker(mat, 0.9), {
          x: b.x,
          z: b.z,
          depth: 1,
          tube: 0.03,
        })
      );
    if (p['ripped']) {
      // slashes across the knee
      const kt = (Y.crotch - 0.86) / (Y.crotch - Y.ankle);
      const kx = lerp3(HIP(s), ANKLE(s), kt);
      for (let i = 0; i < 3; i++) {
        const sl = new THREE.SphereGeometry(1, 10, 6);
        sl.scale(0.07 - i * 0.012, 0.014, 0.02);
        sl.translate(
          kx.x + (i - 1) * 0.012 * s,
          0.92 - i * 0.07,
          prof(kt) + 0.006
        );
        g.add(new THREE.Mesh(sl, toon('#f4efe6')));
      }
    }
    if (p['cuff'] && leg !== 'jogger' && leg !== 'harem')
      g.add(
        hemRing(
          prof(Math.min(1, t)) + 0.012,
          b.y + 0.05,
          toon(
            new THREE.Color(col(gm.color))
              .lerp(new THREE.Color('#ffffff'), 0.45)
              .getStyle()
          ),
          {
            x: b.x,
            z: b.z,
            depth: 1,
            tube: 0.045,
          }
        )
      );
    if (p['patch']) {
      // knee patches in the second colour
      const kp = new THREE.SphereGeometry(0.075, 12, 10);
      kp.scale(1, 1.25, 0.35);
      const kt = (Y.crotch - 0.82) / (Y.crotch - Y.ankle);
      const kx = lerp3(HIP(s), ANKLE(s), kt);
      kp.translate(kx.x, 0.82, prof(kt) + 0.005);
      g.add(
        inked(
          kp,
          ctx.mat({ ...gm, color: gm.pcolor, pattern: 'solid' }, [1, 1]),
          0.004
        )
      );
    }
    if (p['pocket'] === 'cargo') {
      const pk = new THREE.BoxGeometry(0.03, 0.18, 0.14);
      const y = 1.1;
      pk.translate(HIP(s).x + 0.19 * s, y, 0.02);
      g.add(inked(pk, mat, 0.006));
    }
    if (p['sidestripe']) {
      const st = new THREE.BoxGeometry(0.02, a.y - b.y, 0.03);
      st.translate((HIP(s).x + ANKLE(s).x) / 2 + 0.16 * s, (a.y + b.y) / 2, 0);
      g.add(new THREE.Mesh(st, toon('#f4efe6')));
    }
  }
  if (p['suspenders']) {
    const sm = ctx.mat({ ...gm, color: gm.pcolor, pattern: 'solid' }, [1, 1]);
    for (const s of [1, -1]) {
      g.add(
        inked(
          tubeGeo(
            [
              P3(0.13 * s, rise - 0.02, torsoR(rise) * 0.74 + 0.07),
              P3(0.15 * s, 2.3, torsoR(2.36) * 0.74 + 0.11),
              P3(0.17 * s, 2.66, 0.02),
              P3(0.15 * s, 2.3, -torsoR(2.36) * 0.74 - 0.11),
              P3(0.1 * s, rise - 0.02, -torsoR(rise) * 0.74 - 0.07),
            ],
            0.026,
            0.026,
            { blunt: true, flat: 0.5 }
          ),
          sm,
          0.004
        )
      );
    }
  }
  if (p['drawstring']) {
    const d = new THREE.BoxGeometry(0.01, 0.14, 0.01);
    d.translate(0.03, rise - 0.1, torsoR(rise) * 0.74 + 0.03);
    g.add(new THREE.Mesh(d, toon('#f4efe6')));
  }
  ctx.root.add(g);
};

const skirtProfile = (
  shape: string,
  top: number,
  hem: number
): THREE.Vector2[] => {
  const pts: THREE.Vector2[] = [];
  const N = 20;
  const hipR = 0.36;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = top - (top - hem) * t;
    let r: number;
    const base = Math.max(
      torsoR(Math.max(1.48, Math.min(y, top))) + 0.03,
      y < 1.55 ? hipR : 0
    );
    switch (shape) {
      case 'pencil':
        r = y > 1.6 ? base : hipR - (1.6 - y) * 0.1;
        break;
      case 'slip':
        r = y > 1.6 ? base : hipR + (1.6 - y) * 0.08;
        break;
      case 'aline':
        r = y > 1.7 ? base : hipR + (1.7 - y) * 0.32;
        break;
      case 'ball':
        r = y > 1.85 ? base : 0.3 + Math.sqrt(Math.max(0, 1.85 - y)) * 0.3;
        break;
      case 'mermaid':
        r =
          y > 0.8
            ? y > 1.6
              ? base
              : hipR - (1.6 - y) * 0.12
            : 0.27 + (0.8 - y) * 0.6;
        break;
      case 'tiered': {
        const tier = Math.floor(t * 3);
        r =
          (y > 1.7 ? base : hipR + (1.7 - y) * 0.22) +
          ((t * 3) % 1) * 0.06 +
          tier * 0.01;
        break;
      }
      case 'bubble':
        r =
          y > 1.7
            ? base
            : hipR + Math.sin(((1.7 - y) / (1.7 - hem)) * Math.PI) * 0.12;
        if (t > 0.95) r -= 0.08;
        break;
      default:
        r = y > 1.6 ? base : hipR + (1.6 - y) * 0.04;
    }
    pts.push(V(r, y));
  }
  pts.reverse();
  return pts;
};

const buildSkirt = (
  ctx: Ctx,
  gm: Garment,
  p: Record<string, string>,
  top = 1.98
) => {
  const extra = [p['denim'] ? 'denim' : '', p['knit'] ? 'knit' : ''].join(',');
  const mat = ctx.mat(gm, [8, 4], extra);
  const hem = LEN[p['len'] ?? 'mini'] ?? 1.3;
  const pts = skirtProfile(p['shape'] ?? 'straight', top, hem);
  const shiny = p['sheen'] === '1' || p['sheen'] === 'leather';
  const m = shiny ? toon(col(gm.color), null, [1, 1], true) : mat;
  if (p['shape'] === 'tutu') {
    // stiff stacked net layers standing straight out from the waist
    const tm = twoSided(m);
    const r0 = torsoR(Math.min(top, 1.98)) + 0.03;
    for (let k = 0; k < 3; k++) {
      const rOut = 0.7 - k * 0.07;
      const yOut = top - 0.3 + k * 0.055;
      const geo = lathe(
        [
          V(rOut, yOut),
          V(rOut * 0.72, yOut + 0.1 - k * 0.01),
          V(r0, top - 0.03),
        ],
        { depth: 0.86, segs: 96 }
      );
      const gp = geo.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < gp.count; i++) {
        const out = Math.max(
          0,
          (Math.hypot(gp.getX(i), gp.getZ(i) / 0.86) - r0) / (rOut - r0)
        );
        const a = Math.atan2(gp.getX(i), gp.getZ(i));
        gp.setY(i, gp.getY(i) + 0.04 * out * Math.sin(a * 20 + k * 1.3));
      }
      geo.computeVertexNormals();
      ctx.root.add(inked(geo, tm, 0.006));
    }
    ctx.root.add(
      inked(
        lathe(torsoShell(top - 0.07, top, 0.036), { depth: 0.74 }),
        darker(m, 0.9),
        0.004
      )
    );
    return;
  }
  if (p['hem'] === 'zig' || p['hem'] === 'scallop' || p['hem'] === 'grass') {
    const geo = lathe(pts, { depth: 0.8, segs: 96 });
    const gp = geo.attributes['position'] as THREE.BufferAttribute;
    const n = p['hem'] === 'grass' ? 22 : 9;
    for (let i = 0; i < gp.count; i++) {
      const y = gp.getY(i);
      if (y > hem + (top - hem) * 0.12) continue;
      const a = Math.atan2(gp.getX(i), gp.getZ(i));
      const w = ((((a * n) / (Math.PI * 2)) % 1) + 1) % 1;
      const k =
        p['hem'] === 'scallop'
          ? Math.sin(Math.PI * w)
          : 1 - Math.abs(w * 2 - 1);
      gp.setY(
        i,
        y -
          (p['hem'] === 'grass' ? 0.16 : 0.1) *
            k *
            (1 - (y - hem) / ((top - hem) * 0.12))
      );
    }
    geo.computeVertexNormals();
    ctx.root.add(inked(geo, twoSided(m)));
    return;
  }
  ctx.root.add(
    inked(
      lathe(pts, {
        depth: 0.8,
        pleats: p['pleats'] === 'all' ? 28 : 0,
        gap: p['slit'] === 'front' ? 0.15 : 0,
      }),
      m
    )
  );
  const first = pts[pts.length - 1]!;
  void first;
};

const buildDress = (
  ctx: Ctx,
  gm: Garment,
  p: Record<string, string>,
  base: string
) => {
  const bodice = p['bodice'] ?? 'crew';
  const neckMap: Record<string, string> = {
    tee: 'crew',
    crew: 'crew',
    v: 'v',
    square: 'square',
    cami: 'cami',
    shirt: 'collar',
    wrap: 'v',
    halter: 'halter',
    offshoulder: 'offshoulder',
    oneshoulder: 'oneshoulder',
    strapless: 'strapless',
    shirred: 'square',
    turtle: 'turtle',
    hood: 'hood',
    polo: 'polo',
    scoop: 'scoop',
    sweetheart: 'sweetheart',
    cowl: 'scoop',
    corset: 'sweetheart',
    blazer: 'collar',
    trench: 'collar',
    pinafore: 'square',
    bib: 'square',
    collar: 'collar',
  };
  const waist = p['waist'] === 'empire' ? 2.2 : 1.95;
  if (base === 'set') {
    // co-ord sets: map to a top + bottom pair
    const top = p['top'] ?? '';
    const bot = p['bottom'] ?? '';
    if (top.includes('blazer') || top.includes('jacket')) {
      buildTop(
        ctx,
        gm,
        { len: 'hip', fit: 'regular', sleeve: 'long', neck: 'crew' },
        {}
      );
      buildTop(
        ctx,
        gm,
        {
          len: 'hip',
          collar: top.includes('blazer') ? 'notch' : 'stand',
          close: top.includes('track') ? 'zip' : 'single',
          sidestripe: top.includes('track') ? '1' : '',
        },
        { outer: true }
      );
    } else {
      buildTop(ctx, gm, {
        len: top.includes('crop') ? 'crop' : 'hip',
        sleeve: 'long',
        neck: top.includes('shirt') ? 'collar' : 'crew',
        knit: top.includes('knit') ? '1' : '',
        buttons: top.includes('shirt') ? '1' : '',
      });
    }
    if (bot.includes('skirt'))
      buildSkirt(ctx, gm, {
        shape: 'pencil',
        len: 'midi',
        knit: bot.includes('knit') ? '1' : '',
      });
    else
      buildPants(ctx, gm, {
        rise: 'high',
        leg: bot.includes('wide') ? 'wide' : 'straight',
        len: 'full',
        sidestripe: bot.includes('track') ? '1' : '',
      });
    return;
  }
  if (p['undertee'])
    buildTop(
      ctx,
      { ...gm, color: 17, pattern: 'solid' },
      { len: 'hip', sleeve: 'short', neck: 'crew' }
    );
  const bodiceP: Record<string, string> = {
    len: 'waist',
    fit: bodice === 'tee' || bodice === 'hood' ? 'relaxed' : 'slim',
    neck: neckMap[bodice] ?? 'crew',
    sleeve: p['sleeve'] ?? (bodice === 'tee' ? 'short' : 'none'),
    knit: p['knit'] ?? '',
    denim: p['denim'] ?? '',
    buttons:
      bodice === 'shirt' || bodice === 'blazer' || bodice === 'trench'
        ? '1'
        : '',
    belt: p['belt'] ?? '',
  };
  for (const k of [
    'print',
    'block',
    'belly',
    'hoodup',
    'shoulder',
    'fringe',
    'tails',
  ])
    if (p[k]) bodiceP[k] = p[k]!;
  if (p['neck']) bodiceP['neck'] = p['neck']!;
  if (p['tail'])
    addTail(
      ctx.root,
      p['tail'],
      ctx.mat(gm, [2, 2]),
      toon(p['tail'] === 'bunny' ? '#f4efe6' : col(gm.pcolor))
    );
  if (bodice === 'bib') {
    const bib = new THREE.BoxGeometry(0.34, 0.36, 0.03);
    bib.translate(0, 2.1, torsoR(2.1) * 0.74 + 0.04);
    ctx.root.add(inked(bib, ctx.mat(gm, [2, 2], p['denim'] ? 'denim' : '')));
    for (const s of [1, -1])
      ctx.root.add(
        new THREE.Mesh(
          limb(
            new THREE.Vector3(0.14 * s, 2.28, 0.2),
            new THREE.Vector3(0.16 * s, 2.62, -0.05),
            0.02,
            0.02
          ),
          ctx.mat(gm, [1, 1])
        )
      );
  } else {
    buildTop(ctx, gm, { ...bodiceP, len: waist > 2 ? 'bust' : 'waist' });
  }
  if (p['apron']) {
    // pinafore apron over the skirt front, in the second colour
    const am = twoSided(
      ctx.mat({ ...gm, color: gm.pcolor, pattern: 'solid' }, [1, 1])
    );
    const hemA = (LEN[p['len'] ?? 'knee'] ?? 0.86) + 0.1;
    const sp = skirtProfile(p['skirt'] ?? 'aline', waist + 0.03, hemA).map(
      (v) => V(v.x + 0.02, v.y)
    );
    const ap = new THREE.LatheGeometry(sp, 14, -0.62, 1.24);
    ap.scale(1, 1, 0.8);
    ap.computeVertexNormals();
    ctx.root.add(inked(ap, am, 0.005));
    const bib = new THREE.PlaneGeometry(0.3, 0.3, 8, 6);
    bib.translate(0, waist + 0.2, 0);
    ctx.root.add(inked(drape(bib, 0.05, false, 0.014), am, 0.005));
    ctx.root.add(
      inked(
        lathe(torsoShell(waist - 0.02, waist + 0.06, 0.06), { depth: 0.74 }),
        am,
        0.004
      )
    );
  }
  if (base === 'jumpsuit') {
    buildPants(ctx, gm, {
      suspenders: p['suspenders'] ?? '',
      patch: p['patch'] ?? '',
      rise: 'high',
      leg: p['leg'] ?? 'straight',
      len: p['len'] ?? 'full',
      denim: p['denim'] ?? '',
    });
    return;
  }
  const shape = p['skirt'] === 'ball' ? 'ball' : (p['skirt'] ?? 'aline');
  buildSkirt(
    ctx,
    gm,
    {
      shape,
      hem: p['hem'] ?? '',
      len: p['len'] ?? 'knee',
      pleats: p['pleats'] ?? '',
      sheen: p['sheen'] ?? '',
      knit: p['knit'] ?? '',
      denim: p['denim'] ?? '',
    },
    waist + 0.03
  );
};

const buildShoes = (ctx: Ctx, gm: Garment, p: Record<string, string>) => {
  const c = col(gm.color);
  const m = toon(c, null, [1, 1], p['sheen'] === '1');
  const sole = toon(
    p['type'] === 'sneaker' || p['type'] === 'runner' || p['type'] === 'trainer'
      ? '#f4efe6'
      : '#2b211c'
  );
  const type = p['type'] ?? 'sneaker';
  const soleH =
    p['sole'] === 'platform'
      ? 0.12
      : p['sole'] === 'chunky' || p['sole'] === 'lug'
        ? 0.07
        : 0.035;
  const heel =
    p['heel'] === 'high' || p['heel'] === 'stiletto'
      ? 0.16
      : p['heel'] === 'mid' ||
          p['heel'] === 'block' ||
          p['heel'] === 'cuban' ||
          p['heel'] === 'wedge'
        ? 0.1
        : p['heel'] === 'kitten' || p['heel'] === 'low'
          ? 0.06
          : 0;
  for (const s of [1, -1] as const) {
    const x = ANKLE(s).x;
    const g = new THREE.Group();
    const foot = new THREE.SphereGeometry(0.1, 18, 12);
    const toe = p['toe'] === 'point' || type === 'pump' ? 2.1 : 1.9;
    foot.scale(
      0.85,
      type === 'sneaker' || type === 'runner' || type === 'boot' ? 0.62 : 0.42,
      toe
    );
    foot.translate(x, 0.07 + soleH + heel * 0.4, 0.07);
    if (heel > 0) foot.rotateX(0);
    if (type === 'sandal' || type === 'slide' || type === 'flipflop') {
      const st = new THREE.TorusGeometry(0.085, 0.018, 6, 16, Math.PI);
      st.scale(1, 0.8, 1);
      st.translate(x, 0.07 + soleH, 0.08);
      g.add(inked(st, m, 0.005));
      if (p['straps'] === 'many' || p['straps'] === 'velcro') {
        const st2 = st.clone();
        st2.translate(0, 0.03, -0.08);
        g.add(inked(st2, m, 0.005));
      }
    } else {
      g.add(inked(foot, m));
    }
    const sl = new THREE.CylinderGeometry(1, 1, 1, 28);
    sl.scale(0.092, soleH, 0.2);
    sl.translate(x, soleH / 2 + heel, 0.08);
    g.add(inked(sl, sole, 0.006));
    if (heel > 0) {
      const w =
        p['heel'] === 'stiletto' || p['heel'] === 'kitten'
          ? 0.018
          : p['heel'] === 'wedge'
            ? 0.08
            : 0.04;
      const h = new THREE.CylinderGeometry(w, w * 0.8, heel, 10);
      h.translate(x, heel / 2, -0.07);
      g.add(inked(h, sole, 0.006));
    }
    if (type === 'boot') {
      const top =
        p['height'] === 'thigh'
          ? 1.4
          : p['height'] === 'knee'
            ? 0.85
            : p['height'] === 'mid'
              ? 0.55
              : 0.28;
      const a = new THREE.Vector3(
        ANKLE(s).x + (0.155 - 0.14) * s * (top / 1.4),
        top,
        0
      );
      const b = new THREE.Vector3(x, 0.08 + soleH + heel * 0.5, 0);
      g.add(
        inked(
          limb(
            a,
            b,
            0.09,
            0.075,
            (t) =>
              0.095 -
              0.015 * t +
              (p['fur'] ? 0.04 : 0) +
              (top > 1 ? (1 - t) * 0.05 : 0)
          ),
          m
        )
      );
    }
    if (p['height'] === 'high' && type === 'sneaker') {
      g.add(
        inked(
          limb(
            new THREE.Vector3(x, 0.3, 0),
            new THREE.Vector3(x, 0.1, 0.0),
            0.08,
            0.08
          ),
          m
        )
      );
    }
    if (p['anklestrap'] || type === 'maryjane' || type === 'slingback') {
      const st = new THREE.TorusGeometry(0.075, 0.012, 6, 18);
      st.rotateX(Math.PI / 2);
      st.translate(
        x,
        type === 'maryjane' ? 0.12 : 0.16,
        type === 'maryjane' ? 0.05 : 0
      );
      g.add(new THREE.Mesh(st, m));
    }
    const fy = 0.07 + soleH + heel * 0.4;
    // toe decorations are built at foot scale, then enlarged so they read at chibi size
    const xg = new THREE.Group();
    if (p['ears']) {
      // animal slippers: ears, eyes and a nose on each toe
      for (const e of [1, -1]) {
        if (p['ears'] === 'bunny')
          xg.add(
            inked(
              limb(
                P3(x + 0.06 * e, fy + 0.3, 0.08),
                P3(x + 0.04 * e, fy + 0.03, 0.13),
                0,
                0,
                (u) => 0.012 + 0.034 * Math.sin(Math.PI * Math.pow(1 - u, 0.8))
              ),
              m,
              0.005
            )
          );
        else {
          const ear =
            p['ears'] === 'bear'
              ? new THREE.SphereGeometry(0.035, 10, 8)
              : new THREE.ConeGeometry(0.035, 0.08, 8);
          ear.translate(x + 0.05 * e, fy + 0.075, 0.14);
          xg.add(inked(ear, m, 0.004));
        }
        xg.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.014, 8, 6).translate(
              x + 0.035 * e,
              fy + 0.03,
              0.235
            ),
            new THREE.MeshBasicMaterial({ color: INK })
          )
        );
      }
      xg.add(
        new THREE.Mesh(
          new THREE.SphereGeometry(0.014, 8, 6).translate(x, fy + 0.005, 0.257),
          toon('#e8608f')
        )
      );
    }
    if (p['wings']) {
      const wg = softShape(
        [
          [0, 0],
          [0.19, 0.12],
          [0.14, 0.035],
          [0.17, -0.01],
          [0.11, -0.03],
          [0.12, -0.075],
          [0, -0.06],
        ],
        0.012
      );
      wg.rotateY(Math.PI / 2);
      wg.translate(x + 0.1 * s, 0.2 + soleH, -0.02);
      xg.add(inked(wg, twoSided(toon('#f4efe6')), 0.005));
    }
    if (p['toe'] === 'curl') {
      xg.add(
        inked(
          tubeGeo(
            [
              P3(x, fy, 0.18),
              P3(x, fy + 0.02, 0.33),
              P3(x, fy + 0.15, 0.39),
              P3(x, fy + 0.22, 0.3),
            ],
            0.055,
            0.014
          ),
          m,
          0.005
        )
      );
      xg.add(
        inked(
          new THREE.SphereGeometry(0.03, 10, 8).translate(x, fy + 0.21, 0.28),
          toon('#f4c542', null, [1, 1], true),
          0.004
        )
      );
    }
    if (p['pom'])
      xg.add(
        inked(
          new THREE.SphereGeometry(0.06, 12, 10).translate(x, fy + 0.07, 0.2),
          toon('#f4efe6'),
          0.005
        )
      );
    const seen = new Set<THREE.BufferGeometry>();
    xg.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || seen.has(o.geometry)) return;
      seen.add(o.geometry);
      o.geometry
        .translate(-x, -fy, -0.12)
        .scale(1.7, 1.7, 1.7)
        .translate(x, fy, 0.12);
    });
    g.add(xg);
    ctx.root.add(g);
  }
};

const buildAcc = (
  ctx: Ctx,
  gm: Garment,
  base: string,
  p: Record<string, string>
) => {
  const c = col(gm.color);
  const m = ctx.mat(gm, [2, 2]);
  const metal = toon(
    p['pearl'] ? '#fbf7ee' : c === '#f4efe6' ? '#f4c542' : c,
    null,
    [1, 1],
    true
  );
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material = m, w = 0.008) =>
    ctx.root.add(inked(geo, mat, w));
  const t = p['type'] ?? '';
  switch (base) {
    case 'bag': {
      const dims: Record<string, [number, number, number, number, number]> = {
        tote: [0.42, 0.4, 0.12, 0.62, 1.55],
        shoulder: [0.32, 0.2, 0.09, 0.5, 2.0],
        crossbody: [0.24, 0.18, 0.07, 0.32, 1.62],
        mini: [0.16, 0.12, 0.06, 0.62, 1.42],
        bucket: [0.26, 0.3, 0.2, 0.55, 1.6],
        backpack: [0.36, 0.44, 0.16, 0, 2.15],
        clutch: [0.28, 0.14, 0.04, 0.6, 1.55],
        hobo: [0.36, 0.26, 0.1, 0.52, 1.85],
        baguette: [0.32, 0.13, 0.07, 0.46, 2.05],
        belt: [0.24, 0.1, 0.07, 0, 1.95],
      };
      const [w, h, d, x, y] = dims[t] ?? dims['tote']!;
      if (t === 'backpack') {
        const bp = new RoundedBox(w, h, d);
        bp.translate(0, y, -0.32);
        add(bp);
        break;
      }
      if (t === 'belt') {
        const bb = new RoundedBox(w, h, d);
        bb.translate(0, y, 0.28);
        add(bb);
        break;
      }
      const bag =
        t === 'bucket'
          ? new THREE.CylinderGeometry(w / 2, w / 2.4, h, 20)
          : new RoundedBox(w, h, d);
      bag.translate(x, y, 0.06);
      add(bag);
      if (t === 'crossbody') {
        // strap runs diagonally across the chest from the opposite shoulder
        const sx = SHOULDER(-1).x * 0.7;
        ctx.root.add(
          new THREE.Mesh(
            limb(
              new THREE.Vector3(sx, 2.55, 0.3),
              new THREE.Vector3(x, y + h / 2, 0.12),
              0.016,
              0.016
            ),
            toon(INK)
          )
        );
      } else {
        const strap = new THREE.TorusGeometry(w * 0.4, 0.012, 6, 30, Math.PI);
        strap.translate(x, y + h / 2, 0.06);
        ctx.root.add(new THREE.Mesh(strap, toon(INK)));
      }
      break;
    }
    case 'hat': {
      const hy = Y.head + 0.2;
      if (t === 'cap') {
        // crown sits on the skull (sphere centred on the head), brim flush with its front edge
        // crown tilted back like the hair cap, so the brim sits above the eyes
        const crown = capGeo(0.395, Math.PI * 2, Math.PI * 0.45);
        crown.rotateX(-0.22);
        add(crown.translate(0, Y.head + 0.02, 0));
        // brim: a thick, curved bill tipped down so it reads as a surface from the front, not a line
        const brim = new THREE.CylinderGeometry(
          0.25,
          0.25,
          0.045,
          28,
          1,
          false,
          -Math.PI / 2,
          Math.PI
        );
        const bp = brim.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < bp.count; i++) {
          const x = bp.getX(i);
          bp.setY(i, bp.getY(i) - x * x * 0.9); // curve the bill down at the sides
        }
        brim.scale(1.05, 1, 0.85);
        brim.computeVertexNormals();
        brim.rotateX(0.42);
        brim.translate(0, Y.head + 0.17, 0.3);
        add(brim, m, 0.012);
      } else if (t === 'beanie') {
        const bn = capGeo(0.385, Math.PI * 2, Math.PI * 0.5);
        bn.translate(0, 0.08, 0);
        bn.rotateX(-0.25);
        add(bn.translate(0, Y.head + 0.06, 0), ctx.mat(gm, [8, 2], 'knit'));
        const cuff = limb(
          new THREE.Vector3(0, 0.1, 0),
          new THREE.Vector3(0, 0.02, 0),
          0.395,
          0.395
        );
        cuff.rotateX(-0.25);
        add(cuff.translate(0, Y.head + 0.08, 0), ctx.mat(gm, [16, 1], 'knit'));
      } else if (t === 'beret') {
        const b = new THREE.SphereGeometry(0.4, 24, 12);
        b.scale(1, 0.3, 1);
        b.rotateZ(0.2);
        b.translate(-0.04, Y.head + 0.26, -0.03);
        add(b);
      } else if (t === 'bucket' || t === 'wide' || t === 'fedora') {
        const crown = new THREE.CylinderGeometry(0.28, 0.36, 0.26, 24);
        crown.translate(0, hy + 0.1, 0);
        add(crown);
        const r = t === 'wide' ? 0.72 : t === 'fedora' ? 0.55 : 0.5;
        const brim = new THREE.CylinderGeometry(r, r, 0.02, 32);
        brim.translate(0, hy - 0.02, 0);
        add(brim);
      } else if (t === 'balaclava') {
        // knit hood that frames the face instead of swallowing the whole head
        const hood = capGeo(0.4, Math.PI * 2, Math.PI * 0.52);
        hood.rotateX(-0.35);
        add(
          hood.translate(0, Y.head + 0.01, -0.02),
          ctx.mat(gm, [8, 4], 'knit')
        );
        for (const sg of [1, -1])
          add(
            limb(
              new THREE.Vector3(0.33 * sg, Y.head + 0.05, -0.02),
              new THREE.Vector3(0.24 * sg, Y.head - 0.3, 0.02),
              0.09,
              0.1
            ),
            ctx.mat(gm, [4, 4], 'knit')
          );
      } else if (t === 'crown') {
        const gold = twoSided(metal);
        const band = new THREE.CylinderGeometry(0.2, 0.19, 0.1, 28, 1, true);
        add(band.translate(0, Y.head + 0.39, -0.01), gold);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const pt = new THREE.ConeGeometry(0.055, 0.15, 4);
          pt.translate(
            Math.sin(a) * 0.19,
            Y.head + 0.5,
            Math.cos(a) * 0.19 - 0.01
          );
          add(pt, metal, 0.005);
          const gem = new THREE.SphereGeometry(0.024, 8, 6);
          gem.translate(
            Math.sin(a) * 0.19,
            Y.head + 0.585,
            Math.cos(a) * 0.19 - 0.01
          );
          add(
            gem,
            toon(i % 2 ? '#d9412b' : '#2d5fb3', null, [1, 1], true),
            0.003
          );
        }
      } else if (t === 'party') {
        const tilt = (geo: THREE.BufferGeometry) =>
          geo.rotateZ(-0.28).translate(0, Y.head, 0);
        add(tilt(new THREE.ConeGeometry(0.16, 0.44, 22).translate(0, 0.56, 0)));
        add(
          tilt(new THREE.SphereGeometry(0.05, 10, 8).translate(0, 0.8, 0)),
          toon('#f4efe6'),
          0.004
        );
        add(
          tilt(
            new THREE.TorusGeometry(0.16, 0.022, 6, 24)
              .rotateX(Math.PI / 2)
              .translate(0, 0.35, 0)
          ),
          toon('#f4efe6'),
          0.004
        );
      } else if (t === 'cowboy') {
        const crown = new THREE.LatheGeometry(
          [V(0.28, 0), V(0.25, 0.18), V(0.2, 0.28), V(0.001, 0.3)],
          28
        );
        const cp = crown.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < cp.count; i++) {
          const y = cp.getY(i);
          // pinched front-to-back crease along the top
          cp.setX(i, cp.getX(i) * (1 - 0.28 * (y / 0.3)));
          cp.setY(
            i,
            y - 0.05 * Math.max(0, 1 - Math.abs(cp.getX(i)) / 0.07) * (y / 0.3)
          );
        }
        crown.computeVertexNormals();
        add(crown.translate(0, hy - 0.02, 0));
        const brim = new THREE.CylinderGeometry(0.62, 0.62, 0.025, 40, 1);
        const bp = brim.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < bp.count; i++)
          bp.setY(i, bp.getY(i) + 0.5 * bp.getX(i) * bp.getX(i));
        brim.computeVertexNormals();
        brim.scale(1, 1, 0.82);
        add(brim.translate(0, hy - 0.03, 0));
        add(
          new THREE.CylinderGeometry(0.275, 0.285, 0.05, 24, 1, true).translate(
            0,
            hy + 0.01,
            0
          ),
          twoSided(ctx.mat({ ...gm, pattern: 'solid' }, [1, 1], 'dark')),
          0.004
        );
      } else if (t === 'witch' || t === 'wizard') {
        add(
          new THREE.CylinderGeometry(0.6, 0.6, 0.025, 40).translate(
            0,
            hy - 0.02,
            0
          )
        );
        const cone = new THREE.ConeGeometry(0.3, 0.82, 24, 10);
        const cp = cone.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < cp.count; i++) {
          const k = (cp.getY(i) + 0.41) / 0.82;
          cp.setX(i, cp.getX(i) + 0.2 * k * k); // the tip flops over
          cp.setY(i, cp.getY(i) - 0.1 * k * k * k);
        }
        cone.computeVertexNormals();
        add(cone.translate(0, hy + 0.39, 0));
        add(
          new THREE.CylinderGeometry(0.285, 0.305, 0.07, 24, 1, true).translate(
            0,
            hy + 0.03,
            0
          ),
          twoSided(toon(col(gm.pcolor))),
          0.004
        );
        if (t === 'witch')
          add(
            new THREE.BoxGeometry(0.09, 0.08, 0.02).translate(
              0,
              hy + 0.03,
              0.3
            ),
            toon('#f4c542', null, [1, 1], true),
            0.004
          );
      } else if (t === 'tophat') {
        add(
          new THREE.CylinderGeometry(0.28, 0.25, 0.44, 28).translate(
            0,
            hy + 0.2,
            0
          )
        );
        add(
          new THREE.CylinderGeometry(0.43, 0.43, 0.025, 36).translate(
            0,
            hy - 0.02,
            0
          )
        );
        add(
          new THREE.CylinderGeometry(0.262, 0.258, 0.09, 28, 1, true).translate(
            0,
            hy + 0.04,
            0
          ),
          twoSided(toon(col(gm.pcolor))),
          0.004
        );
      } else if (t === 'chef') {
        add(
          new THREE.CylinderGeometry(0.27, 0.27, 0.22, 28).translate(
            0,
            hy + 0.08,
            0
          )
        );
        const puff = new THREE.SphereGeometry(0.36, 28, 16);
        const pp = puff.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < pp.count; i++) {
          const a = Math.atan2(pp.getX(i), pp.getZ(i));
          const k = 1 + 0.07 * Math.sin(a * 7);
          pp.setXYZ(i, pp.getX(i) * k, pp.getY(i) * 0.55, pp.getZ(i) * k);
        }
        puff.computeVertexNormals();
        add(puff.translate(0, hy + 0.33, 0));
      } else if (t === 'flowercrown') {
        const ring = new THREE.TorusGeometry(0.345, 0.018, 6, 40);
        ring.rotateX(Math.PI / 2 - 0.16);
        add(ring.translate(0, Y.head + 0.2, 0), toon('#3f8f5a'), 0.004);
        const petals = [c, col(gm.pcolor), '#f4efe6'];
        for (let i = 0; i < 11; i++) {
          const a = (i / 11) * Math.PI * 2;
          const f = new THREE.SphereGeometry(0.07, 10, 8);
          f.scale(1, 0.75, 1);
          f.translate(
            Math.sin(a) * 0.35,
            Y.head + 0.21 + Math.cos(a) * 0.055,
            Math.cos(a) * 0.35
          );
          add(f, toon(petals[i % 3]!), 0.004);
          const mid = new THREE.SphereGeometry(0.025, 8, 6);
          mid.translate(
            Math.sin(a) * 0.41,
            Y.head + 0.22 + Math.cos(a) * 0.055,
            Math.cos(a) * 0.41
          );
          ctx.root.add(new THREE.Mesh(mid, toon('#f4c542')));
        }
      } else if (t === 'halo') {
        const halo = new THREE.TorusGeometry(0.2, 0.028, 8, 36);
        halo.rotateX(Math.PI / 2 - 0.2);
        const hm = toon('#f4c542', null, [1, 1], true);
        (hm as THREE.MeshToonMaterial).emissive = new THREE.Color('#8a6a10');
        add(halo.translate(0, Y.head + 0.55, 0), hm, 0.005);
      } else if (t === 'ears' || t === 'horns' || t === 'antenna') {
        const hb = new THREE.TorusGeometry(0.39, 0.022, 6, 40, Math.PI);
        hb.scale(0.95, 1.1, 1);
        hb.rotateX(-0.12);
        add(hb.translate(0, Y.head - 0.01, -0.02), toon(c), 0.004);
        const kind = p['kind'] ?? 'cat';
        const pink = toon('#f19bb4');
        for (const s of [1, -1]) {
          if (t === 'horns') {
            add(
              tubeGeo(
                [
                  P3(0.2 * s, Y.head + 0.34, 0),
                  P3(0.3 * s, Y.head + 0.48, 0),
                  P3(0.25 * s, Y.head + 0.62, 0),
                ],
                0.055,
                0.005
              ),
              m,
              0.005
            );
          } else if (t === 'antenna') {
            add(
              tubeGeo(
                [
                  P3(0.14 * s, Y.head + 0.36, 0),
                  P3(0.2 * s, Y.head + 0.55, 0),
                  P3(0.27 * s, Y.head + 0.66, 0),
                ],
                0.014,
                0.014,
                { blunt: true }
              ),
              toon(c),
              0.003
            );
            add(
              new THREE.SphereGeometry(0.055, 12, 10).translate(
                0.28 * s,
                Y.head + 0.68,
                0
              ),
              m,
              0.004
            );
          } else if (kind === 'bunny') {
            add(
              limb(
                P3(0.24 * s, Y.head + 0.95, -0.04),
                P3(0.14 * s, Y.head + 0.36, -0.02),
                0,
                0,
                (u) => 0.03 + 0.065 * Math.sin(Math.PI * Math.pow(1 - u, 0.75))
              )
            );
            add(
              limb(
                P3(0.23 * s, Y.head + 0.87, 0.01),
                P3(0.16 * s, Y.head + 0.46, 0.02),
                0,
                0,
                (u) => 0.012 + 0.036 * Math.sin(Math.PI * Math.pow(1 - u, 0.75))
              ),
              pink,
              0.003
            );
          } else if (kind === 'bear') {
            add(
              new THREE.SphereGeometry(0.11, 14, 12).translate(
                0.26 * s,
                Y.head + 0.37,
                -0.02
              )
            );
            add(
              new THREE.SphereGeometry(0.065, 12, 10)
                .scale(1, 1, 0.5)
                .translate(0.26 * s, Y.head + 0.37, 0.06),
              pink,
              0.003
            );
          } else {
            const ear = new THREE.ConeGeometry(0.11, 0.21, 14);
            ear.scale(1, 1, 0.6);
            ear.rotateZ(-0.36 * s);
            add(ear.translate(0.22 * s, Y.head + 0.44, -0.02));
            const inner = new THREE.ConeGeometry(0.065, 0.13, 12);
            inner.scale(1, 1, 0.4);
            inner.rotateZ(-0.36 * s);
            add(inner.translate(0.215 * s, Y.head + 0.42, 0.03), pink, 0.003);
          }
        }
      } else if (t === 'propeller') {
        const crown = capGeo(0.395, Math.PI * 2, Math.PI * 0.42);
        crown.rotateX(-0.2);
        add(crown.translate(0, Y.head + 0.02, 0));
        const tip = new THREE.Vector3(0, 0.43, 0).applyAxisAngle(
          new THREE.Vector3(1, 0, 0),
          -0.2
        );
        add(
          new THREE.CylinderGeometry(0.018, 0.018, 0.12, 8).translate(
            tip.x,
            Y.head + 0.02 + tip.y + 0.04,
            tip.z
          ),
          toon(INK),
          0.003
        );
        for (const s of [1, -1]) {
          const bl = new THREE.SphereGeometry(1, 12, 8);
          bl.scale(0.16, 0.012, 0.055);
          bl.rotateY(0.5);
          add(
            bl.translate(
              tip.x + 0.15 * s * Math.cos(0.5),
              Y.head + 0.13 + tip.y,
              tip.z - 0.15 * s * Math.sin(0.5)
            ),
            toon(s === 1 ? col(gm.pcolor) : '#f4c542'),
            0.004
          );
        }
      } else if (t === 'earmuffs') {
        for (const s of [1, -1])
          add(
            new THREE.SphereGeometry(0.1, 14, 10).translate(
              0.36 * s,
              Y.head,
              0
            ),
            toon('#efe6d6')
          );
        ctx.root.add(
          new THREE.Mesh(
            new THREE.TorusGeometry(0.38, 0.02, 6, 30, Math.PI).translate(
              0,
              Y.head,
              0
            ),
            metal
          )
        );
      }
      break;
    }
    case 'hair': {
      // ear-to-ear arc over the crown, tilted back behind the fringe, sitting on top of the hair
      if (t === 'headband') {
        const hb = new THREE.TorusGeometry(0.4, 0.04, 8, 40, Math.PI);
        hb.scale(0.95, 1.14, 1);
        hb.rotateX(-0.25);
        hb.translate(0, Y.head - 0.01, -0.02);
        add(hb);
      } else if (t === 'bow') {
        // two loops and a knot on the side of the head, angled toward the viewer
        const bow = new THREE.Group();
        for (const sg of [1, -1]) {
          const loop = new THREE.SphereGeometry(0.1, 14, 10);
          loop.scale(1, 0.75, 0.45);
          loop.translate(0.085 * sg, 0, 0);
          loop.rotateZ(0.25 * sg);
          bow.add(inked(loop, m, 0.008));
          const tail = new THREE.ConeGeometry(0.035, 0.12, 8);
          tail.rotateZ(Math.PI - 0.5 * sg);
          tail.translate(0.04 * sg, -0.08, 0);
          bow.add(inked(tail, m, 0.006));
        }
        bow.add(
          inked(
            new THREE.SphereGeometry(0.04, 10, 8).scale(1, 1, 0.7),
            darker(m),
            0.006
          )
        );
        bow.rotation.set(-0.2, 0.55, -0.35);
        bow.position.set(0.25, Y.head + 0.3, 0.14);
        ctx.root.add(bow);
      } else if (t === 'claw') {
        // claw clip on the side above the ear: a curved row of teeth with a handle
        const clip = new THREE.Group();
        const body = new RoundedBox(0.26, 0.08, 0.08);
        clip.scale.setScalar(1.6);
        clip.add(inked(body, m, 0.008));
        for (let i = 0; i < 5; i++) {
          const tooth = new THREE.ConeGeometry(0.018, 0.09, 6);
          tooth.rotateZ(Math.PI);
          tooth.translate(-0.1 + i * 0.05, -0.08, 0);
          clip.add(inked(tooth, m, 0.004));
        }
        clip.rotation.set(0, 0.95, 0.4);
        clip.position.set(0.36, Y.head + 0.24, 0.08);
        ctx.root.add(clip);
      } else {
        // scrunchie: around the bun if there is one (a ponytail band is hidden behind the head), otherwise on the wrist
        const hair = p['hairStyle'] ?? '';
        const onBun = hair === 'h_bun';
        const sc = new THREE.TorusGeometry(
          onBun ? 0.165 : 0.075,
          onBun ? 0.04 : 0.035,
          10,
          onBun ? 32 : 20
        );
        const pos = sc.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const a = Math.atan2(pos.getY(i), pos.getX(i));
          const f = 1 + (onBun ? 0.06 : 0.18) * Math.sin(a * (onBun ? 16 : 9));
          pos.setXYZ(
            i,
            pos.getX(i) * f,
            pos.getY(i) * f,
            pos.getZ(i) * (1 + 0.25 * Math.sin(a * 9))
          );
        }
        sc.computeVertexNormals();
        if (onBun) {
          sc.rotateX(Math.PI / 2);
          sc.translate(0, Y.head + 0.36, -0.08);
        } else {
          sc.scale(0.9, 0.9, 0.9);
          sc.rotateX(Math.PI / 2);
          sc.translate(WRIST(1).x, WRIST(1).y + 0.07, WRIST(1).z);
        }
        add(sc);
      }
      break;
    }
    case 'eyewear': {
      if (t === 'heart' || t === 'star' || t === '3d') {
        const ink = new THREE.MeshBasicMaterial({
          color: t === '3d' ? 0xf4efe6 : INK,
        });
        for (const s of [1, -1]) {
          const sh = new THREE.Shape();
          if (t === '3d') {
            sh.moveTo(-0.085, -0.055);
            sh.lineTo(0.085, -0.055);
            sh.lineTo(0.085, 0.055);
            sh.lineTo(-0.085, 0.055);
          } else
            for (let i = 0; i < 40; i++) {
              const a = (i / 40) * Math.PI * 2;
              let x: number, y: number;
              if (t === 'heart') {
                x = 0.0066 * 16 * Math.pow(Math.sin(a), 3);
                y =
                  0.0066 *
                  (13 * Math.cos(a) -
                    5 * Math.cos(2 * a) -
                    2 * Math.cos(3 * a) -
                    Math.cos(4 * a) +
                    2);
              } else {
                const k = i % 8 < 4 ? 1 - (i % 4) / 4 : (i % 4) / 4;
                const r = 0.052 + 0.068 * k;
                x = Math.sin(a) * r;
                y = Math.cos(a) * r;
              }
              if (i) sh.lineTo(x, y);
              else sh.moveTo(x, y);
            }
          sh.closePath();
          const lens = new THREE.ShapeGeometry(sh);
          const rimG = lens.clone().scale(1.22, 1.22, 1);
          ctx.root.add(
            new THREE.Mesh(
              lens.translate(0.125 * s, Y.head, 0.374),
              new THREE.MeshBasicMaterial({
                color: t === '3d' ? (s === 1 ? 0x2d5fb3 : 0xd9412b) : c,
              })
            )
          );
          ctx.root.add(
            new THREE.Mesh(rimG.translate(0.125 * s, Y.head, 0.37), ink)
          );
        }
        ctx.root.add(
          new THREE.Mesh(
            new THREE.BoxGeometry(0.1, 0.02, 0.008).translate(
              0,
              Y.head + 0.012,
              0.368
            ),
            ink
          )
        );
        break;
      }
      const frame = toon(c);
      const dark = t !== 'round' && t !== 'square';
      for (const s of [1, -1]) {
        const lens =
          t === 'square'
            ? new THREE.BoxGeometry(0.15, 0.1, 0.01)
            : new THREE.CircleGeometry(
                t === 'oversized' ? 0.1 : t === 'oval' ? 0.065 : 0.075,
                20
              );
        if (t === 'cateye') lens.scale(1.3, 0.8, 1);
        lens.translate(0.12 * s, Y.head, 0.37);
        ctx.root.add(
          new THREE.Mesh(
            lens,
            new THREE.MeshBasicMaterial({
              color: dark ? (p['tint'] === 'color' ? c : 0x1b1714) : 0xffffff,
              transparent: !dark,
              opacity: dark ? 1 : 0.2,
            })
          )
        );
        const rim = new THREE.TorusGeometry(
          t === 'oversized' ? 0.1 : 0.075,
          0.012,
          6,
          24
        );
        if (t === 'cateye') rim.scale(1.3, 0.8, 1);
        rim.translate(0.12 * s, Y.head, 0.372);
        ctx.root.add(new THREE.Mesh(rim, frame));
      }
      ctx.root.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.012, 0.012).translate(
            0,
            Y.head + 0.01,
            0.375
          ),
          frame
        )
      );
      break;
    }
    case 'jewelry': {
      if (t === 'hoop')
        for (const s of [1, -1])
          ctx.root.add(
            new THREE.Mesh(
              new THREE.TorusGeometry(0.06, 0.01, 6, 20).translate(
                0.34 * s,
                Y.head - 0.13,
                0
              ),
              metal
            )
          );
      else if (t === 'stud' || t === 'drop')
        for (const s of [1, -1])
          ctx.root.add(
            new THREE.Mesh(
              new THREE.SphereGeometry(0.02, 8, 6).translate(
                0.345 * s,
                Y.head - (t === 'drop' ? 0.16 : 0.08),
                0.02
              ),
              metal
            )
          );
      else if (t === 'necklace' || t === 'choker') {
        // The chibi head covers the real neckline, so necklaces hang as a U on the upper chest.
        const layers = Number(p['layers'] ?? 1);
        const front = (y: number) => (torsoR(y) + 0.06) * 0.74 + 0.03;
        for (let i = 0; i < layers; i++) {
          const r = t === 'choker' ? 0.1 : 0.14 + i * 0.035;
          const y = 2.52 - i * 0.02;
          const n = new THREE.TorusGeometry(
            r,
            p['chain'] === 'thick' ? 0.018 : 0.011,
            6,
            28,
            Math.PI
          );
          n.rotateZ(Math.PI);
          n.rotateX(-0.25);
          n.translate(0, y, front(y - r));
          ctx.root.add(new THREE.Mesh(n, metal));
        }
        if (p['pendant'])
          ctx.root.add(
            new THREE.Mesh(
              new THREE.SphereGeometry(0.03, 10, 8).translate(
                0,
                2.36,
                front(2.36) + 0.01
              ),
              metal
            )
          );
      } else if (t === 'bangle' || t === 'bracelet' || t === 'watch') {
        const b = new THREE.TorusGeometry(
          0.06,
          t === 'bangle' ? 0.018 : 0.008,
          6,
          20
        );
        b.rotateX(Math.PI / 2);
        b.translate(WRIST(-1).x, WRIST(-1).y + 0.05, WRIST(-1).z);
        ctx.root.add(new THREE.Mesh(b, t === 'watch' ? toon(INK) : metal));
        if (t === 'watch')
          ctx.root.add(
            new THREE.Mesh(
              new THREE.CylinderGeometry(0.03, 0.03, 0.015, 16)
                .rotateZ(Math.PI / 2)
                .translate(WRIST(-1).x - 0.06, WRIST(-1).y + 0.05, 0.02),
              metal
            )
          );
      } else if (t === 'brooch')
        ctx.root.add(
          new THREE.Mesh(
            new THREE.SphereGeometry(0.04, 10, 8)
              .scale(1, 1, 0.4)
              .translate(0.14, 2.38, 0.3),
            metal
          )
        );
      else if (t === 'rings')
        for (const s of [1, -1] as const)
          ctx.root.add(
            new THREE.Mesh(
              new THREE.TorusGeometry(0.025, 0.007, 6, 12).translate(
                WRIST(s).x,
                WRIST(s).y - 0.13,
                0.04
              ),
              metal
            )
          );
      break;
    }
    case 'scarf': {
      if (t === 'bandana') {
        add(
          capGeo(0.37, Math.PI * 2, Math.PI * 0.35).translate(
            0,
            Y.head + 0.04,
            0
          )
        );
      } else {
        // wraps the shoulders just under the (oversized) head so it stays visible
        const r = t === 'muffler' ? 0.27 : 0.25;
        const ring = new THREE.TorusGeometry(
          r,
          t === 'muffler' ? 0.085 : 0.045,
          10,
          28
        );
        ring.rotateX(Math.PI / 2 - 0.25);
        ring.scale(1, 1, 0.85);
        ring.translate(0, 2.5, 0.04);
        add(ring, t === 'muffler' ? ctx.mat(gm, [8, 2], 'knit') : m);
        const tail = new RoundedBox(0.12, t === 'muffler' ? 0.6 : 0.16, 0.04);
        tail.translate(0.13, t === 'muffler' ? 2.2 : 2.36, 0.3);
        add(tail, t === 'muffler' ? ctx.mat(gm, [2, 6], 'knit') : m);
      }
      break;
    }
    case 'belt': {
      const b = new THREE.TorusGeometry(
        torsoR(1.95) + 0.07,
        t === 'chain' ? 0.012 : 0.03,
        8,
        40
      );
      b.rotateX(Math.PI / 2);
      b.scale(1, 0.74, 1);
      b.translate(0, 1.96, 0);
      ctx.root.add(new THREE.Mesh(b, t === 'chain' ? metal : toon(c)));
      if (t !== 'chain')
        ctx.root.add(
          new THREE.Mesh(
            new THREE.BoxGeometry(0.07, 0.06, 0.02).translate(0, 1.96, 0.24),
            metal
          )
        );
      break;
    }
    case 'hand':
      for (const s of [1, -1] as const)
        add(
          limb(
            lerp3(SHOULDER(s), WRIST(s), 0.85),
            WRIST(s)
              .clone()
              .add(new THREE.Vector3(0, -0.13, 0)),
            0.07,
            0.075
          ),
          toon(c)
        );
      break;
    case 'legs':
      for (const s of [1, -1] as const) {
        const top = t === 'kneesocks' ? 0.9 : 0.6;
        add(
          limb(
            lerp3(HIP(s), ANKLE(s), (Y.crotch - top) / (Y.crotch - Y.ankle)),
            ANKLE(s)
              .clone()
              .add(new THREE.Vector3(0, -0.04, 0)),
            0.1,
            0.075
          ),
          ctx.mat(gm, [6, 3], t === 'legwarmer' ? 'knit' : '')
        );
      }
      break;
    case 'back': {
      if (t === 'tail') {
        addTail(
          ctx.root,
          p['kind'] ?? 'cat',
          m,
          toon(p['kind'] === 'bunny' ? '#f4efe6' : col(gm.pcolor))
        );
        break;
      }
      if (t === 'cape') {
        const cp = new THREE.LatheGeometry(
          [
            V(0.52, 0.72),
            V(0.47, 1.4),
            V(0.4, 2.1),
            V(0.3, 2.52),
            V(0.15, 2.7),
          ],
          30,
          Math.PI * 0.5 + 0.38,
          Math.PI - 0.76
        );
        const pp = cp.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < pp.count; i++) {
          const a = Math.atan2(pp.getX(i), -pp.getZ(i));
          const low = Math.max(0, (2.3 - pp.getY(i)) / 1.6);
          const k = 1 + 0.06 * low * Math.sin(a * 9);
          pp.setXYZ(
            i,
            pp.getX(i) * k,
            pp.getY(i),
            pp.getZ(i) * k * 0.85 - 0.12
          );
        }
        cp.computeVertexNormals();
        add(cp, twoSided(m), 0.01);
        const tie = new THREE.TorusGeometry(0.16, 0.028, 8, 28);
        tie.rotateX(Math.PI / 2);
        tie.scale(1.1, 1, 1);
        add(tie.translate(0, 2.67, -0.01), m, 0.004);
        add(
          new THREE.SphereGeometry(0.035, 10, 8).translate(0, 2.64, 0.165),
          toon('#f4c542', null, [1, 1], true),
          0.004
        );
        break;
      }
      const kind = p['kind'] ?? 'angel';
      const wm = twoSided(m);
      const am = twoSided(toon(col(gm.pcolor)));
      const shapes: Record<string, [[number, number][], boolean][]> = {
        angel: [
          [
            [
              [0.03, 0.02],
              [0.16, 0.34],
              [0.46, 0.54],
              [0.74, 0.46],
              [0.68, 0.24],
              [0.61, 0.25],
              [0.58, 0.04],
              [0.49, 0.07],
              [0.44, -0.14],
              [0.34, -0.09],
              [0.27, -0.27],
              [0.11, -0.16],
            ],
            false,
          ],
        ],
        bat: [
          [
            [
              [0.03, 0.06],
              [0.28, 0.44],
              [0.78, 0.52],
              [0.64, 0.3],
              [0.7, 0.04],
              [0.52, 0.12],
              [0.46, -0.14],
              [0.31, 0.0],
              [0.2, -0.22],
              [0.07, -0.1],
            ],
            false,
          ],
        ],
        butterfly: [
          [ellipsePts(0.36, 0.24, 0.32, 0.28), false],
          [ellipsePts(0.26, -0.2, 0.22, 0.2), true],
          [ellipsePts(0.42, 0.28, 0.1, 0.09), true],
        ],
        fairy: [
          [
            [
              [0.02, 0.02],
              [0.2, 0.46],
              [0.52, 0.66],
              [0.5, 0.34],
              [0.24, 0.06],
            ],
            false,
          ],
          [
            [
              [0.02, -0.02],
              [0.3, -0.06],
              [0.44, -0.4],
              [0.2, -0.34],
            ],
            true,
          ],
        ],
      };
      for (const sgn of [1, -1]) {
        (shapes[kind] ?? shapes['angel']!).forEach(([pts, alt], i) => {
          const w = softShape(pts, 0.014);
          w.translate(0, 0, i * 0.012);
          w.scale(1.22 * sgn, 1.5, 1);
          w.rotateY(0.3 * sgn);
          w.translate(0.04 * sgn, 2.12, -0.37);
          add(w, alt ? am : wm, 0.008);
        });
      }
      break;
    }
    case 'neck': {
      const am = m;
      const z0 = torsoR(2.55) * 0.74 + 0.15;
      if (t === 'bowtie') {
        for (const sgn of [1, -1]) {
          const wing = new THREE.ConeGeometry(0.1, 0.17, 4);
          wing.scale(1, 1, 0.45);
          wing.rotateZ((Math.PI / 2) * sgn);
          add(wing.translate(0.085 * sgn, 2.6, z0), am, 0.004);
        }
        add(
          new THREE.SphereGeometry(0.03, 8, 6).translate(0, 2.6, z0 + 0.012),
          am,
          0.003
        );
      } else {
        const tie = tieShape(2.65, 0.66, 0.09);
        add(drape(tie, 0.1, false, 0.02), twoSided(am), 0.004);
      }
      break;
    }
    case 'held': {
      const w = WRIST(1);
      const hand = P3(w.x + 0.02, w.y - 0.1, 0.06);
      const stick = toon('#f4efe6');
      if (t === 'balloon') {
        add(
          tubeGeo(
            [
              hand,
              P3(hand.x + 0.1, hand.y + 0.35, 0.0),
              P3(hand.x + 0.14, hand.y + 0.66, -0.1),
            ],
            0.007,
            0.007,
            { blunt: true }
          ),
          toon(INK),
          0.001
        );
        const bal = new THREE.SphereGeometry(0.24, 22, 16);
        bal.scale(1, 1.18, 1);
        add(
          bal.translate(hand.x + 0.16, hand.y + 0.95, -0.12),
          toon(c, null, [1, 1], true)
        );
        add(
          new THREE.ConeGeometry(0.04, 0.06, 6).translate(
            hand.x + 0.145,
            hand.y + 0.66,
            -0.11
          ),
          toon(c),
          0.003
        );
      } else if (t === 'wand') {
        const tip = P3(hand.x + 0.2, hand.y + 0.5, 0.2);
        add(limb(tip, hand, 0.014, 0.018), stick, 0.004);
        const star: [number, number][] = [];
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
          const r = i % 2 ? 0.055 : 0.13;
          star.push([Math.cos(a) * r, Math.sin(a) * r]);
        }
        add(
          softShape(star, 0.03).translate(tip.x, tip.y + 0.06, tip.z),
          toon(c, null, [1, 1], true),
          0.006
        );
      } else if (t === 'lollipop') {
        const tip = P3(hand.x + 0.12, hand.y + 0.42, 0.2);
        add(limb(tip, hand, 0.014, 0.016), stick, 0.004);
        const candy = new THREE.CylinderGeometry(0.13, 0.13, 0.045, 24);
        candy.rotateX(Math.PI / 2);
        add(
          candy.translate(tip.x, tip.y + 0.1, tip.z),
          toon(c, null, [1, 1], true),
          0.006
        );
        for (const r of [0.04, 0.085]) {
          const sw = new THREE.TorusGeometry(r, 0.012, 6, 20);
          ctx.root.add(
            new THREE.Mesh(
              sw.translate(tip.x, tip.y + 0.1, tip.z + 0.022),
              stick
            )
          );
        }
      } else {
        // teddy bear tucked under the arm
        const fur = toon(c);
        const bx = -w.x - 0.06,
          by = w.y + 0.12;
        add(
          new THREE.SphereGeometry(0.12, 14, 12)
            .scale(1, 1.1, 0.9)
            .translate(bx, by, 0.2),
          fur
        );
        add(
          new THREE.SphereGeometry(0.1, 14, 12).translate(bx, by + 0.19, 0.22),
          fur
        );
        for (const e of [1, -1])
          add(
            new THREE.SphereGeometry(0.04, 10, 8).translate(
              bx + 0.075 * e,
              by + 0.28,
              0.21
            ),
            fur,
            0.004
          );
        add(
          new THREE.SphereGeometry(0.04, 10, 8)
            .scale(1, 0.8, 0.6)
            .translate(bx, by + 0.17, 0.31),
          toon('#f4efe6'),
          0.003
        );
        for (const e of [1, -1])
          ctx.root.add(
            new THREE.Mesh(
              new THREE.SphereGeometry(0.014, 8, 6).translate(
                bx + 0.04 * e,
                by + 0.22,
                0.31
              ),
              new THREE.MeshBasicMaterial({ color: INK })
            )
          );
      }
      break;
    }
    case 'tech': {
      ctx.root.add(
        new THREE.Mesh(
          new THREE.TorusGeometry(0.39, 0.025, 8, 30, Math.PI).translate(
            0,
            Y.head + 0.02,
            0
          ),
          toon(INK)
        )
      );
      for (const s of [1, -1])
        add(
          new THREE.CylinderGeometry(0.1, 0.1, 0.07, 18)
            .rotateZ(Math.PI / 2)
            .translate(0.36 * s, Y.head - 0.02, 0)
        );
      break;
    }
  }
};

// A box with soft edges (cheap, enough for bags).
class RoundedBox extends THREE.BufferGeometry {
  constructor(w: number, h: number, d: number) {
    super();
    const g = new THREE.SphereGeometry(1, 18, 12);
    const pos = g.attributes['position'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const k = 6;
      const n = Math.pow(
        Math.pow(Math.abs(v.x), k) +
          Math.pow(Math.abs(v.y), k) +
          Math.pow(Math.abs(v.z), k),
        1 / k
      );
      v.divideScalar(n || 1);
      pos.setXYZ(i, (v.x * w) / 2, (v.y * h) / 2, (v.z * d) / 2);
    }
    this.copy(g);
    this.computeVertexNormals();
  }
}

// ---------------- scene ----------------
export type Doll = {
  setLook: (l: Look) => void;
  setYaw: (y: number) => void;
  getYaw: () => number;
  snapshot: (
    caption: { title: string; user: string; day: number },
    yaw?: number
  ) => string;
  resize: () => void;
  setStyle: (patch: Partial<Style>) => void;
  dispose: () => void;
};

// One outfit is built from hundreds of small meshes (every button, band, fringe strand and
// its ink hull), and each one costs a draw call in all three render passes. Meshes that share
// a material are baked into one geometry once the figure is built, which cuts the draw calls
// to a fraction without changing a pixel. Mirrored meshes are left alone (baking a negative
// scale would turn their faces inside out).
const mergeByMaterial = (root: THREE.Object3D) => {
  root.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    if (Array.isArray(o.material) || o.matrixWorld.determinant() <= 0) return;
    const g = o.geometry as THREE.BufferGeometry;
    if (g.groups.length || Object.keys(g.morphAttributes).length) return;
    const attrs = Object.entries(g.attributes)
      .map(
        ([n, a]) =>
          `${n}:${a.itemSize}:${a.normalized ? 1 : 0}:${(a as THREE.BufferAttribute).array.constructor.name}`
      )
      .sort()
      .join(',');
    const k = `${o.material.uuid}|${attrs}|${g.index ? 1 : 0}|${o.renderOrder}|${o.userData['noInk'] ? 1 : 0}`;
    const list = groups.get(k);
    if (list) list.push(o);
    else groups.set(k, [o]);
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) =>
      (m.geometry as THREE.BufferGeometry).clone().applyMatrix4(m.matrixWorld)
    );
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const first = list[0]!;
    const mesh = new THREE.Mesh(merged, first.material);
    mesh.renderOrder = first.renderOrder;
    mesh.userData = { ...first.userData };
    for (const m of list) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    root.add(mesh);
  }
};

export const createDoll = (host: HTMLElement): Doll => {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: true,
  });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const ink = createInk(renderer);
  // paper grain over the backdrop (the figure gets the same grain inside the ink pass)
  let paperImg: HTMLImageElement | null = null;
  const syncPaper = () => {
    if (!paperImg) {
      paperImg = new Image();
      paperImg.src = paperGrain();
    }
    const st = renderer.domElement.style;
    st.backgroundImage = STYLE.paper > 0 ? `url(${paperGrain()})` : '';
    st.backgroundSize = '256px 256px';
  };
  const syncInk = () => {
    ink.set({
      color: STYLE.outlineColor,
      width: STYLE.lineWidth,
      strength: STYLE.lineStrength,
      wobble: STYLE.wobble,
      paper: STYLE.paper,
    });
    syncPaper();
  };
  syncInk();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 0.5, 0.1, 50);
  camera.position.set(0, 1.9, 8.6);
  camera.lookAt(0, 1.75, 0);
  // Flat cel lighting: one ambient + one key. No hemisphere/back lights — those add the
  // smooth airbrushed gradients that make 3D characters look machine-made.
  const ambientCol = () =>
    new THREE.Color('#ffffff').lerp(new THREE.Color(STYLE.shadowTint), 0.35);
  const hemi = new THREE.AmbientLight(ambientCol(), 0.85);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.55);
  key.position.set(4.5, 3.5, 2.5);
  scene.add(key);

  const turntable = new THREE.Group();
  scene.add(turntable);
  const shadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    gr.addColorStop(0, 'rgba(43,33,28,0.42)');
    gr.addColorStop(0.55, 'rgba(43,33,28,0.16)');
    gr.addColorStop(1, 'rgba(43,33,28,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  shadow.rotateX(-Math.PI / 2);
  shadow.scale.set(1, 1, 1);
  shadow.geometry.scale(1, 0.55, 1);
  shadow.position.y = 0.002;
  scene.add(shadow);

  let figure = new THREE.Group();
  let current: Look | null = null;
  let yaw = 0.35;

  const disposeGroup = (g: THREE.Object3D) =>
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m !== outlineMat) m.dispose();
      }
    });

  // The old figure is freed only after the new one has been drawn. Freeing it first dropped
  // every shader program to zero users, so three.js deleted them and recompiled them all on
  // the next frame: that recompile was the stall on every tap.
  const trash: THREE.Object3D[] = [];
  const emptyTrash = () => {
    for (const g of trash.splice(0)) disposeGroup(g);
  };
  const setLook = (l: Look) => {
    current = l;
    turntable.remove(figure);
    trash.push(figure);
    figure = new THREE.Group();
    setBody(l.body);
    HANDS_BACK =
      !MALE &&
      !(l.acc ?? []).some((a) => {
        const it = itemById(a.id);
        return (
          it?.base === 'held' ||
          (it?.base === 'bag' &&
            !['backpack', 'belt', 'crossbody'].includes(String(it.p['type'])))
        );
      });
    const bodyG = new THREE.Group();
    const headG = new THREE.Group();
    const mat: Ctx['mat'] = (g, rep = [6, 6], extra = '') => {
      const it = itemById(g.id);
      const sheen = it?.p['sheen'];
      const tex =
        g.pattern === 'print' && g.art
          ? artTexture(g.art, col(g.color))
          : patternTexture(
              g.pattern,
              col(g.color),
              col(g.pcolor),
              extra === 'dark' ? '' : extra
            );
      const folds =
        !!it && it.slot !== 'acc' && it.slot !== 'shoes' && extra !== 'knit';
      // line patterns at chibi scale: fewer, bolder repeats so stripes/checks stay readable in
      // small feed thumbnails instead of beating into moire
      if (
        g.pattern === 'stripes' ||
        g.pattern === 'check' ||
        g.pattern === 'zigzag' ||
        g.pattern === 'print'
      )
        rep = [Math.max(1, rep[0] * 0.6), Math.max(1, rep[1] * 0.6)];
      // big motifs (cow spots, tie-dye rings...) read best at about two tiles around the body
      if (
        [
          'hearts',
          'stars',
          'leopard',
          'cow',
          'camo',
          'tiedye',
          'argyle',
        ].includes(g.pattern)
      )
        rep = [Math.max(1, rep[0] * 0.42), Math.max(1, rep[1] * 0.42)];
      return toon(
        extra === 'dark'
          ? new THREE.Color(col(g.color)).multiplyScalar(0.6).getStyle()
          : col(g.color),
        tex,
        rep,
        sheen === '1' || sheen === 'leather',
        folds
      );
    };
    const ctx: Ctx = { root: bodyG, mat };
    const hctx: Ctx = { root: headG, mat };
    addBody(
      bodyG,
      skinOf(l),
      speciesOf(l).id === 'panda' ? PANDA_DARK : undefined
    );
    if (isAnimal(l)) addAnimalTail(bodyG, l);
    addHead(headG, l);
    const item = (g: Garment | null) => (g ? itemById(g.id) : undefined);
    const sh = item(l.shoes);
    if (l.shoes && sh) buildShoes(ctx, l.shoes, sh.p);
    const dr = item(l.dress);
    if (l.dress && dr) buildDress(ctx, l.dress, dr.p, dr.base);
    else {
      const bo = item(l.bottom);
      const to = item(l.top);
      // Tops are worn OVER bottoms: a bottom's waistband stops just under the top's hem,
      // so changing the bottom never hides or shortens the top you picked.
      const topHem = l.top && to ? (LEN[to.p['len'] ?? 'hip'] ?? 1.62) : 9;
      const cap = to?.p['tuck'] ? 9 : topHem + 0.06;
      if (l.bottom && bo) {
        if (bo.base === 'skirt')
          buildSkirt(ctx, l.bottom, bo.p, Math.min(1.98, Math.max(cap, 1.5)));
        else
          buildPants(
            ctx,
            l.bottom,
            {
              ...bo.p,
              len:
                bo.base === 'shorts'
                  ? (bo.p['len'] ?? 'mini')
                  : (bo.p['len'] ?? 'full'),
            },
            cap
          );
      }
      if (l.top && to) buildTop(ctx, l.top, to.p, { overBottom: !!l.bottom });
    }
    const ou = item(l.outer);
    if (l.outer && ou)
      buildTop(
        ctx,
        l.outer,
        { ...ou.p, sleeve: ou.p['sleeve'] ?? 'long' },
        { outer: true, len: ou.p['len'] ?? 'hip', zipped: !!l.outer.zip }
      );
    // a hood worn up comes from the outermost garment that has one
    const hoodG = [l.outer, l.dress ?? l.top].find(
      (gm) => !!gm && !!item(gm)?.p['hoodup']
    );
    if (hoodG)
      buildHood(
        headG,
        mat(hoodG, [6, 6], item(hoodG)?.p['knit'] ? 'knit' : ''),
        col(hoodG.pcolor),
        item(hoodG)?.p['hoodup'] ?? ''
      );
    addHair(headG, l, !!hoodG);
    for (const a of l.acc) {
      const it = item(a);
      if (!it) continue;
      // nothing else fits on the head under a hood
      if (hoodG && ['hat', 'hair', 'tech'].includes(it.base)) continue;
      const t = it.p['type'] ?? '';
      const wristScrunchie =
        it.base === 'hair' && t === 'scrunchie' && l.hair !== 'h_bun';
      const onHead =
        (['hat', 'hair', 'eyewear', 'tech'].includes(it.base) &&
          !wristScrunchie) ||
        (it.base === 'jewelry' && ['hoop', 'stud', 'drop'].includes(t)) ||
        (it.base === 'scarf' && t === 'bandana');
      if (it.base === 'hat' && (l.hair === 'h_curls' || l.hair === 'h_afro')) {
        // big curls: the hat sits on top of the volume instead of disappearing into it
        const hatG = new THREE.Group();
        buildAcc({ root: hatG, mat }, a, it.base, it.p);
        const k = 1.22;
        hatG.scale.setScalar(k);
        hatG.position.set(0, Y.head * (1 - k) + 0.05, -0.02);
        headG.add(hatG);
        continue;
      }
      buildAcc(
        onHead ? hctx : ctx,
        a,
        it.base,
        it.base === 'hair' ? { ...it.p, hairStyle: l.hair } : it.p
      );
    }
    chibify(bodyG);
    headG.scale.setScalar(STYLE.headScale);
    headG.position.set(
      0,
      STYLE.headY +
        remapY(1.52) * (STYLE.legLength - 1) -
        Y.head * STYLE.headScale,
      -0.02
    );
    // tilt around the neck, not the head's own origin
    const tilt = HEAD_TILT();
    if (tilt) {
      const neckY = STYLE.headY + remapY(1.52) * (STYLE.legLength - 1);
      const pivot = new THREE.Group();
      pivot.position.set(0, neckY, 0);
      headG.position.y -= neckY;
      pivot.add(headG);
      pivot.rotation.z = tilt;
      figure.add(bodyG, pivot);
    } else figure.add(bodyG, headG);
    IDLE_SWAY = MALE ? 0 : 1;
    addOutlines(figure);
    mergeByMaterial(figure);
    turntable.add(figure);
  };

  let raf = 0;
  const size = { w: 1, h: 1 };
  const resize = () => {
    const r = host.getBoundingClientRect();
    size.w = Math.max(1, r.width);
    size.h = Math.max(1, r.height);
    // render at the screen's real pixel density (up to 3x) so lines aren't upscaled and soft on
    // phones; capped at ~2.6 MP so large desktop stages stay fast
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(
      Math.max(1, Math.min(dpr, 3, Math.sqrt(2.6e6 / (size.w * size.h))))
    );
    renderer.setSize(size.w, size.h, false);
    renderer.domElement.style.width = `${size.w}px`;
    renderer.domElement.style.height = `${size.h}px`;
    camera.aspect = size.w / size.h;
    // keep the whole figure in frame on tall and wide screens
    const fitH = 3.35;
    const dist =
      fitH /
      2 /
      Math.tan((camera.fov * Math.PI) / 360) /
      Math.min(1, camera.aspect / 0.62);
    camera.position.set(0, 1.5, dist);
    camera.lookAt(0, 1.42, 0);
    camera.updateProjectionMatrix();
  };
  // stroke spacing in CSS px, so phones, desktop and the 2x snapshot hatch alike
  const syncHatch = () => {
    hatchU.hatch.value = STYLE.hatch ?? 0;
    hatchU.hatchPx.value = 4.5 * renderer.getPixelRatio();
    hatchU.hatchInk.value.set(STYLE.outlineColor);
  };
  const t0 = performance.now();
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    turntable.rotation.y = yaw;
    turntable.position.y = Math.abs(Math.sin(t * 2.2)) * 0.035 * STYLE.bounce;
    // the girl sways side to side on the beat; the guy just bobs
    figure.rotation.z = Math.sin(t * 1.1) * 0.022 * IDLE_SWAY * STYLE.bounce;
    turntable.scale.set(
      1 + Math.sin(t * 4.4) * 0.008 * STYLE.bounce,
      1 - Math.sin(t * 4.4) * 0.008 * STYLE.bounce,
      1
    );
    syncHatch();
    ink.render(scene, camera);
    emptyTrash();
    raf = requestAnimationFrame(loop);
  };
  resize();
  loop();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  const snapshot: Doll['snapshot'] = (cap, snapYaw = 0.3) => {
    const W = 600,
      H = 900;
    // 2x supersampled: render 1200x1800 (lines keep their CSS width), FXAA, then downscale
    const SS = 2;
    const prev = renderer.getPixelRatio();
    renderer.setPixelRatio(SS);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    const dist =
      3.35 /
      2 /
      Math.tan((camera.fov * Math.PI) / 360) /
      Math.min(1, camera.aspect / 0.62);
    camera.position.set(0, 1.5, dist);
    camera.lookAt(0, 1.42, 0);
    camera.updateProjectionMatrix();
    const keepYaw = turntable.rotation.y;
    turntable.rotation.y = snapYaw;
    const keepPos = turntable.position.y;
    turntable.position.y = 0;
    turntable.scale.set(1, 1, 1);
    figure.rotation.z = 0; // the idle sway restarts on the next frame
    syncHatch();
    ink.render(scene, camera);
    emptyTrash();
    turntable.position.y = keepPos;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H + 160;
    const g = out.getContext('2d')!;
    g.fillStyle = BACKDROPS[current?.bg ?? 0] ?? '#f2e6d0';
    g.fillRect(0, 0, W, H);
    if (STYLE.paper > 0 && paperImg?.complete) {
      g.globalAlpha = Math.min(1, STYLE.paper);
      g.fillStyle = g.createPattern(paperImg, 'repeat') ?? g.fillStyle;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(renderer.domElement, 0, 0, W * SS, H * SS, 0, 0, W, H);
    g.fillStyle = '#141414';
    g.fillRect(0, H, W, 160);
    g.fillStyle = '#f4efe6';
    // wrap by measured width; a quoted phrase like “u up?” is kept on one line
    // the game's magazine type: Anton for the situation, Archivo for the byline
    g.font = '400 34px Anton, Impact, "Arial Narrow", sans-serif';
    const maxW = W - 64;
    const words = cap.title.match(/“[^”]*”\S*|\S+/g) ?? [];
    let line1 = '';
    let line2 = '';
    for (const w of words) {
      if (!line2 && g.measureText((line1 + ' ' + w).trim()).width <= maxW)
        line1 = (line1 + ' ' + w).trim();
      else line2 = (line2 + ' ' + w).trim();
    }
    while (line2 && g.measureText(line2).width > maxW)
      line2 = line2.slice(0, -2) + '…';
    g.fillText(line1, 32, H + 50);
    if (line2) g.fillText(line2, 32, H + 88);
    g.fillStyle = '#ff4a1c';
    g.font = '700 19px Archivo, "Helvetica Neue", Arial, sans-serif';
    g.fillText(`T.P.O #${cap.day}  ·  u/${cap.user}`, 32, H + 132);
    turntable.rotation.y = keepYaw;
    renderer.setPixelRatio(prev);
    resize();
    return out.toDataURL('image/jpeg', 0.9);
  };

  const setStyle = (patch: Partial<Style>) => {
    const { skins, backdrops, ...rest } = patch;
    Object.assign(STYLE, rest);
    if (skins) STYLE.skins.splice(0, STYLE.skins.length, ...skins);
    if (backdrops)
      STYLE.backdrops.splice(0, STYLE.backdrops.length, ...backdrops);
    rebuildGradient();
    syncOutline();
    syncInk();
    hemi.color.copy(ambientCol());
    if (current) setLook(current);
  };
  syncOutline();

  return {
    setStyle,
    setLook,
    setYaw: (y) => (yaw = y),
    getYaw: () => yaw,
    snapshot,
    resize,
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      emptyTrash();
      disposeGroup(figure);
      ink.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
};
