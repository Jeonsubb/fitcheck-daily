// Each day's situation has its own tint (situations.json). The page paper is the tint mixed
// toward white so text stays easy to read; the feed cover uses the tint at full strength.
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a: string, b: string, t: number) =>
  '#' +
  hex(a)
    .map((v, i) => Math.round(v + (hex(b)[i]! - v) * t).toString(16).padStart(2, '0'))
    .join('');

export const applyTint = (tint: string | undefined) => {
  if (!tint || !/^#[0-9a-f]{6}$/i.test(tint)) return;
  const root = document.documentElement.style;
  root.setProperty('--paper', mix(tint, '#ffffff', 0.45));
  root.setProperty('--paper-2', mix(tint, '#141414', 0.05));
  root.setProperty('--tint', tint);
};
