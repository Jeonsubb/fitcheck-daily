import { createDoll } from '../src/client/three/doll';
import { defaultLook, ITEMS, COLORS, HAIRS, type Look } from '../src/shared/wardrobe';
const rnd = (n: number) => Math.floor(Math.random() * n);
const pick = <T,>(a: T[]) => a[rnd(a.length)]!;
const of = (slot: string) => ITEMS.filter((i) => i.slot === slot).map((i) => i.id);
const g = (slot: string) => ({ id: pick(of(slot)), color: rnd(COLORS.length), pattern: pick(['solid', 'solid', 'dots', 'stripes', 'check', 'flowers'] as const), pcolor: rnd(COLORS.length) });
const botLook = (): Look => {
  const dress = Math.random() < 0.3;
  return { ...defaultLook(), skin: rnd(8), hair: pick(HAIRS.map((h) => h[0])), hairColor: rnd(10), shadow: Math.random() < 0.5 ? rnd(6) : null, lips: rnd(6),
    top: dress ? null : g('top'), bottom: dress ? null : g('bottom'), dress: dress ? g('dress') : null, outer: Math.random() < 0.4 ? g('outer') : null, shoes: { ...g('shoes'), pattern: 'solid' },
    acc: Math.random() < 0.7 ? [{ ...g('acc'), pattern: 'solid' }] : [], bg: rnd(6), face: pick(['neutral','smug','dead','panic','cry','derp','sparkle','wink']) };
};
const host = document.getElementById('h')!;
const d = createDoll(host);
(window as any).snap = (kind: string, user: string, title: string) => {
  const l = kind === 'mannequin'
    ? { ...defaultLook(), skin: 2, hair: 'h_curls', hairColor: 4, shadow: 0, top: { id: 'to23', color: 2, pattern: 'dots' as const, pcolor: 17 }, bottom: { id: 'bo35', color: 11, pattern: 'solid' as const, pcolor: 0 }, shoes: { id: 'sh09', color: 16, pattern: 'solid' as const, pcolor: 0 }, acc: [{ id: 'ac15', color: 0, pattern: 'solid' as const, pcolor: 0 }], bg: 4, face: 'panic' }
    : botLook();
  d.setLook(l);
  return d.snapshot({ title, user, day: 1 });
};
(window as any).snapLook = (l: Look) => {
  d.setLook({ ...defaultLook(), ...l });
  return d.snapshot({ title: 'test', user: 'x', day: 1 });
};
(window as any).snapYaw = (l: Look, yaw: number) => {
  d.setLook({ ...defaultLook(l.body), ...l });
  return d.snapshot({ title: String(l.hair), user: 'x', day: 1 }, yaw);
};
