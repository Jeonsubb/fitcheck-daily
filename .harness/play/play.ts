// Offline play build: a fake /api backed by localStorage, so the whole round runs in one HTML file.
import { dayInfo } from '../../src/server/core/day';
import {
  ROUND_SECONDS,
  type Entry,
  type InitResponse,
  type Wallet,
} from '../../src/shared/api';
import {
  BACKDROPS,
  BLUSH_COLORS,
  COLORS,
  FACES,
  HAIR_COLORS,
  HAIR_FOR,
  ITEMS,
  LIP_COLORS,
  PATTERNS,
  SKINS,
  SPECIES,
  lockedSpecies,
  rewardFor,
  accGroup,
  checkRules,
  defaultLook,
  fitsBody,
  signature,
  validateLook,
  type Body,
  type Garment,
  type Look,
  type Slot,
} from '../../src/shared/wardrobe';
import { createDoll } from '../../src/client/three/doll';
import BOTS from '../bots.json';

const KEY = 'fitcheck-play';
type State = {
  round: number;
  startedAt: number | null;
  mine: Entry | null;
  draft: unknown;
  votes: Record<string, number>;
  wallet?: Wallet;
};
// storage can be blocked in sandboxed frames, so keep an in-memory copy too
let mem: State | null = null;
const load = (): State => {
  if (mem) return mem;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null;
    if (s) return (mem = s);
  } catch {
    /* fresh */
  }
  return (mem = {
    round: 1,
    startedAt: null,
    mine: null,
    draft: null,
    votes: {},
  });
};
// a fresh play test opens with yesterday's payout waiting, so the payout card shows once
const wallet = (s: State): Wallet =>
  (s.wallet ??= {
    coins: 300,
    owned: [],
    lastReward: { day: 0, rank: 2, of: 9, coins: 200 },
  });
const save = (s: State) => {
  mem = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* in-memory only */
  }
};
// bot player names (also painted into each bot image caption)
const NAMES = [
  'pigeon_boss',
  'fitwitch',
  'sock_goblin',
  'thrift_lord',
  'beige_era',
  'mom_jeans_99',
  'capybara_fan',
  'drip_or_drown',
];
// The bot fits were shot for an old situation, so their caption band is repainted
// with the current round's situation (same layout as doll.ts snapshot()).
const recaption = (url: string, title: string, user: string, day: number) =>
  new Promise<string>((res) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      const H = img.height - 160;
      g.fillStyle = '#2b211c';
      g.fillRect(0, H, c.width, 160);
      g.fillStyle = '#f4efe6';
      g.font = 'italic 30px Georgia, serif';
      const maxW = c.width - 64;
      let line1 = '';
      let line2 = '';
      for (const w of title.match(/“[^”]*”\S*|\S+/g) ?? []) {
        if (!line2 && g.measureText((line1 + ' ' + w).trim()).width <= maxW)
          line1 = (line1 + ' ' + w).trim();
        else line2 = (line2 + ' ' + w).trim();
      }
      g.fillText(line1, 32, H + 48);
      if (line2) g.fillText(line2, 32, H + 84);
      g.fillStyle = '#f4c542';
      g.font = 'bold 22px "Courier New", monospace';
      g.fillText(`FIT CHECK #${day} · u/${user}`, 32, H + 128);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => res(url);
    img.src = url;
  });
// ---- bot players: a random outfit per bot and round, rendered by the real doll so the
// photo matches the 3D view on the runway
const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const randomLook = (seed: number): Look => {
  const R = rng(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(R() * a.length)]!;
  const body: Body = R() < 0.6 ? 'f' : 'm';
  const garment = (slot: Slot): Garment => {
    const pool = ITEMS.filter((it) => it.slot === slot && fitsBody(it, body));
    const it = pick(pool);
    return {
      id: it.id,
      color: Math.floor(R() * COLORS.length),
      pattern: R() < 0.6 || !it.patternable ? 'solid' : pick(PATTERNS),
      pcolor: Math.floor(R() * COLORS.length),
      // statement pieces keep their own look
      ...signature(it),
    };
  };
  const dress = body === 'f' && R() < 0.3;
  const acc: Garment[] = [];
  const groups = new Set<string>();
  for (let n = Math.floor(R() * 3); n > 0; n--) {
    const g = garment('acc');
    const it = ITEMS.find((x) => x.id === g.id)!;
    const k = accGroup(it) ?? g.id;
    if (!groups.has(k)) {
      groups.add(k);
      acc.push(g);
    }
  }
  return {
    ...defaultLook(body),
    skin: Math.floor(R() * SKINS.length),
    hair: pick(HAIR_FOR[body]),
    hairColor: Math.floor(R() * HAIR_COLORS.length),
    face: pick(FACES)[0],
    blush: R() < 0.6 ? Math.floor(R() * BLUSH_COLORS.length) : null,
    lips: Math.floor(R() * LIP_COLORS.length),
    top: dress ? null : garment('top'),
    bottom: dress ? null : garment('bottom'),
    dress: dress ? garment('dress') : null,
    outer: R() < 0.4 ? garment('outer') : null,
    shoes: garment('shoes'),
    acc,
    bg: Math.floor(R() * BACKDROPS.length),
  };
};
let botImgs: string[] = BOTS as string[];
let botLooks: (Look | undefined)[] = [];
const bots = (round: number): Entry[] =>
  botImgs.map((url, i) => ({
    username: NAMES[i] ?? `bot${i}`,
    ...(botLooks[i] ? { look: botLooks[i] } : {}),
    mediaUrl: url,
    commentId: `t1_bot${i}`,
    permalink: '/',
    score: ((i * 37 + round * 13) % 41) + 2,
    secs: 60 + ((i * 29 + round * 7) % 121),
  }));
// fits posted before outfits were stored with the entry: use the saved outfit
const mineOf = (s: State): Entry | null => {
  const draft = s.draft as { body?: Body; looks?: Record<Body, Look> } | null;
  const mine =
    s.mine && !s.mine.look && draft?.looks && draft.body
      ? { ...s.mine, look: draft.looks[draft.body] }
      : s.mine;
  return mine;
};
const runway = (s: State) => {
  const mine = mineOf(s);
  const all = [...bots(s.round), ...(mine ? [mine] : [])];
  return all.sort((a, b) => b.score - a.score);
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  const path = url.replace(/^https?:\/\/[^/]+/, '');
  if (!path.startsWith('/api/')) return realFetch(input, init);
  const s = load();
  const info = dayInfo(s.round);
  if (path === '/api/init') {
    const r = runway(s);
    return json({
      type: 'init',
      username: 'you',
      todayDay: s.round,
      serverNow: Date.now(),
      info,
      closed: false,
      mine: mineOf(s),
      runway: r,
      entries: r.length,
      yesterday: null,
      me: { streak: 0, wins: 0 },
      draft: s.draft,
      startedAt: s.startedAt,
      wallet: { ...wallet(s), lastReward: wallet(s).lastReward ? { ...wallet(s).lastReward!, day: Math.max(1, s.round - 1) } : null },
    } satisfies InitResponse);
  }
  if (path === '/api/start') {
    if (!s.startedAt) s.startedAt = Date.now();
    save(s);
    return json({
      type: 'start',
      startedAt: s.startedAt,
      serverNow: Date.now(),
    });
  }
  if (path === '/api/draft') {
    s.draft = JSON.parse(String(init?.body ?? 'null'));
    save(s);
    return json({ type: 'draft', ok: true });
  }
  if (path === '/api/runway') {
    const r = runway(s);
    return json({ type: 'runway', runway: r, entries: r.length });
  }
  if (path === '/api/buy') {
    const id = (JSON.parse(String(init?.body ?? '{}')) as { species?: string }).species;
    const sp = SPECIES.find((x) => x.id === id);
    const w = wallet(s);
    if (!sp || sp.cost === 0) return json({ message: 'Nothing to buy.' }, 400);
    if (w.coins < sp.cost) return json({ message: `You need ${sp.cost - w.coins} more coins.` }, 400);
    if (!w.owned.includes(sp.id)) {
      w.coins -= sp.cost;
      w.owned.push(sp.id);
    }
    save(s);
    return json({ type: 'buy', wallet: w });
  }
  if (path === '/api/reward-seen') {
    wallet(s).lastReward = null;
    save(s);
    return json({ type: 'ok' });
  }
  if (path === '/api/submit') {
    const body = JSON.parse(String(init?.body ?? '{}')) as {
      look: unknown;
      image: string;
    };
    if (!s.startedAt)
      return json({ message: 'Start the 180-second round first.' }, 400);
    if (s.mine) return json({ message: 'You already posted this round.' }, 400);
    const look = validateLook(body.look);
    if (!look) return json({ message: 'That outfit could not be read.' }, 400);
    const lk = lockedSpecies(look, wallet(s).owned);
    if (lk) return json({ message: `Buy the ${lk.name} first (${lk.cost} coins).` }, 400);
    const used = (Date.now() - s.startedAt) / 1000;
    if (used < ROUND_SECONDS) {
      const fail = checkRules(look, info.theme).find((r) => !r.ok);
      if (fail) return json({ message: `Rule not met: ${fail.label}` }, 400);
    }
    const secs = Math.min(ROUND_SECONDS, Math.max(1, Math.round(used)));
    s.mine = {
      username: 'you',
      mediaUrl: body.image,
      commentId: 't1_you',
      permalink: '/',
      score: 1 + Math.floor(Math.random() * 30),
      secs,
      look,
    };
    save(s);
    return json({ type: 'submit', entry: s.mine, postedAs: 'user' });
  }
  return json({ message: 'not found' }, 404);
};

// "New round" button: next situation, fresh clock, keeps your wardrobe.
const btn = document.createElement('button');
btn.textContent = '↺ new round';
btn.title = 'Play test only: start the next theme';
btn.style.cssText =
  'position:fixed;left:50%;transform:translateX(-50%);top:2px;z-index:98;font:11px Courier New,monospace;background:#f4c542;border:1.5px solid #2b211c;padding:2px 6px;cursor:pointer;opacity:.85';
btn.onclick = () => {
  const s = load();
  const w = wallet(s);
  if (s.mine) {
    const r = runway(s);
    const rank = r.findIndex((e) => e.username === 'you') + 1;
    const coins = rewardFor(rank);
    w.coins += coins;
    w.lastReward = { day: s.round, rank, of: r.length, coins };
  }
  save({ ...s, round: s.round + 1, startedAt: null, mine: null, wallet: w });
  location.reload();
};
document.addEventListener('DOMContentLoaded', () =>
  document.body.appendChild(btn)
);
if (document.readyState !== 'loading') document.body.appendChild(btn);

{
  const round = load().round;
  const title = dayInfo(round).theme.title;
  try {
    const host = document.createElement('div');
    host.style.cssText =
      'position:fixed;left:-9999px;top:0;width:300px;height:450px';
    document.body.appendChild(host);
    const d = createDoll(host);
    const looks = NAMES.map((_, i) => randomLook(round * 97 + i * 13 + 7));
    const imgs: string[] = [];
    for (const [i, l] of looks.entries()) {
      d.setLook(l);
      d.setYaw(0.35);
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      imgs.push(d.snapshot({ title, user: NAMES[i]!, day: round }));
    }
    d.dispose();
    host.remove();
    botImgs = imgs;
    botLooks = looks;
  } catch (e) {
    console.log('bot render failed, using stock photos', e);
    botImgs = await Promise.all(
      (BOTS as string[]).map((u, i) =>
        recaption(u, title, NAMES[i] ?? `bot${i}`, round)
      )
    );
  }
}
await import('../../src/client/game');
