import { createDoll } from '../src/client/three/doll';
import { defaultLook, ITEMS, signature, type Look } from '../src/shared/wardrobe';
const host = document.getElementById('h')!;
const d = createDoll(host);
(window as any).ids = ITEMS.map((i) => i.id);
(window as any).one = (id: string, body: 'f' | 'm') => {
  const it = ITEMS.find((i) => i.id === id)!;
  const l: Look = defaultLook(body);
  const g = { id, color: 3, pattern: 'solid' as const, pcolor: 17, ...signature(it) };
  if (it.slot === 'acc') l.acc = [g];
  else if (it.slot === 'dress') Object.assign(l, { dress: g, top: null, bottom: null });
  else (l as any)[it.slot] = g;
  d.setLook(l);
  return d.snapshot({ title: id + ' ' + it.name, user: body, day: 0 });
};
