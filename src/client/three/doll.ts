// Fit Check 3D: a toon-shaded vinyl-figure doll. Every garment is generated from its
// catalog parameters (fit, length, sleeve, neckline, leg shape...), so the 300-item
// catalog renders without hand-modelled meshes.
import * as THREE from 'three';
import {
  BACKDROPS,
  BLUSH_COLORS,
  COLORS,
  HAIR_COLORS,
  LIP_COLORS,
  EYE_COLORS,
  SHADOW_COLORS,
  ARTS,
  PRINT_CHARS,
  PRINT_SIZE,
  isAnimal,
  itemById,
  skinOf,
  speciesOf,
  type Garment,
  type Look,
  type Pattern,
  type Placed,
} from '../../shared/wardrobe';
import { stickerSvg } from '../art/art';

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
  const t = new THREE.DataTexture(new Uint8Array([lo, lo, lo, 255, 255, 255, 255, 255]), 2, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
};

// Toon shading plus a soft rim light, so forms read as moulded vinyl instead of flat polygons.
// Optional hand-drawn fold lines: a tile of tapered crease strokes rising from hems,
// multiplied into the garment colour in the garment's own UVs (around x along).
const addRim = (m: THREE.MeshToonMaterial | THREE.MeshPhongMaterial, folds = false) => {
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
      head += 'uniform sampler2D foldMap;\nuniform float foldStrength;\n';
      frag = frag.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         diffuseColor.rgb *= mix(1.0, texture2D(foldMap, vUv * vec2(3.0, 1.0)).r, foldStrength);`
      );
    }
    shader.fragmentShader =
      head +
      frag.replace(
        '#include <opaque_fragment>',
        `float rimF = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
         outgoingLight += rimColor * smoothstep(0.55, 1.0, rimF) * rimStrength;
         #include <opaque_fragment>`
      );
  };
  m.customProgramCacheKey = () => `rim-${strength}-${STYLE.rimColor}-${fold ? STYLE.folds : 0}`;
  return m;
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
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.lineCap = 'round';
  const stroke = (x: number, fromY: number, len: number, bend: number, w: number) => {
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

const patternCache = new Map<string, THREE.Texture>();
const patternTexture = (p: Pattern, bg: string, fg: string, extra: string): THREE.Texture | null => {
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
      for (const [x, y] of [[32, 32], [96, 96], [96, 32], [32, 96]] as const) {
        for (let a = 0; a < 5; a++) {
          g.beginPath();
          g.ellipse(x + Math.cos((a * 2 * Math.PI) / 5) * 8, y + Math.sin((a * 2 * Math.PI) / 5) * 8, 6, 4, (a * 2 * Math.PI) / 5, 0, Math.PI * 2);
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
        for (let x = 0; x <= 128; x += 16) g.lineTo(x, y + (x % 32 === 0 ? -8 : 8));
        g.stroke();
      }
      break;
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

// community prints: a 12x12 pixel tile, '.' shows the garment color through
const printTexture = (artId: string, bg: string): THREE.Texture | null => {
  const art = ARTS.get(artId);
  if (!art) return null;
  const key = `print|${artId}|${bg}`;
  const hit = patternCache.get(key);
  if (hit) return hit;
  const N = PRINT_SIZE, cell = 8;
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

const toon = (color: string | number, map: THREE.Texture | null = null, repeat: [number, number] = [6, 6], shiny = false, folds = false) => {
  let m: THREE.MeshToonMaterial | THREE.MeshPhongMaterial;
  if (map) {
    const t = map.clone();
    t.repeat.set(repeat[0], repeat[1]);
    // anisotropic + mipmapped sampling keeps stripes/checks from turning into moire at grazing angles
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
    m = new THREE.MeshToonMaterial({ map: t, gradientMap: gradient });
  } else {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradient });
    if (shiny) m.emissive = new THREE.Color(color).multiplyScalar(0.12);
  }
  return addRim(m, folds);
};

const outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
const syncOutline = () => outlineMat.color.set(STYLE.outlineColor);

// Mesh with an inverted-hull ink outline.
const inked = (geo: THREE.BufferGeometry, mat: THREE.Material, w = 0.012) => {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat);
  m.userData['pickable'] = true;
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
  const key = (i: number) => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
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
    if (o instanceof THREE.Mesh && typeof o.userData['ink'] === 'number') todo.push(o);
  });
  for (const m of todo) {
    const parentScale = new THREE.Vector3();
    m.getWorldScale(parentScale);
    const w = ((m.userData['ink'] as number) * STYLE.outline) / Math.max(0.001, parentScale.x);
    const geo = m.geometry.clone();
    smoothSeams(geo);
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const nor = geo.attributes['normal'] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, pos.getX(i) + nor.getX(i) * w, pos.getY(i) + nor.getY(i) * w, pos.getZ(i) + nor.getZ(i) * w);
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
    const a1 = ADULT_Y[i]!, a0 = ADULT_Y[i - 1]!;
    if (y <= a1) {
      const c0 = CHIBI_Y[i - 1]!, c1 = CHIBI_Y[i]!;
      return c0 + ((y - a0) / (a1 - a0)) * (c1 - c0);
    }
  }
  return CHIBI_Y[CHIBI_Y.length - 1]! + (y - ADULT_Y[ADULT_Y.length - 1]!) * 0.5;
};
const widen = (y: number) => {
  const w = STYLE.bodyWiden;
  return y < 1.4 ? w : y > 1.6 ? w - 0.1 : w - ((y - 1.4) / 0.2) * 0.1;
};
const FOOT_GROW = 0.24;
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
    const foot = !!o.userData['foot'];
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = widen(y);
      let x = pos.getX(i), z = pos.getZ(i);
      if (foot) {
        // chunkier feet and shoes: grown around each ankle, fading out up the shin so boots stay on the leg
        const f = 1 + FOOT_GROW * Math.max(0, Math.min(1, (0.36 - y) / 0.3));
        const cx = x >= 0 ? 0.14 : -0.14;
        x = cx + (x - cx) * f;
        z *= f;
      }
      pos.setXYZ(i, x * k, remapY(y) * (y < 1.52 ? STYLE.legLength : 1) + (y < 1.52 ? 0 : remapY(1.52) * (STYLE.legLength - 1)), z * k);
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
  const geo = new THREE.LatheGeometry(pts, opts.segs ?? 48, gap / 2, Math.PI * 2 - gap);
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
const limb = (a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, profile?: (t: number) => number) => {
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
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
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
const SHOULDER = (s: 1 | -1) => new THREE.Vector3((MALE ? 0.385 : 0.36) * s, 2.52, 0);
// arms hang closer to the body (they used to stick out like a paper doll's)
const WRIST = (s: 1 | -1) => new THREE.Vector3((MALE ? 0.5 : 0.47) * s, 1.6, 0.03);
const HIP = (s: 1 | -1) => new THREE.Vector3((MALE ? 0.15 : 0.155) * s, Y.crotch + 0.05, 0);
const ANKLE = (s: 1 | -1) => new THREE.Vector3(0.14 * s, Y.ankle, 0);
const lerp3 = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);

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
const FIT: Record<string, number> = { slim: 0.018, regular: 0.035, relaxed: 0.055, oversized: 0.085 };

// ---------------- builders ----------------
type Ctx = { root: THREE.Group; mat: (g: Garment, rep?: [number, number], extra?: string) => THREE.Material };

const addBody = (g: THREE.Group, skin: string, limbs?: string) => {
  const m = toon(skin);
  const lm = limbs ? toon(limbs) : m;
  const pts = TORSO.map(([y, r]) => V(r, y));
  pts.unshift(V(0.001, 1.46));
  g.add(inked(lathe(pts), m));
  for (const s of [1, -1] as const) {
    g.add(inked(limb(SHOULDER(s), WRIST(s), 0.075, 0.048), lm));
    const hand = new THREE.SphereGeometry(0.07, 16, 12);
    hand.scale(0.92, 1.12, 0.78);
    hand.translate(WRIST(s).x + 0.006 * s, WRIST(s).y - 0.065, WRIST(s).z);
    g.add(inked(hand, lm));
    g.add(inked(limb(HIP(s), ANKLE(s), 0.13, 0.058, (t) => 0.135 - 0.06 * t + 0.012 * Math.sin(t * Math.PI)), lm));
    const foot = new THREE.SphereGeometry(0.09, 16, 12);
    foot.scale(0.75, 0.45, 1.6);
    foot.translate(ANKLE(s).x, 0.05, 0.07);
    const footG = inked(foot, lm);
    footG.traverse((o) => (o.userData['foot'] = true));
    g.add(footG);
  }
  // neck
  g.add(inked(limb(new THREE.Vector3(0, 2.84, -0.01), new THREE.Vector3(0, 2.62, 0), 0.075, 0.085), m));
};

// ---- animals: ears on the head, a tail on the body ----
const addAnimalEars = (g: THREE.Group, l: Look) => {
  const sp = speciesOf(l);
  const fur = skinOf(l);
  const m = toon(fur);
  const inner = toon(sp.id === 'panda' ? '#2a2626' : sp.id === 'bunny' || sp.id === 'cat' ? '#f3b6c2' : sp.muzzle);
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
        g.add(inked(e, sp.id === 'fox' ? toon(fur) : m, 0.006));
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
        g.add(inked(e, toon(new THREE.Color(fur).multiplyScalar(0.72).getStyle()), 0.006));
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
        i.translate(0.12 * s - 0.005 * s, H + 0.5, 0.005);
        g.add(new THREE.Mesh(i, inner));
        break;
      }
      case 'bear':
      case 'panda': {
        const e = new THREE.SphereGeometry(0.095, 16, 12);
        e.scale(1, 1, 0.6);
        e.translate(0.24 * s, H + 0.25, -0.02);
        g.add(inked(e, sp.id === 'panda' ? toon('#2a2626') : m, 0.006));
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
          const b = new THREE.SphereGeometry(0.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
          b.scale(1.35, 0.32, 0.7);
          b.translate(0, H + 0.075, 0.12);
          g.add(inked(b, toon(new THREE.Color(fur).multiplyScalar(0.8).getStyle()), 0.006));
        }
        break;
      }
      default:
        break;
    }
  }
};

const addTail = (g: THREE.Group, l: Look) => {
  const sp = speciesOf(l);
  const fur = skinOf(l);
  const base = new THREE.Vector3(0, Y.hip - 0.1, -0.24);
  switch (sp.id) {
    case 'cat':
      g.add(inked(limb(base, new THREE.Vector3(0.18, Y.hip + 0.32, -0.46), 0.05, 0.04), toon(fur)));
      break;
    case 'dog':
      g.add(inked(limb(base, new THREE.Vector3(0.06, Y.hip + 0.22, -0.4), 0.05, 0.03), toon(fur)));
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
      g.add(inked(t, toon(sp.id === 'bunny' ? '#ffffff' : sp.id === 'panda' ? '#2a2626' : fur)));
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
  // features sit a little below the middle of the head: a bigger forehead reads younger and softer
  const FY = Y.head - 0.03;
  const UNDER = -0.0006;
  const head = new THREE.SphereGeometry(0.33, 40, 30);
  head.scale(1.04, 1.0, 0.95);
  head.translate(0, Y.head, 0.02);
  // faces stay evenly lit: a terminator line across the cheeks reads as a render artefact
  const headMat = toon(skin) as THREE.MeshToonMaterial;
  headMat.gradientMap = faceGradient();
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
    new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const faceZ = (x: number, y: number) => {
    const nx = x / 0.343, ny = (y - Y.head) / 0.33;
    return 0.02 + 0.3135 * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) + 0.003;
  };
  // Face features are flat 2D shapes draped onto the head: every vertex is projected onto the
  // skin, so layers (iris over sclera over shadow) never tilt into each other or into the head.
  // (They used to be flat planes aimed roughly outward, which cut eyes and lashes in half.)
  const onFace = (geoIn: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, rot = 0, lift = 0) => {
    let geo = geoIn;
    if (geoIn instanceof THREE.PlaneGeometry && geoIn.parameters.widthSegments === 1) {
      // a one-quad plane would be a straight chord through the curved face
      geo = new THREE.PlaneGeometry(geoIn.parameters.width, geoIn.parameters.height, 10, 3);
      geoIn.dispose();
    }
    const pos = geo.attributes['position'] as THREE.BufferAttribute;
    const c = Math.cos(rot), sn = Math.sin(rot);
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i), dy = pos.getY(i);
      const vx = x + dx * c - dy * sn;
      const vy = y + dx * sn + dy * c;
      // everything sits a hair above the tinted under-layers (eyeshadow, blush), which pass UNDER
      pos.setXYZ(i, vx, vy, faceZ(vx, vy) + lift + 0.0006);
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
  // animal face markings go down first so eyes, nose and mouth draw on top of them.
  // (a disc with radial rings: a plain fan circle this wide sags under the curved skin)
  if (animal) {
    const disc = (r: number) => new THREE.RingGeometry(0.0001, r, 36, 8);
    if (sp.id === 'panda')
      for (const s of [1, -1]) onFace(disc(0.095).scale(0.9, 1.15, 1), basic('#2a2626'), 0.13 * s, FY - 0.03, -0.5 * s);
    if (sp.id === 'gorilla') onFace(disc(0.2).scale(1.25, 1.05, 1), basic(sp.muzzle), 0, FY - 0.04);
    if (sp.id !== 'frog' && sp.id !== 'gorilla') onFace(disc(0.12).scale(1.3, 0.85, 1), basic(sp.muzzle), 0, FY - 0.12, 0, 0.0004);
  }
  const face = l.face ?? 'neutral';
  const ey = FY - 0.01;
  for (const s of [1, -1] as const) {
    const ex = 0.136 * s;
    if (l.shadow !== null) onFace(new THREE.RingGeometry(0.0001, 0.085, 24, 5).scale(1, 0.55, 1), basic(SHADOW_COLORS[l.shadow]!, 0.75), ex, ey + 0.06, 0, UNDER);
    if (l.blush !== null && face !== 'dead')
      onFace(new THREE.RingGeometry(0.0001, 0.055, 20, 4).scale(1.4, 0.75, 1), basic(BLUSH_COLORS[l.blush]!, 0.6 * STYLE.blushStrength), 0.224 * s, FY - 0.134, 0, UNDER);
    // eyes by expression (big chibi eyes)
    // discs get radial rings: a plain fan this wide sags under the curved skin, which showed as a skin-coloured nick in the eye
    const big = (r: number) => new THREE.RingGeometry(0.0001, r * STYLE.eyeSize, 28, 6).scale(0.82, 1.12, 1);
    // layered anime-style eye: dark sclera rim, coloured iris with a lighter lower half,
    // pupil, two highlights and a heavy upper lash line.
    const richEye = (r0In: number) => {
      const r0 = MALE ? r0In * 0.88 : r0In;
      const r = r0 * STYLE.eyeSize;
      const iris = new THREE.Color(EYE_COLORS[l.eye ?? 0] ?? STYLE.eyeColor);
      onFace(big(r0 * 1.06), ink, ex, ey);
      onFace(big(r0 * 0.86), basic(iris), ex, ey - r * 0.04, 0, 0.001);
      onFace(new THREE.CircleGeometry(r * 0.62, 24, Math.PI, Math.PI).scale(0.82, 0.9, 1), basic(iris.clone().lerp(new THREE.Color('#ffffff'), 0.35)), ex, ey - r * 0.12, 0, 0.0015);
      onFace(big(r0 * 0.42), ink, ex, ey - r * 0.02, 0, 0.002);
      onFace(new THREE.CircleGeometry(r * 0.24, 14), white, ex + r * 0.28 * s, ey + r * 0.38, 0, 0.003);
      onFace(new THREE.CircleGeometry(r * 0.13, 10), white, ex - r * 0.3 * s, ey - r * 0.42, 0, 0.003);
      if (STYLE.lashes && !MALE) {
        onFace(new THREE.RingGeometry(r * 0.98, r * 1.24, 28, 1, Math.PI * 0.08, Math.PI * 0.84).scale(0.86, 1.12, 1), ink, ex, ey, 0, 0.0025);
        onFace(new THREE.PlaneGeometry(r * 0.5, r * 0.14), ink, ex + r * 0.92 * s, ey + r * 0.72, 0.55 * s, 0.0025);
      }
    };
    const eye0 = g.children.length;
    switch (face) {
      case 'dead':
        onFace(new THREE.PlaneGeometry(0.1, 0.016), ink, ex, ey);
        break;
      case 'smug': {
        // half-lidded: only the lower half of the eye is drawn, under a heavy straight lid line
        const r = 0.062 * STYLE.eyeSize;
        onFace(new THREE.CircleGeometry(r, 28, Math.PI, Math.PI).scale(0.9, 1.0, 1), ink, ex, ey + 0.012, 0.12 * -s);
        onFace(new THREE.CircleGeometry(0.015, 12), white, ex + 0.02, ey - 0.012, 0, 0.001);
        onFace(new THREE.PlaneGeometry(r * 2.15, 0.016), ink, ex, ey + 0.012, 0.12 * -s, 0.0015);
        break;
      }
      case 'panic':
        onFace(big(0.068), white, ex, ey);
        onFace(new THREE.RingGeometry(0.066 * STYLE.eyeSize, 0.078 * STYLE.eyeSize, 28).scale(0.82, 1.12, 1), ink, ex, ey, 0, 0.001);
        onFace(new THREE.CircleGeometry(0.016, 12), ink, ex, ey, 0, 0.002);
        break;
      case 'cry':
        onFace(new THREE.RingGeometry(0.045, 0.06, 20, 1, 0, Math.PI), ink, ex, ey - 0.02);
        onFace(new THREE.PlaneGeometry(0.035, 0.2), basic('#7fc4f0', 0.85), ex, ey - 0.12, 0, 0.001);
        break;
      case 'derp': {
        const r = s === 1 ? 0.075 : 0.04;
        onFace(big(r), white, ex, ey);
        onFace(new THREE.RingGeometry((r - 0.004) * STYLE.eyeSize, (r + 0.01) * STYLE.eyeSize, 28).scale(0.82, 1.12, 1), ink, ex, ey, 0, 0.001);
        onFace(new THREE.CircleGeometry(r * 0.35, 12), ink, ex + (s === 1 ? 0.03 : -0.01), ey + (s === 1 ? -0.02 : 0.01), 0, 0.002);
        break;
      }
      case 'sparkle': {
        richEye(0.072);
        onFace(starGeo(0.026), white, ex - 0.012 * s, ey + 0.005, 0, 0.004);
        onFace(starGeo(0.04), basic('#f4c542'), ex + 0.105 * s, ey + 0.105, 0, 0.001);
        break;
      }
      case 'wink':
        if (s === -1) onFace(new THREE.RingGeometry(0.045, 0.06, 20, 1, 0, Math.PI), ink, ex, ey - 0.02);
        else richEye(0.064);
        break;
      default:
        richEye(0.064);
    }
    // open eyes blink: everything drawn for this eye is squashed toward its own middle for a moment
    if (face !== 'dead' && face !== 'cry' && !(face === 'wink' && s === -1)) for (const o of g.children.slice(eye0)) o.userData['blinkY'] = ey;
    if (l.liner && face !== 'dead' && face !== 'cry') onFace(new THREE.PlaneGeometry(0.06, 0.016), ink, ex + 0.07 * s, ey + 0.045, 0.6 * s, 0.002);
    // brows
    const bw = l.brows === 'b_bold' ? 0.032 : l.brows === 'b_thin' ? 0.01 : 0.02;
    let tilt = l.brows === 'b_arch' ? 0.25 : l.brows === 'b_worried' ? -0.35 : 0.1;
    if (face === 'panic' || face === 'cry') tilt = -0.4;
    if (face === 'smug') tilt = s === 1 ? 0.35 : -0.05;
    onFace(new THREE.PlaneGeometry(0.11, bw), basic(new THREE.Color(hair).multiplyScalar(0.75)), ex, ey + 0.13 + (face === 'panic' ? 0.03 : 0), tilt * s, 0.002);
    if (l.freckles)
      for (const [dx, dy] of [[0.19, -0.115], [0.22, -0.13], [0.25, -0.11], [0.205, -0.15]] as const)
        onFace(new THREE.CircleGeometry(0.008, 8), basic(new THREE.Color(skin).multiplyScalar(0.62)), dx * s, FY + dy, 0, 0.001);
  }
  if (face === 'panic') {
    const drop = new THREE.SphereGeometry(0.04, 12, 10);
    drop.scale(0.7, 1.2, 0.5);
    drop.translate(0.3, FY + 0.16, 0.2);
    g.add(new THREE.Mesh(drop, toon('#8fd0f5')));
  }
  // drawn details: blush hatching and a tiny nose
  if (l.blush !== null && face !== 'dead') {
    const hatch = basic(new THREE.Color(BLUSH_COLORS[l.blush]!).multiplyScalar(0.62), Math.min(1, 0.85 * STYLE.blushStrength + 0.2));
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) onFace(new THREE.PlaneGeometry(0.008, 0.042), hatch, 0.224 * s + (i - 1) * 0.026, FY - 0.136, -0.45, 0.0012);
  }
  if (!animal) onFace(new THREE.CircleGeometry(0.011, 10).scale(1.3, 0.8, 1), basic(new THREE.Color(skin).multiplyScalar(0.72)), 0, FY - 0.085, 0, 0.0008);
  else if (sp.id === 'frog') {
    for (const s of [1, -1]) onFace(new THREE.CircleGeometry(0.009, 8), ink, 0.03 * s, FY - 0.08, 0, 0.0008);
  } else {
    // animal nose: a soft upside-down triangle, plus whiskers on cats and foxes
    const nose = new THREE.Shape();
    nose.moveTo(-0.034, 0.012);
    nose.quadraticCurveTo(0, 0.024, 0.034, 0.012);
    nose.quadraticCurveTo(0.012, -0.022, 0, -0.026);
    nose.quadraticCurveTo(-0.012, -0.022, -0.034, 0.012);
    onFace(new THREE.ShapeGeometry(nose, 6), basic(sp.id === 'bunny' ? '#e98aa0' : '#2a2222'), 0, FY - 0.075, 0, 0.0012);
    if (sp.id === 'cat' || sp.id === 'fox')
      for (const s of [1, -1]) for (const k of [-1, 1]) onFace(new THREE.PlaneGeometry(0.11, 0.006), ink, 0.2 * s, FY - 0.105 + k * 0.02, k * 0.12 * s, 0.0012);
  }
  // mouth
  const lipC = LIP_COLORS[l.lips] ?? LIP_COLORS[0]!;
  const my = FY - 0.15;
  switch (face) {
    case 'panic':
    case 'sparkle':
      onFace(new THREE.CircleGeometry(0.05, 20).scale(1, face === 'panic' ? 1.2 : 0.75, 1), basic('#5a2224'), 0, my);
      onFace(new THREE.RingGeometry(0.05, 0.062, 20).scale(1, face === 'panic' ? 1.2 : 0.75, 1), basic(lipC), 0, my, 0, 0.001);
      break;
    case 'dead':
      onFace(new THREE.PlaneGeometry(0.06, 0.012), ink, 0, my);
      break;
    case 'smug':
      onFace(new THREE.RingGeometry(0.04, 0.054, 20, 1, Math.PI * 1.1, Math.PI * 0.6), basic(lipC), 0.03, my + 0.02);
      break;
    case 'cry':
      onFace(new THREE.RingGeometry(0.035, 0.05, 20, 1, 0.2, Math.PI - 0.4), basic(lipC), 0, my - 0.03);
      break;
    case 'derp':
      onFace(new THREE.PlaneGeometry(0.09, 0.016), ink, 0, my, 0.1);
      onFace(new THREE.CircleGeometry(0.03, 16).scale(1, 1.3, 1), basic('#e8708a'), 0.02, my - 0.03, 0, 0.001);
      break;
    default:
      onFace(new THREE.RingGeometry(0.035, 0.05, 20, 1, Math.PI * 1.15, Math.PI * 0.7), basic(lipC), 0, my + 0.025);
  }
};

// ---- hair ----
const capGeo = (r: number, phiLen: number, thetaLen: number, thetaStart = 0) => {
  const geo = new THREE.SphereGeometry(r, 32, 20, 0, phiLen, thetaStart, thetaLen);
  geo.scale(1, 1.1, 0.98);
  return geo;
};
const addHair = (g: THREE.Group, l: Look) => {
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
      // tips stay fairly wide so a fringe reads as soft scallops, not spikes
      const taper = 0.46 + 0.54 * Math.pow((vy + 1) / 2, 0.7);
      pos.setXYZ(i, pos.getX(i) * w * taper, vy * len, pos.getZ(i) * 0.035 + Math.pow(Math.max(0, -vy), 2) * 0.03);
    }
    geo.computeVertexNormals();
    geo.rotateZ(tilt);
    geo.rotateY(ang);
    geo.translate(Math.sin(ang) * 0.345, y, Math.cos(ang) * 0.32);
    g.add(inked(geo, m, 0.003));
  };
  // under a hat the fringe tucks under the brim instead of poking through the crown
  const hatted = l.acc.some((a) => {
    const it = itemById(a.id);
    return it?.base === 'hat' && ['cap', 'beanie', 'beret', 'bucket', 'fedora', 'wide'].includes(it.p['type'] ?? '');
  });
  const fringe = (n: number, spread: number, len: number, part = 0) => {
    const dy = hatted ? -0.1 : 0;
    const k = hatted ? 0.6 : 1;
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1) - 0.5;
      const a = t * spread + part;
      lock(a, Y.head + 0.2 + dy - Math.abs(t) * 0.05, len * k * (1 - Math.abs(t) * 0.35) * (i % 2 ? 0.88 : 1), 0.095, -t * 0.55);
    }
  };
  // shared cap (front hairline at forehead) with an anime-style shine: a broken band of
  // light dashes across the crown, which reads as drawn hair instead of a plastic shell
  const shineMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).offsetHSL(0, 0.06, 0.13), side: THREE.DoubleSide });
  const shine = (r: number, rotX: number, y: number, z: number) => {
    if (hatted) return;
    const dashes: [number, number][] = [[-0.95, 0.32], [-0.55, 0.42], [-0.06, 0.3], [0.3, 0.38], [0.74, 0.22]];
    for (const [a0, len] of dashes) {
      // phi 0 faces +z after the -PI/2 offset; theta band sits above the fringe roots
      const geo = new THREE.SphereGeometry(r * 1.012, 10, 3, Math.PI / 2 + a0 - len / 2, len, Math.PI * 0.298, Math.PI * 0.019);
      geo.scale(1, 1.1, 0.98);
      geo.rotateX(rotX);
      geo.translate(0, y, z);
      const m2 = new THREE.Mesh(geo, shineMat);
      m2.userData['noInk'] = true;
      g.add(m2);
    }
  };
  const cap = () => {
    const geo = capGeo(0.355, Math.PI * 2, Math.PI * 0.48);
    geo.rotateX(-0.28);
    at(geo, 0, Y.head + 0.02, -0.01);
    shine(0.355, -0.28, Y.head + 0.02, -0.01);
  };
  switch (l.hair) {
    case 'h_bob': {
      cap();
      fringe(7, 1.5, 0.11);
      const bob = lathe([V(0.001, 0.32), V(0.32, 0.25), V(0.385, 0.08), V(0.395, -0.08), V(0.375, -0.2), V(0.33, -0.255), V(0.3, -0.25)], { depth: 0.95, gap: 1.6, segs: 72 });
      const pos = bob.attributes['position'] as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const a = Math.atan2(x, z);
        const below = Math.max(0, Math.min(1, (0.15 - y) / 0.4));
        // grooves between strands, deeper toward the ends
        const groove = 1 + 0.035 * below * Math.sin(a * 22);
        // scalloped ends: each strand bundle ends at its own length
        const scal = below > 0.85 ? -0.03 * Math.pow(Math.abs(Math.sin(a * 5.5)), 0.6) : 0;
        pos.setXYZ(i, x * groove, y + scal, z * groove);
      }
      bob.computeVertexNormals();
      at(bob, 0, Y.head, -0.02);
      // a few loose locks at the cheeks break the straight side edge
      for (const sg of [1, -1]) for (let i = 0; i < 2; i++) lock(sg * (1.05 + i * 0.3), Y.head - 0.1 - i * 0.02, 0.16, 0.085, sg * 0.12);
      break;
    }
    case 'h_long': {
      cap();
      fringe(5, 1.3, 0.1, 0.15);
      at(lathe([V(0.001, 0.32), V(0.33, 0.24), V(0.38, 0.0), V(0.36, -0.3), V(0.38, -0.55), V(0.3, -0.6)], { depth: 0.75, gap: 1.9 }), 0, Y.head, -0.05);
      break;
    }
    case 'h_pony': {
      cap();
      fringe(4, 0.9, 0.08, -0.2);
      const tail = limb(new THREE.Vector3(0, Y.head + 0.28, -0.32), new THREE.Vector3(0, Y.head - 0.55, -0.42), 0.09, 0.04, (t) => 0.06 + 0.07 * Math.sin(Math.PI * Math.min(1, t * 1.2)));
      g.add(inked(tail, m, 0.01));
      const band = new THREE.TorusGeometry(0.06, 0.02, 8, 16);
      band.rotateX(Math.PI / 2.5);
      band.translate(0, Y.head + 0.26, -0.33);
      g.add(new THREE.Mesh(band, toon(new THREE.Color(c).multiplyScalar(0.5).getStyle())));
      break;
    }
    case 'h_bun': {
      cap();
      for (const sg of [1, -1]) lock(1.15 * sg, Y.head - 0.0, 0.14, 0.05, -0.15 * sg);
      at(new THREE.SphereGeometry(0.17, 20, 16), 0, Y.head + 0.4, -0.08);
      break;
    }
    case 'h_curls': {
      const pts: [number, number, number, number][] = [];
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const ring = i % 2 === 0 ? 0.38 : 0.33;
        pts.push([Math.sin(a) * ring, 0.05 + Math.cos(a) * ring * 0.95, -0.12 + (i % 3) * 0.05, 0.13 + (i % 3) * 0.02]);
      }
      for (let i = 0; i < 10; i++) {
        const a = -0.9 + (i / 9) * 1.8;
        pts.push([Math.sin(a) * 0.26, 0.24 + Math.cos(a) * 0.08, 0.2, 0.08]);
      }
      for (const [x, y, z, r] of pts) at(new THREE.SphereGeometry(r, 12, 10), x, Y.head + y, z);
      break;
    }
    case 'h_crew': {
      // short back & sides, a little volume on top
      const geo = capGeo(0.352, Math.PI * 2, Math.PI * 0.5);
      geo.rotateX(-0.18);
      at(geo, 0, Y.head + 0.01, -0.01);
      fringe(7, 1.3, 0.05);
      break;
    }
    case 'h_side': {
      cap();
      // swept fringe: locks lean to one side
      for (let i = 0; i < 6; i++) lock(-0.75 + i * 0.27, Y.head + 0.2 - i * 0.008, 0.1 + i * 0.012, 0.1, 0.55);
      break;
    }
    case 'h_mop': {
      cap();
      // curtain bangs parted in the middle
      for (const sg of [1, -1]) for (let i = 0; i < 3; i++) lock(sg * (0.18 + i * 0.28), Y.head + 0.19 - i * 0.02, 0.15 + i * 0.02, 0.1, -sg * 0.35);
      break;
    }
    case 'h_buzz': {
      const geo = capGeo(0.345, Math.PI * 2, Math.PI * 0.47);
      geo.rotateX(-0.22);
      at(geo, 0, Y.head + 0.005, -0.005);
      break;
    }
    case 'h_pixie': {
      const geo = capGeo(0.36, Math.PI * 2, Math.PI * 0.42);
      geo.rotateX(-0.2);
      at(geo, 0, Y.head + 0.02, -0.02);
      const fringe = new THREE.SphereGeometry(0.16, 16, 10);
      fringe.scale(1.4, 0.5, 0.7);
      fringe.rotateZ(0.3);
      at(fringe, 0.08, Y.head + 0.24, 0.2);
      break;
    }
    case 'h_braids': {
      cap();
      fringe(6, 1.3, 0.09);
      for (const s of [1, -1]) {
        for (let i = 0; i < 4; i++) {
          const b = new THREE.SphereGeometry(0.07, 12, 10);
          b.scale(1, 1.2, 1);
          at(b, 0.3 * s, Y.head - 0.2 - i * 0.12, 0.06);
        }
      }
      break;
    }
    case 'h_wolf': {
      cap();
      fringe(6, 1.6, 0.15);
      for (let i = 0; i < 14; i++) {
        const a = Math.PI * 0.55 + (i / 13) * Math.PI * 0.9;
        const cone = new THREE.ConeGeometry(0.09, 0.42, 8);
        cone.rotateX(Math.PI);
        cone.rotateZ(Math.sin(a) * -0.3);
        at(cone, Math.sin(a) * 0.33, Y.head - 0.12, Math.cos(a) * 0.3);
      }
      break;
    }
    default:
      cap();
  }
};


// Rolled hem / cuff: a thin ring that makes a tube read as fabric with an edge.
const hemRing = (r: number, y: number, mat: THREE.Material, opts: { x?: number; z?: number; depth?: number; tube?: number; axis?: THREE.Vector3 } = {}) => {
  const geo = new THREE.TorusGeometry(r, opts.tube ?? 0.02, 8, 48);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, 1, opts.depth ?? 0.74);
  if (opts.axis) {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), opts.axis.clone().normalize());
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
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 6 });
  geo.translate(0, 0, -depth / 2);
  return geo;
};

// ---- garments ----
const sleeve = (g: THREE.Group, mat: THREE.Material, kind: string, extraR = 0.03) => {
  const t: Record<string, number> = { cap: 0.12, short: 0.28, elbow: 0.45, '3q': 0.7, long: 1.02 };
  for (const s of [1, -1] as const) {
    const a = SHOULDER(s).clone().add(new THREE.Vector3(-0.02 * s, 0.06, 0));
    if (kind === 'puff') {
      const p = new THREE.SphereGeometry(0.16, 20, 14);
      p.scale(1, 1.1, 0.95);
      p.translate(SHOULDER(s).x + 0.04 * s, 2.44, 0);
      g.add(inked(p, mat));
      continue;
    }
    if (kind === 'bell') {
      g.add(inked(limb(a, lerp3(SHOULDER(s), WRIST(s), 1.0), 0, 0, (x) => 0.1 + 0.08 * x * x), mat));
      continue;
    }
    const len = t[kind];
    if (!len) continue;
    const b = lerp3(SHOULDER(s), WRIST(s), Math.min(1.02, len));
    const re = 0.068 + extraR * 0.45;
    g.add(inked(limb(a, b, 0.092 + extraR * 0.55, re), mat));
    const ra = 0.092 + extraR * 0.55;
    const rEnd = ra + (re - ra) * 1;
    g.add(hemRing(rEnd, b.y, darker(mat), { x: b.x, z: b.z, depth: 1, tube: 0.016, axis: new THREE.Vector3().subVectors(a, b) }));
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
      return 2.69;
    case 'v':
    case 'scoop':
    case 'square':
    case 'sweetheart':
    case 'boat':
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

const torsoShell = (bottom: number, top: number, add: number, flare = 0): THREE.Vector2[] => {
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

const buildTop = (ctx: Ctx, gm: Garment, p: Record<string, string>, opts: { outer?: boolean; len?: string; overBottom?: boolean; zipped?: boolean } = {}) => {
  const g = new THREE.Group();
  const extra = [p['knit'] ? 'knit' : '', p['denim'] ? 'denim' : '', p['quilt'] || p['puffer'] ? 'quilt' : '', p['texture'] === 'cord' ? 'cord' : ''].join(',');
  const mat = ctx.mat(gm, [8, 4], extra);
  const fit = FIT[p['fit'] ?? 'regular'] ?? 0.035;
  // outerwear always clears the bulkiest top (oversized hoodie + pocket) so nothing pokes through
  const add = (opts.outer ? Math.max(fit, 0.085) + 0.055 : Math.max(opts.overBottom ? 0.05 : 0, fit)) + (p['puffer'] ? 0.05 * Number(p['puffer'] === '2' ? 2 : 1) : 0);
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
    const shell = new THREE.Mesh(lathe(pts, { gap: 0.85, depth: 0.74 }), shellMat);
    shell.userData['pickable'] = true;
    g.add(shell);
  } else g.add(inked(lathe(pts, { depth: 0.74 }), mat));
  // straps for cami/halter
  if (neck === 'cami' || neck === 'halter') {
    for (const s of [1, -1]) {
      const strap = limb(new THREE.Vector3(0.14 * s, 2.47, 0.14), new THREE.Vector3(neck === 'halter' ? 0.05 * s : 0.16 * s, 2.66, 0.02), 0.012, 0.012);
      g.add(new THREE.Mesh(strap, mat));
    }
  }
  if (neck === 'oneshoulder') g.add(inked(limb(new THREE.Vector3(-0.2, 2.45, 0.08), new THREE.Vector3(-0.27, 2.62, 0), 0.06, 0.05), mat));
  // collars & hoods
  const collar = opts.outer ? p['collar'] : neck;
  if (collar === 'hood') {
    const hood = new THREE.TorusGeometry(0.2, 0.08, 10, 24, Math.PI * 1.4);
    hood.rotateX(Math.PI / 2);
    hood.rotateY(Math.PI * 0.8);
    hood.scale(1, 1, 0.8);
    hood.translate(0, 2.72, -0.06);
    g.add(inked(hood, mat));
  } else if (collar === 'collar' || collar === 'polo' || collar === 'point') {
    // shirt collar: two soft pointed flaps resting on the collarbone
    for (const sgn of [1, -1]) {
      const flap = softShape([[0, 0], [0.15, 0.02], [0.12, -0.1], [0.03, -0.12]]);
      flap.rotateY(sgn === 1 ? -0.5 : Math.PI + 0.5);
      flap.rotateX(-0.55);
      flap.translate(0.03 * sgn, 2.69, 0.1 + add * 0.4);
      g.add(inked(flap, mat, 0.005));
    }
  } else if (collar === 'notch' || collar === 'peak' || collar === 'wide' || collar === 'shawl' || collar === 'biker') {
    // lapels lying on the chest, either side of the opening
    const wide = collar === 'wide' || collar === 'peak' || collar === 'shawl' ? 0.05 : 0;
    for (const sgn of [1, -1]) {
      const lap = softShape([[0, 0], [0.1 + wide, 0.04], [0.14 + wide, -0.06], [0.02, -0.42]], 0.01);
      if (sgn === -1) lap.scale(-1, 1, 1);
      lap.rotateY(0.35 * sgn);
      lap.translate(0.06 * sgn, 2.62, (torsoR(2.4) + add) * 0.74 + 0.02);
      g.add(inked(lap, darker(mat, 0.92), 0.005));
    }
  } else if (collar === 'turtle' || collar === 'mock' || collar === 'stand' || collar === 'rib' || collar === 'balmacaan') {
    const h = collar === 'turtle' ? 0.22 : 0.12;
    g.add(inked(limb(new THREE.Vector3(0, 2.66 + h, -0.01), new THREE.Vector3(0, 2.64, 0), 0.105 + add * 0.3, 0.12 + add * 0.3), mat));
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
  sleeve(g, mat, p['sleeve'] ?? (opts.outer ? 'long' : 'short'), add);
  if (!p['peplum'] && neck !== 'strapless') {
    const hr = torsoR(Math.max(1.48, bottom)) + add + (bottom < 1.48 ? (1.48 - bottom) * 0.12 : 0);
    void hr;
  }
  if (p['cape']) {
    const cape = lathe([V(0.62, Math.max(1.4, bottom)), V(0.5, 2.3), V(0.16, 2.66)], { depth: 0.7 });
    g.add(inked(cape, mat));
  }
  // details
  const detailMat = new THREE.MeshBasicMaterial({ color: INK });
  if (fastened && (p['buttons'] || p['close'] === 'single' || p['close'] === 'button' || p['neck'] === 'henley')) {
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
    z.translate(0, (2.6 + Math.max(bottom, 1.5)) / 2, (torsoR(2.1) + add) * 0.74 + 0.01);
    g.add(new THREE.Mesh(z, detailMat));
  }
  if (p['belt']) {
    // belt hugs the garment surface instead of floating as a ring
    const b = lathe(torsoShell(1.91, 1.99, add + 0.014), { depth: 0.74 });
    g.add(inked(b, ctx.mat({ ...gm, pattern: 'solid', color: gm.color }, [1, 1], 'dark')));
  }
  if (p['pocket'] === 'kangaroo') {
    const pk = new THREE.BoxGeometry(0.34, 0.16, 0.02);
    pk.translate(0, Math.max(bottom, 1.6) + 0.14, (torsoR(1.75) + add) * 0.74 + 0.005);
    g.add(inked(pk, mat, 0.006));
  }
  if (p['rib'] === 'hem' || p['rib'] === 'all') {
    g.add(inked(lathe(torsoShell(bottom - 0.01, bottom + 0.07, add + 0.008), { depth: 0.74 }), ctx.mat(gm, [24, 1], 'knit')));
  }
  if (p['fur'] === 'all') g.scale.set(1.04, 1, 1.06);
  ctx.root.add(g);
};

const legProfile = (leg: string, top: number, bottom: number) => (t: number) => {
  // t: 0 at hip, 1 at hem
  const thigh = 0.165;
  switch (leg) {
    case 'skinny':
    case 'skin':
      return 0.142 - 0.075 * t + 0.008;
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
    case 'relaxed':
      return 0.18 - 0.02 * t;
    default:
      void top;
      void bottom;
      return thigh - 0.02 * t;
  }
};

const buildPants = (ctx: Ctx, gm: Garment, p: Record<string, string>, cap = 9) => {
  const g = new THREE.Group();
  const extra = [p['denim'] ? 'denim' : '', p['knit'] ? 'knit' : '', p['texture'] === 'cord' ? 'cord' : ''].join(',');
  const mat = ctx.mat(gm, [4, 8], extra);
  const rise = Math.max(1.5, Math.min(cap, p['rise'] === 'low' ? 1.72 : p['rise'] === 'high' ? 2.0 : 1.88));
  const len = p['len'] ?? 'full';
  const hemY = LEN[len] ?? 0.05;
  // seat
  g.add(inked(lathe(torsoShell(1.42, rise, p['leg'] === 'skin' ? 0.012 : 0.03), { depth: 0.74 }), mat));
  const leg = p['leg'] ?? 'straight';
  for (const s of [1, -1] as const) {
    const a = HIP(s).clone().add(new THREE.Vector3(0.01 * s, 0.02, 0));
    const t = (Y.crotch - hemY) / (Y.crotch - Y.ankle);
    const b = lerp3(HIP(s), ANKLE(s), Math.min(1.02, t));
    b.y = hemY;
    const prof = legProfile(leg, a.y, b.y);
    g.add(inked(limb(a, b, 0, 0, (u) => prof(u * Math.min(1, t))), mat));
    if (leg !== 'jogger') g.add(hemRing(prof(Math.min(1, t)) + 0.004, b.y + 0.012, darker(mat), { x: b.x, z: b.z, depth: 1, tube: 0.016 }));
    else g.add(hemRing(0.085, b.y + 0.03, darker(mat, 0.9), { x: b.x, z: b.z, depth: 1, tube: 0.03 }));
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
  if (p['drawstring']) {
    const d = new THREE.BoxGeometry(0.01, 0.14, 0.01);
    d.translate(0.03, rise - 0.1, torsoR(rise) * 0.74 + 0.03);
    g.add(new THREE.Mesh(d, toon('#f4efe6')));
  }
  ctx.root.add(g);
};

const skirtProfile = (shape: string, top: number, hem: number): THREE.Vector2[] => {
  const pts: THREE.Vector2[] = [];
  const N = 20;
  const hipR = 0.36;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const y = top - (top - hem) * t;
    let r: number;
    const base = Math.max(torsoR(Math.max(1.48, Math.min(y, top))) + 0.03, y < 1.55 ? hipR : 0);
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
        r = y > 0.8 ? (y > 1.6 ? base : hipR - (1.6 - y) * 0.12) : 0.27 + (0.8 - y) * 0.6;
        break;
      case 'tiered': {
        const tier = Math.floor(t * 3);
        r = (y > 1.7 ? base : hipR + (1.7 - y) * 0.22) + ((t * 3) % 1) * 0.06 + tier * 0.01;
        break;
      }
      case 'bubble':
        r = y > 1.7 ? base : hipR + Math.sin(((1.7 - y) / (1.7 - hem)) * Math.PI) * 0.12;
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

const buildSkirt = (ctx: Ctx, gm: Garment, p: Record<string, string>, top = 1.98) => {
  const extra = [p['denim'] ? 'denim' : '', p['knit'] ? 'knit' : ''].join(',');
  const mat = ctx.mat(gm, [8, 4], extra);
  const hem = LEN[p['len'] ?? 'mini'] ?? 1.3;
  const pts = skirtProfile(p['shape'] ?? 'straight', top, hem);
  const shiny = p['sheen'] === '1' || p['sheen'] === 'leather';
  const m = shiny ? toon(col(gm.color), null, [1, 1], true) : mat;
  ctx.root.add(inked(lathe(pts, { depth: 0.8, pleats: p['pleats'] === 'all' ? 28 : 0, gap: p['slit'] === 'front' ? 0.15 : 0 }), m));
  const first = pts[pts.length - 1]!;
  void first;
};

const buildDress = (ctx: Ctx, gm: Garment, p: Record<string, string>, base: string) => {
  const bodice = p['bodice'] ?? 'crew';
  const neckMap: Record<string, string> = {
    tee: 'crew', crew: 'crew', v: 'v', square: 'square', cami: 'cami', shirt: 'collar', wrap: 'v', halter: 'halter',
    offshoulder: 'offshoulder', oneshoulder: 'oneshoulder', strapless: 'strapless', shirred: 'square', turtle: 'turtle',
    hood: 'hood', polo: 'polo', scoop: 'scoop', sweetheart: 'sweetheart', cowl: 'scoop', corset: 'sweetheart',
    blazer: 'collar', trench: 'collar', pinafore: 'square', bib: 'square', collar: 'collar',
  };
  const waist = p['waist'] === 'empire' ? 2.2 : 1.95;
  if (base === 'set') {
    // co-ord sets: map to a top + bottom pair
    const top = p['top'] ?? '';
    const bot = p['bottom'] ?? '';
    if (top.includes('blazer') || top.includes('jacket')) {
      buildTop(ctx, gm, { len: 'hip', fit: 'regular', sleeve: 'long', neck: 'crew' }, {});
      buildTop(ctx, gm, { len: 'hip', collar: top.includes('blazer') ? 'notch' : 'stand', close: top.includes('track') ? 'zip' : 'single', sidestripe: top.includes('track') ? '1' : '' }, { outer: true });
    } else {
      buildTop(ctx, gm, { len: top.includes('crop') ? 'crop' : 'hip', sleeve: 'long', neck: top.includes('shirt') ? 'collar' : 'crew', knit: top.includes('knit') ? '1' : '', buttons: top.includes('shirt') ? '1' : '' });
    }
    if (bot.includes('skirt')) buildSkirt(ctx, gm, { shape: 'pencil', len: 'midi', knit: bot.includes('knit') ? '1' : '' });
    else buildPants(ctx, gm, { rise: 'high', leg: bot.includes('wide') ? 'wide' : 'straight', len: 'full', sidestripe: bot.includes('track') ? '1' : '' });
    return;
  }
  if (p['undertee']) buildTop(ctx, { ...gm, color: 17, pattern: 'solid' }, { len: 'hip', sleeve: 'short', neck: 'crew' });
  const bodiceP: Record<string, string> = {
    len: 'waist',
    fit: bodice === 'tee' || bodice === 'hood' ? 'relaxed' : 'slim',
    neck: neckMap[bodice] ?? 'crew',
    sleeve: p['sleeve'] ?? (bodice === 'tee' ? 'short' : 'none'),
    knit: p['knit'] ?? '',
    denim: p['denim'] ?? '',
    buttons: bodice === 'shirt' || bodice === 'blazer' || bodice === 'trench' ? '1' : '',
    belt: p['belt'] ?? '',
  };
  if (bodice === 'bib') {
    const bib = new THREE.BoxGeometry(0.34, 0.36, 0.03);
    bib.translate(0, 2.1, torsoR(2.1) * 0.74 + 0.04);
    ctx.root.add(inked(bib, ctx.mat(gm, [2, 2], p['denim'] ? 'denim' : '')));
    for (const s of [1, -1]) ctx.root.add(new THREE.Mesh(limb(new THREE.Vector3(0.14 * s, 2.28, 0.2), new THREE.Vector3(0.16 * s, 2.62, -0.05), 0.02, 0.02), ctx.mat(gm, [1, 1])));
  } else {
    buildTop(ctx, gm, { ...bodiceP, len: waist > 2 ? 'bust' : 'waist' });
  }
  if (base === 'jumpsuit') {
    buildPants(ctx, gm, { rise: 'high', leg: p['leg'] ?? 'straight', len: p['len'] ?? 'full', denim: p['denim'] ?? '' });
    return;
  }
  const shape = p['skirt'] === 'ball' ? 'ball' : p['skirt'] ?? 'aline';
  buildSkirt(ctx, gm, { shape, len: p['len'] ?? 'knee', pleats: p['pleats'] ?? '', sheen: p['sheen'] ?? '', knit: p['knit'] ?? '', denim: p['denim'] ?? '' }, waist + 0.03);
};

const buildShoes = (ctx: Ctx, gm: Garment, p: Record<string, string>) => {
  const c = col(gm.color);
  const m = toon(c, null, [1, 1], p['sheen'] === '1');
  const sole = toon(p['type'] === 'sneaker' || p['type'] === 'runner' || p['type'] === 'trainer' ? '#f4efe6' : '#2b211c');
  const type = p['type'] ?? 'sneaker';
  const soleH = p['sole'] === 'platform' ? 0.12 : p['sole'] === 'chunky' || p['sole'] === 'lug' ? 0.07 : 0.035;
  const heel = p['heel'] === 'high' || p['heel'] === 'stiletto' ? 0.16 : p['heel'] === 'mid' || p['heel'] === 'block' || p['heel'] === 'cuban' || p['heel'] === 'wedge' ? 0.1 : p['heel'] === 'kitten' || p['heel'] === 'low' ? 0.06 : 0;
  for (const s of [1, -1] as const) {
    const x = ANKLE(s).x;
    const g = new THREE.Group();
    const foot = new THREE.SphereGeometry(0.1, 18, 12);
    const toe = p['toe'] === 'point' || type === 'pump' ? 2.1 : 1.9;
    foot.scale(0.85, type === 'sneaker' || type === 'runner' || type === 'boot' ? 0.62 : 0.42, toe);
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
      const w = p['heel'] === 'stiletto' || p['heel'] === 'kitten' ? 0.018 : p['heel'] === 'wedge' ? 0.08 : 0.04;
      const h = new THREE.CylinderGeometry(w, w * 0.8, heel, 10);
      h.translate(x, heel / 2, -0.07);
      g.add(inked(h, sole, 0.006));
    }
    if (type === 'boot') {
      const top = p['height'] === 'thigh' ? 1.4 : p['height'] === 'knee' ? 0.85 : p['height'] === 'mid' ? 0.55 : 0.28;
      const a = new THREE.Vector3(ANKLE(s).x + (0.155 - 0.14) * s * (top / 1.4), top, 0);
      const b = new THREE.Vector3(x, 0.08 + soleH + heel * 0.5, 0);
      g.add(inked(limb(a, b, 0.09, 0.075, (t) => 0.095 - 0.015 * t + (p['fur'] ? 0.04 : 0) + (top > 1 ? (1 - t) * 0.05 : 0)), m));
    }
    if (p['height'] === 'high' && type === 'sneaker') {
      g.add(inked(limb(new THREE.Vector3(x, 0.3, 0), new THREE.Vector3(x, 0.1, 0.0), 0.08, 0.08), m));
    }
    if (p['anklestrap'] || type === 'maryjane' || type === 'slingback') {
      const st = new THREE.TorusGeometry(0.075, 0.012, 6, 18);
      st.rotateX(Math.PI / 2);
      st.translate(x, type === 'maryjane' ? 0.12 : 0.16, type === 'maryjane' ? 0.05 : 0);
      g.add(new THREE.Mesh(st, m));
    }
    ctx.root.add(g);
  }
};

const buildAcc = (ctx: Ctx, gm: Garment, base: string, p: Record<string, string>) => {
  const c = col(gm.color);
  const m = ctx.mat(gm, [2, 2]);
  const metal = toon(p['pearl'] ? '#fbf7ee' : c === '#f4efe6' ? '#f4c542' : c, null, [1, 1], true);
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material = m, w = 0.008) => ctx.root.add(inked(geo, mat, w));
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
      const bag = t === 'bucket' ? new THREE.CylinderGeometry(w / 2, w / 2.4, h, 20) : new RoundedBox(w, h, d);
      bag.translate(x, y, 0.06);
      add(bag);
      if (t === 'crossbody') {
        // strap runs diagonally across the chest from the opposite shoulder
        const sx = SHOULDER(-1).x * 0.7;
        ctx.root.add(new THREE.Mesh(limb(new THREE.Vector3(sx, 2.55, 0.3), new THREE.Vector3(x, y + h / 2, 0.12), 0.016, 0.016), toon(INK)));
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
        const brim = new THREE.CylinderGeometry(0.25, 0.25, 0.045, 28, 1, false, -Math.PI / 2, Math.PI);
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
        const cuff = limb(new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0, 0.02, 0), 0.395, 0.395);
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
        add(hood.translate(0, Y.head + 0.01, -0.02), ctx.mat(gm, [8, 4], 'knit'));
        for (const sg of [1, -1]) add(limb(new THREE.Vector3(0.33 * sg, Y.head + 0.05, -0.02), new THREE.Vector3(0.24 * sg, Y.head - 0.3, 0.02), 0.09, 0.1), ctx.mat(gm, [4, 4], 'knit'));
      } else if (t === 'earmuffs') {
        for (const s of [1, -1]) add(new THREE.SphereGeometry(0.1, 14, 10).translate(0.36 * s, Y.head, 0), toon('#efe6d6'));
        ctx.root.add(new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.02, 6, 30, Math.PI).translate(0, Y.head, 0), metal));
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
        bow.add(inked(new THREE.SphereGeometry(0.04, 10, 8).scale(1, 1, 0.7), darker(m), 0.006));
        bow.rotation.set(-0.2, 0.55, -0.35);
        bow.position.set(0.25, Y.head + 0.3, 0.14);
        ctx.root.add(bow);
      } else if (t === 'claw') {
        // claw clip on the side above the ear: a curved row of teeth with a handle
        const clip = new THREE.Group();
        const body = new RoundedBox(0.26, 0.08, 0.08);
        clip.add(inked(body, m, 0.008));
        for (let i = 0; i < 5; i++) {
          const tooth = new THREE.ConeGeometry(0.018, 0.09, 6);
          tooth.rotateZ(Math.PI);
          tooth.translate(-0.1 + i * 0.05, -0.08, 0);
          clip.add(inked(tooth, m, 0.004));
        }
        clip.rotation.set(0, 1.2, 0.45);
        clip.position.set(0.35, Y.head + 0.21, 0.04);
        ctx.root.add(clip);
      } else {
        // scrunchie: around the bun if there is one (a ponytail band is hidden behind the head), otherwise on the wrist
        const hair = p['hairStyle'] ?? '';
        const onBun = hair === 'h_bun';
        const sc = new THREE.TorusGeometry(onBun ? 0.165 : 0.075, onBun ? 0.04 : 0.035, 10, onBun ? 32 : 20);
        const pos = sc.attributes['position'] as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const a = Math.atan2(pos.getY(i), pos.getX(i));
          const f = 1 + (onBun ? 0.06 : 0.18) * Math.sin(a * (onBun ? 16 : 9));
          pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f, pos.getZ(i) * (1 + 0.25 * Math.sin(a * 9)));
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
      const frame = toon(c);
      const dark = t !== 'round' && t !== 'square';
      for (const s of [1, -1]) {
        const lens = t === 'square' ? new THREE.BoxGeometry(0.15, 0.1, 0.01) : new THREE.CircleGeometry(t === 'oversized' ? 0.1 : t === 'oval' ? 0.065 : 0.075, 20);
        if (t === 'cateye') lens.scale(1.3, 0.8, 1);
        lens.translate(0.12 * s, Y.head, 0.37);
        ctx.root.add(new THREE.Mesh(lens, new THREE.MeshBasicMaterial({ color: dark ? (p['tint'] === 'color' ? c : 0x1b1714) : 0xffffff, transparent: !dark, opacity: dark ? 1 : 0.2 })));
        const rim = new THREE.TorusGeometry(t === 'oversized' ? 0.1 : 0.075, 0.012, 6, 24);
        if (t === 'cateye') rim.scale(1.3, 0.8, 1);
        rim.translate(0.12 * s, Y.head, 0.372);
        ctx.root.add(new THREE.Mesh(rim, frame));
      }
      ctx.root.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.012).translate(0, Y.head + 0.01, 0.375), frame));
      break;
    }
    case 'jewelry': {
      if (t === 'hoop') for (const s of [1, -1]) ctx.root.add(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.01, 6, 20).translate(0.34 * s, Y.head - 0.13, 0), metal));
      else if (t === 'stud' || t === 'drop') for (const s of [1, -1]) ctx.root.add(new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6).translate(0.345 * s, Y.head - (t === 'drop' ? 0.16 : 0.08), 0.02), metal));
      else if (t === 'necklace' || t === 'choker') {
        // The chibi head covers the real neckline, so necklaces hang as a U on the upper chest.
        const layers = Number(p['layers'] ?? 1);
        const front = (y: number) => (torsoR(y) + 0.06) * 0.74 + 0.03;
        for (let i = 0; i < layers; i++) {
          const r = t === 'choker' ? 0.1 : 0.14 + i * 0.035;
          const y = 2.52 - i * 0.02;
          const n = new THREE.TorusGeometry(r, p['chain'] === 'thick' ? 0.018 : 0.011, 6, 28, Math.PI);
          n.rotateZ(Math.PI);
          n.rotateX(-0.25);
          n.translate(0, y, front(y - r));
          ctx.root.add(new THREE.Mesh(n, metal));
        }
        if (p['pendant']) ctx.root.add(new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8).translate(0, 2.36, front(2.36) + 0.01), metal));
      } else if (t === 'bangle' || t === 'bracelet' || t === 'watch') {
        const b = new THREE.TorusGeometry(0.06, t === 'bangle' ? 0.018 : 0.008, 6, 20);
        b.rotateX(Math.PI / 2);
        b.translate(WRIST(-1).x, WRIST(-1).y + 0.05, WRIST(-1).z);
        ctx.root.add(new THREE.Mesh(b, t === 'watch' ? toon(INK) : metal));
        if (t === 'watch') ctx.root.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.015, 16).rotateZ(Math.PI / 2).translate(WRIST(-1).x - 0.06, WRIST(-1).y + 0.05, 0.02), metal));
      } else if (t === 'brooch') ctx.root.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8).scale(1, 1, 0.4).translate(0.14, 2.38, 0.3), metal));
      else if (t === 'rings') for (const s of [1, -1] as const) ctx.root.add(new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 6, 12).translate(WRIST(s).x, WRIST(s).y - 0.13, 0.04), metal));
      break;
    }
    case 'scarf': {
      if (t === 'bandana') {
        add(capGeo(0.37, Math.PI * 2, Math.PI * 0.35).translate(0, Y.head + 0.04, 0));
      } else {
        // wraps the shoulders just under the (oversized) head so it stays visible
        const r = t === 'muffler' ? 0.27 : 0.25;
        const ring = new THREE.TorusGeometry(r, t === 'muffler' ? 0.085 : 0.045, 10, 28);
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
      const b = new THREE.TorusGeometry(torsoR(1.95) + 0.07, t === 'chain' ? 0.012 : 0.03, 8, 40);
      b.rotateX(Math.PI / 2);
      b.scale(1, 0.74, 1);
      b.translate(0, 1.96, 0);
      ctx.root.add(new THREE.Mesh(b, t === 'chain' ? metal : toon(c)));
      if (t !== 'chain') ctx.root.add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.02).translate(0, 1.96, 0.24), metal));
      break;
    }
    case 'hand':
      for (const s of [1, -1] as const) add(limb(lerp3(SHOULDER(s), WRIST(s), 0.85), WRIST(s).clone().add(new THREE.Vector3(0, -0.13, 0)), 0.07, 0.075), toon(c));
      break;
    case 'legs':
      for (const s of [1, -1] as const) {
        const top = t === 'kneesocks' ? 0.9 : 0.6;
        add(limb(lerp3(HIP(s), ANKLE(s), (Y.crotch - top) / (Y.crotch - Y.ankle)), ANKLE(s).clone().add(new THREE.Vector3(0, -0.04, 0)), 0.1, 0.075), ctx.mat(gm, [6, 3], t === 'legwarmer' ? 'knit' : ''));
      }
      break;
    case 'tech': {
      ctx.root.add(new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.025, 8, 30, Math.PI).translate(0, Y.head + 0.02, 0), toon(INK)));
      for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 18).rotateZ(Math.PI / 2).translate(0.36 * s, Y.head - 0.02, 0));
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
      const n = Math.pow(Math.pow(Math.abs(v.x), k) + Math.pow(Math.abs(v.y), k) + Math.pow(Math.abs(v.z), k), 1 / k);
      v.divideScalar(n || 1);
      pos.setXYZ(i, (v.x * w) / 2, (v.y * h) / 2, (v.z * d) / 2);
    }
    this.copy(g);
    this.computeVertexNormals();
  }
}

// ---------------- stickers (decals) ----------------
const stickerTex = new Map<string, THREE.Texture>();
const stickerTexture = (s: Placed['s'], color: string) => {
  const key = `${s}|${color}`;
  const hit = stickerTex.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.onload = () => {
    c.getContext('2d')?.drawImage(img, 0, 0, 128, 128);
    t.needsUpdate = true;
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-18 -18 36 36">${stickerSvg(s, color)}</svg>`);
  stickerTex.set(key, t);
  return t;
};

const SPOT_CSS = 'radial-gradient(ellipse 78% 62% at 50% 47%, rgba(255,255,255,0.55), rgba(255,255,255,0.2) 55%, rgba(255,255,255,0) 100%)';

// ---------------- scene ----------------
export type Focus = 'body' | 'face' | 'feet';
/** framed height (world units) and the height the camera looks at, per focus */
const FOCUS: Record<Focus, { h: number; y: number }> = {
  body: { h: 3.35, y: 1.46 },
  face: { h: 2.05, y: 2.05 },
  feet: { h: 1.75, y: 0.64 },
};
const CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Doll = {
  setLook: (l: Look) => void;
  setYaw: (y: number) => void;
  getYaw: () => number;
  /** where the editor camera looks: the whole figure, or closer on the head / the shoes */
  setFocus: (f: Focus) => void;
  pick: (clientX: number, clientY: number) => { p: [number, number, number]; n: [number, number, number] } | null;
  nearestSticker: (clientX: number, clientY: number) => number;
  snapshot: (caption: { title: string; user: string; day: number }) => string;
  resize: () => void;
  setStyle: (patch: Partial<Style>) => void;
  dispose: () => void;
};

export const createDoll = (host: HTMLElement): Doll => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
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
    // a soft pool of light behind the figure, under the paper grain
    st.backgroundImage = `${STYLE.paper > 0 ? `url(${paperGrain()}), ` : ''}${SPOT_CSS}`;
    st.backgroundSize = STYLE.paper > 0 ? '256px 256px, 100% 100%' : '100% 100%';
    st.backgroundRepeat = STYLE.paper > 0 ? 'repeat, no-repeat' : 'no-repeat';
  };
  const syncInk = () => {
    ink.set({ color: STYLE.outlineColor, width: STYLE.lineWidth, strength: STYLE.lineStrength, wobble: STYLE.wobble, paper: STYLE.paper });
    syncPaper();
  };
  syncInk();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 0.5, 0.1, 50);
  camera.position.set(0, 1.9, 8.6);
  camera.lookAt(0, 1.75, 0);
  // Flat cel lighting: one ambient + one key. No hemisphere/back lights — those add the
  // smooth airbrushed gradients that make 3D characters look machine-made.
  const ambientCol = () => new THREE.Color('#ffffff').lerp(new THREE.Color(STYLE.shadowTint), 0.2);
  // ambient + key add up to about pi, so a lit surface shows its palette colour as picked
  // (they used to total 2.4, which rendered every colour about 20% darker and greyer)
  const hemi = new THREE.AmbientLight(ambientCol(), 1.15);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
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
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotateX(-Math.PI / 2);
  shadow.scale.set(1, 1, 1);
  shadow.geometry.scale(1, 0.55, 1);
  shadow.position.y = 0.002;
  scene.add(shadow);
  // a pale round rug to stand on, so the figure is not floating on the backdrop
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.98, 56), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false }));
  floor.rotateX(-Math.PI / 2);
  floor.position.y = 0.001;
  floor.userData['noInk'] = true;
  scene.add(floor);

  let figure = new THREE.Group();
  let stickerMeshes: THREE.Mesh[] = [];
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

  const setLook = (l: Look) => {
    // skip the first build, and never restart a pop that is still playing (sliders call this a lot)
    if (!CALM && looks++ > 0 && performance.now() - popAt > 260) popAt = performance.now();
    current = l;
    turntable.remove(figure);
    disposeGroup(figure);
    figure = new THREE.Group();
    setBody(l.body);
    const bodyG = new THREE.Group();
    const headG = new THREE.Group();
    const mat: Ctx['mat'] = (g, rep = [6, 6], extra = '') => {
      const it = itemById(g.id);
      const sheen = it?.p['sheen'];
      const tex =
        g.pattern === 'print' && g.art
          ? printTexture(g.art, col(g.color))
          : patternTexture(g.pattern, col(g.color), col(g.pcolor), extra === 'dark' ? '' : extra);
      const folds = !!it && it.slot !== 'acc' && it.slot !== 'shoes' && extra !== 'knit';
      // line patterns at chibi scale: fewer, bolder repeats so stripes/checks stay readable in
      // small feed thumbnails instead of beating into moire
      if (g.pattern === 'stripes' || g.pattern === 'check' || g.pattern === 'zigzag') rep = [Math.max(1, rep[0] * 0.6), Math.max(1, rep[1] * 0.6)];
      return toon(extra === 'dark' ? new THREE.Color(col(g.color)).multiplyScalar(0.6).getStyle() : col(g.color), tex, rep, sheen === '1' || sheen === 'leather', folds);
    };
    const ctx: Ctx = { root: bodyG, mat };
    const hctx: Ctx = { root: headG, mat };
    const spc = speciesOf(l);
    // pandas and gorillas get darker arms and legs; everyone else is one color
    addBody(bodyG, skinOf(l), spc.id === 'panda' ? '#2a2626' : undefined);
    if (isAnimal(l)) addTail(bodyG, l);
    addHead(headG, l);
    const item = (g: Garment | null) => (g ? itemById(g.id) : undefined);
    const sh = item(l.shoes);
    if (l.shoes && sh) {
      const n0 = bodyG.children.length;
      buildShoes(ctx, l.shoes, sh.p);
      for (const c of bodyG.children.slice(n0)) c.traverse((o) => (o.userData['foot'] = true));
    }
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
        if (bo.base === 'skirt') buildSkirt(ctx, l.bottom, bo.p, Math.min(1.98, Math.max(cap, 1.5)));
        else buildPants(ctx, l.bottom, { ...bo.p, len: bo.base === 'shorts' ? (bo.p['len'] ?? 'mini') : (bo.p['len'] ?? 'full') }, cap);
      }
      if (l.top && to) buildTop(ctx, l.top, to.p, { overBottom: !!l.bottom });
    }
    const ou = item(l.outer);
    if (l.outer && ou) buildTop(ctx, l.outer, { ...ou.p, sleeve: ou.p['sleeve'] ?? 'long' }, { outer: true, len: ou.p['len'] ?? 'hip', zipped: !!l.outer.zip });
    addHair(headG, l);
    for (const a of l.acc) {
      const it = item(a);
      if (!it) continue;
      const t = it.p['type'] ?? '';
      const wristScrunchie = it.base === 'hair' && t === 'scrunchie' && l.hair !== 'h_bun';
      const onHead =
        (['hat', 'hair', 'eyewear', 'tech'].includes(it.base) && !wristScrunchie) ||
        (it.base === 'jewelry' && ['hoop', 'stud', 'drop'].includes(t)) ||
        (it.base === 'scarf' && t === 'bandana');
      if (it.base === 'hat' && l.hair === 'h_curls') {
        // big curls: the hat sits on top of the volume instead of disappearing into it
        const hatG = new THREE.Group();
        buildAcc({ root: hatG, mat }, a, it.base, it.p);
        const k = 1.22;
        hatG.scale.setScalar(k);
        hatG.position.set(0, Y.head * (1 - k) + 0.05, -0.02);
        headG.add(hatG);
        continue;
      }
      buildAcc(onHead ? hctx : ctx, a, it.base, it.base === 'hair' ? { ...it.p, hairStyle: l.hair } : it.p);
    }
    chibify(bodyG);
    headG.scale.setScalar(STYLE.headScale);
    headG.position.set(0, STYLE.headY + remapY(1.52) * (STYLE.legLength - 1) - Y.head * STYLE.headScale, -0.02);
    // the head hangs from a pivot at the neck so it can sway a little
    const neckY = headG.position.y + (Y.head - 0.3) * STYLE.headScale;
    headPivot = new THREE.Group();
    headPivot.position.set(0, neckY, 0);
    headG.position.y -= neckY;
    headPivot.add(headG);
    figure.add(bodyG, headPivot);
    blinkers = [];
    headG.traverse((o) => {
      // every layer of an eye closes toward the same line, the eye's own height
      if (o instanceof THREE.Mesh && typeof o.userData['blinkY'] === 'number') blinkers.push({ m: o, cy: o.userData['blinkY'] as number });
    });
    // stickers live in figure space, so a head with stickers on the doll keeps still
    swayOn = l.stickers.length === 0;
    addOutlines(figure);
    stickerMeshes = l.stickers.map((s) => {
      const geo = new THREE.PlaneGeometry(0.16 * s.k, 0.16 * s.k);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: stickerTexture(s.s, col(s.c)), transparent: true, depthTest: true, polygonOffset: true, polygonOffsetFactor: -4 }));
      const n = new THREE.Vector3(...s.n).normalize();
      mesh.position.set(...s.p).add(n.clone().multiplyScalar(0.012));
      mesh.lookAt(mesh.position.clone().add(n));
      figure.add(mesh);
      return mesh;
    });
    turntable.add(figure);
  };

  const raycaster = new THREE.Raycaster();
  const ndc = (x: number, y: number) => {
    const r = renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  };
  const pick: Doll['pick'] = (x, y) => {
    raycaster.setFromCamera(ndc(x, y), camera);
    const targets: THREE.Object3D[] = [];
    figure.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData['pickable']) targets.push(o);
    });
    const hit = raycaster.intersectObjects(targets, false)[0];
    if (!hit || !hit.face) return null;
    // store in figure-local space so stickers turn with the doll
    const local = figure.worldToLocal(hit.point.clone());
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const inv = new THREE.Matrix3().getNormalMatrix(figure.matrixWorld).invert();
    n.applyMatrix3(inv).normalize();
    const r = (v: number) => Math.round(v * 1000) / 1000;
    return { p: [r(local.x), r(local.y), r(local.z)], n: [r(n.x), r(n.y), r(n.z)] };
  };
  const nearestSticker: Doll['nearestSticker'] = (x, y) => {
    raycaster.setFromCamera(ndc(x, y), camera);
    const hit = raycaster.intersectObjects(stickerMeshes, false)[0];
    return hit ? stickerMeshes.indexOf(hit.object as THREE.Mesh) : -1;
  };

  let raf = 0;
  const size = { w: 1, h: 1 };
  let focus: Focus = 'body';
  const view = { ...FOCUS.body };
  let popAt = -1e9;
  let looks = 0;
  let headPivot: THREE.Group | null = null;
  let blinkers: { m: THREE.Mesh; cy: number }[] = [];
  let swayOn = true;
  let blinkAt = -1e9;
  let nextBlink = performance.now() + 1800;
  const setLids = (k: number) => {
    for (const b of blinkers) {
      b.m.scale.y = k;
      b.m.position.y = b.cy * (1 - k);
    }
  };
  const resize = () => {
    const r = host.getBoundingClientRect();
    size.w = Math.max(1, r.width);
    size.h = Math.max(1, r.height);
    // render at the screen's real pixel density (up to 3x) so lines aren't upscaled and soft on
    // phones; capped at ~2.6 MP so large desktop stages stay fast
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(Math.max(1, Math.min(dpr, 3, Math.sqrt(2.6e6 / (size.w * size.h)))));
    renderer.setSize(size.w, size.h, false);
    renderer.domElement.style.width = `${size.w}px`;
    renderer.domElement.style.height = `${size.h}px`;
    camera.aspect = size.w / size.h;
    aim();
  };
  // keep the framed height in view on tall and wide screens
  const aim = () => {
    const dist = view.h / 2 / Math.tan((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect / 0.62);
    camera.position.set(0, view.y + 0.04, dist);
    camera.lookAt(0, view.y - 0.04, 0);
    camera.updateProjectionMatrix();
  };
  const t0 = performance.now();
  let last = t0;
  const loop = () => {
    const now = performance.now();
    const t = (now - t0) / 1000;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // ease the camera toward the current focus
    const goal = FOCUS[focus];
    if (Math.abs(goal.h - view.h) > 0.002 || Math.abs(goal.y - view.y) > 0.002) {
      const k = CALM ? 1 : 1 - Math.exp(-dt * 9);
      view.h += (goal.h - view.h) * k;
      view.y += (goal.y - view.y) * k;
      aim();
    }
    // a short squash-and-stretch whenever the outfit changes
    const p = (now - popAt) / 260;
    const pop = p >= 0 && p < 1 ? Math.sin(p * Math.PI) * (1 - p) * 0.07 : 0;
    turntable.rotation.y = yaw;
    turntable.position.y = Math.abs(Math.sin(t * 2.2)) * 0.035 * STYLE.bounce;
    const sx = 1 + Math.sin(t * 4.4) * 0.008 * STYLE.bounce;
    turntable.scale.set(sx + pop, 2 - sx - pop * 0.8, 1 + pop);
    // idle life: a blink every few seconds (sometimes two in a row) and a slow sway of the head
    if (!CALM && STYLE.bounce > 0) {
      if (now >= nextBlink) {
        blinkAt = now;
        nextBlink = now + (Math.random() < 0.18 ? 330 : 2400 + Math.random() * 3400);
      }
      const bp = (now - blinkAt) / 150;
      setLids(bp >= 0 && bp < 1 ? 1 - Math.sin(bp * Math.PI) * 0.92 : 1);
      if (headPivot) {
        const on = swayOn ? STYLE.bounce : 0;
        headPivot.rotation.z = Math.sin(t * 0.9) * 0.032 * on;
        headPivot.rotation.x = Math.sin(t * 1.3 + 1) * 0.012 * on;
      }
    }
    ink.render(scene, camera);
    raf = requestAnimationFrame(loop);
  };
  resize();
  loop();
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  const snapshot: Doll['snapshot'] = (cap) => {
    const W = 600, H = 900;
    // 2x supersampled: render 1200x1800 (lines keep their CSS width), FXAA, then downscale
    const SS = 2;
    const prev = renderer.getPixelRatio();
    renderer.setPixelRatio(SS);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    // the picture always shows the whole figure, whatever the editor is zoomed on
    const dist = 3.35 / 2 / Math.tan((camera.fov * Math.PI) / 360) / Math.min(1, camera.aspect / 0.62);
    camera.position.set(0, 1.5, dist);
    camera.lookAt(0, 1.42, 0);
    camera.updateProjectionMatrix();
    const keepYaw = turntable.rotation.y;
    turntable.rotation.y = 0.3;
    const keepPos = turntable.position.y;
    turntable.position.y = 0;
    turntable.scale.set(1, 1, 1);
    // the picture is always eyes open, head straight
    setLids(1);
    headPivot?.rotation.set(0, 0, 0);
    ink.render(scene, camera);
    turntable.position.y = keepPos;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H + 160;
    const g = out.getContext('2d')!;
    g.fillStyle = BACKDROPS[current?.bg ?? 0] ?? '#f2e6d0';
    g.fillRect(0, 0, W, H);
    const spot = g.createRadialGradient(W / 2, H * 0.47, 0, W / 2, H * 0.47, H * 0.56);
    spot.addColorStop(0, 'rgba(255,255,255,0.55)');
    spot.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    spot.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = spot;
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
    const words = cap.title.split(' ');
    let line1 = '';
    let line2 = '';
    for (const w of words) {
      if (!line2 && (line1 + ' ' + w).length < 30) line1 = (line1 + ' ' + w).trim();
      else line2 = (line2 + ' ' + w).trim();
    }
    g.font = 'italic 34px "Instrument Serif", Georgia, serif';
    g.fillText(line1, 32, H + 48);
    if (line2) g.fillText(line2.length > 34 ? line2.slice(0, 33) + '…' : line2, 32, H + 84);
    g.fillStyle = '#ff4a1c';
    g.font = '24px "Anton", Impact, sans-serif';
    g.fillText(`FIT CHECK NO. ${cap.day}`, 32, H + 130);
    const markW = g.measureText(`FIT CHECK NO. ${cap.day}`).width;
    g.fillStyle = '#b9b2a6';
    g.font = '600 19px "Archivo", system-ui, sans-serif';
    g.fillText(`u/${cap.user}`, 32 + markW + 14, H + 129);
    turntable.rotation.y = keepYaw;
    renderer.setPixelRatio(prev);
    resize();
    return out.toDataURL('image/jpeg', 0.9);
  };

  const setStyle = (patch: Partial<Style>) => {
    const { skins, backdrops, ...rest } = patch;
    Object.assign(STYLE, rest);
    if (skins) STYLE.skins.splice(0, STYLE.skins.length, ...skins);
    if (backdrops) STYLE.backdrops.splice(0, STYLE.backdrops.length, ...backdrops);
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
    setFocus: (f) => {
      focus = f;
    },
    setYaw: (y) => (yaw = y),
    getYaw: () => yaw,
    pick,
    nearestSticker,
    snapshot,
    resize,
    dispose: () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      disposeGroup(figure);
      ink.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
};
