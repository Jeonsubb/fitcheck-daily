import ICONS from '../shared/icons.json';
import './index.css';

import { StrictMode, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { navigateTo, showToast } from '@devvit/web/client';
import {
  BACKDROPS,
  BLUSH_COLORS,
  BROWS,
  FACES,
  COLORS,
  HAIR_COLORS,
  HAIRS,
  ITEMS,
  LIP_COLORS,
  MAX_ACC,
  MAX_STICKERS,
  PATTERNS,
  SHADOW_COLORS,
  SKINS,
  STICKERS,
  HAIR_FOR,
  accGroup,
  checkRules,
  defaultLook,
  fitsBody,
  newWardrobe,
  validateLook,
  validateWardrobe,
  itemById,
  ARTS,
  COLORS as PALETTE,
  PRINT_CHARS,
  PRINT_SIZE,
  REWARD_TABLE,
  SPECIES,
  addArts,
  isAnimal,
  isStarter,
  lockedIn,
  speciesKey,
  speciesOf,
  unlockCost,
  type ArtDef,
  type Species,
  type Body,
  type Wardrobe,
  type Garment,
  type Look,
  type Pattern,
  type StickerId,
} from '../shared/wardrobe';
import type { ArtCreateResponse, ArtsResponse, Entry, InitResponse, RunwayResponse, SubmitResponse, UnlockResponse, Wallet } from '../shared/api';
import { stickerSvg } from './art/art';
import { createDoll, type Doll } from './three/doll';

type View = 'edit' | 'confirm' | 'runway';
type Tab = 'who' | 'face' | 'hair' | 'top' | 'bottom' | 'dress' | 'outer' | 'shoes' | 'acc' | 'point' | 'make' | 'bg';
const TABS: [Tab, string][] = [
  ['who', 'Character'],
  ['face', 'Face'],
  ['hair', 'Hair'],
  ['top', 'Tops'],
  ['bottom', 'Bottoms'],
  ['dress', 'Dresses'],
  ['outer', 'Outer'],
  ['shoes', 'Shoes'],
  ['acc', 'Accessories'],
  ['point', 'Stickers ✦'],
  ['make', 'Prints ✎'],
  ['bg', 'Backdrop'],
];

// ---- wallet: the server's copy, shared with every panel ----
let WALLET: Wallet = { coins: 0, owned: [], lastReward: null };
const ownedSet = () => new Set(WALLET.owned);
/** coins needed to keep this item, or 0 if the player already has it */
const lockCost = (id: string) => {
  const it = itemById(id);
  if (!it || isStarter(id) || WALLET.owned.includes(id)) return 0;
  return unlockCost(it);
};

// ---- community prints: fetched once, then shared ----
let artsLoad: Promise<ArtsResponse | null> | null = null;
const loadArts = (force = false) => {
  if (!artsLoad || force)
    artsLoad = fetch('/api/arts')
      .then((r) => (r.ok ? (r.json() as Promise<ArtsResponse>) : null))
      .then((d) => {
        if (d) addArts([...d.top, ...d.fresh, ...d.mine]);
        return d;
      })
      .catch(() => null);
  return artsLoad;
};
const printUrlCache = new Map<string, string>();
const printUrl = (px: string, bg = '#f4efe6', cell = 4) => {
  const key = `${px}|${bg}|${cell}`;
  const hit = printUrlCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = PRINT_SIZE * cell;
  const g = c.getContext('2d');
  if (!g) return '';
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < px.length; i++) {
    const k = PRINT_CHARS.indexOf(px[i]!);
    if (k < 0) continue;
    g.fillStyle = PALETTE[k]?.hex ?? '#000';
    g.fillRect((i % PRINT_SIZE) * cell, Math.floor(i / PRINT_SIZE) * cell, cell, cell);
  }
  const u = c.toDataURL();
  printUrlCache.set(key, u);
  return u;
};
type GSlot = 'top' | 'bottom' | 'dress' | 'outer' | 'shoes';

const toast = (t: string) => {
  try {
    showToast(t);
  } catch {
    console.log(t);
  }
};

const OLD_DRAFT_KEY = 'fitcheck-draft';
const WARDROBE_KEY = 'fitcheck-wardrobe';
// Local copy of both outfits. The server keeps a copy too (see /api/draft), because the
// Reddit app's webview can wipe localStorage between opens.
const loadLocal = (): Wardrobe => {
  try {
    const raw = window.localStorage.getItem(WARDROBE_KEY);
    const w = raw ? validateWardrobe(JSON.parse(raw)) : null;
    if (w) return w;
    const old = window.localStorage.getItem(OLD_DRAFT_KEY);
    if (old) {
      const l = validateLook({ ...defaultLook(), ...(JSON.parse(old) as object) });
      if (l) {
        const body = l.body ?? 'f';
        const w0 = newWardrobe();
        return { ...w0, body, looks: { ...w0.looks, [body]: { ...l, body } }, at: 1 };
      }
    }
  } catch {
    // storage unavailable
  }
  return newWardrobe();
};

export const App = () => {
  const [data, setData] = useState<InitResponse | null>(null);
  const [err, setErr] = useState(false);
  const [view, setView] = useState<View>('edit');
  const [wd, setWd] = useState<Wardrobe>(loadLocal);
  const look = wd.looks[wd.body];
  const setLook = (l: Look) =>
    setWd((w) => ({ ...w, looks: { ...w.looks, [w.body]: { ...l, body: w.body } }, at: Date.now() }));
  const setBody = (b: Body) => setWd((w) => ({ ...w, body: b, at: Date.now() }));
  const synced = useRef(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [wallet, setWalletState] = useState<Wallet>(WALLET);
  const setWallet = (w: Wallet) => {
    WALLET = w;
    setWalletState(w);
  };

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(String(res.status));
        const d: InitResponse = await res.json();
        // whichever copy is newer wins: this device's or the server's
        if (d.draft) {
          const server = validateWardrobe(d.draft);
          if (server) setWd((w) => (server.at > w.at ? server : w));
        }
        synced.current = true;
        addArts(d.arts ?? []);
        if (d.wallet) setWallet(d.wallet);
        setData(d);
        if (d.mine || d.closed) setView('runway');
      } catch (e) {
        console.error(e);
        setErr(true);
      }
    })();
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(WARDROBE_KEY, JSON.stringify(wd));
    } catch {
      // ignore
    }
    if (!synced.current || wd.at === 0) return;
    const t = setTimeout(() => {
      void fetch('/api/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(wd) }).catch(() => undefined);
    }, 700);
    return () => clearTimeout(t);
  }, [wd]);

  if (err) return <div className="scroll">The fitting room is closed for a moment. Try again shortly.</div>;
  if (!data) return <div className="scroll mono">Steaming the clothes…</div>;

  const toConfirm = (image: string) => {
    setPreview(image);
    setView('confirm');
  };

  const post = async () => {
    if (!preview) return;
    if (!data.username) return toast('Log in to post your fit');
    setPosting(true);
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ look, image: preview }),
      });
      const d: SubmitResponse | { message: string } = await res.json();
      if (!res.ok || !('entry' in d)) throw new Error('message' in d ? d.message : 'failed');
      toast(d.postedAs === 'user' ? 'Your fit is in the comments!' : 'Posted! Upvotes on that comment count.');
      setData({ ...data, mine: d.entry, runway: [...data.runway, d.entry], entries: data.entries + 1 });
      setView('runway');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not post');
    } finally {
      setPosting(false);
    }
  };

  if (view === 'confirm' && preview) {
    return (
      <div className="app">
        <Header data={data} look={look} coins={wallet.coins} />
        <div className="scroll">
          <img className="preview" src={preview} alt="Your fit" />
          <p className="note">This image will be posted as a comment from your account. Upvotes decide the winner.</p>
        </div>
        <div className="foot">
          <div className="row">
            <button className="ghost" onClick={() => setView('edit')} disabled={posting}>
              ← Keep styling
            </button>
            <button className="go" style={{ flex: 2 }} onClick={post} disabled={posting}>
              {posting ? 'Posting…' : 'Post my fit'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const rewardPop = wallet.lastReward ? (
    <RewardPop
      wallet={wallet}
      onClose={() => {
        setWallet({ ...wallet, lastReward: null });
        void fetch('/api/reward-seen', { method: 'POST' }).catch(() => undefined);
      }}
    />
  ) : null;

  if (view === 'runway')
    return (
      <>
        <Runway data={data} wallet={wallet} onEdit={() => setView('edit')} setData={setData} />
        {rewardPop}
      </>
    );

  return (
    <>
      <Editor data={data} wallet={wallet} setWallet={setWallet} look={look} setLook={setLook} setBody={setBody} onDone={toConfirm} onRunway={() => setView('runway')} />
      {rewardPop}
    </>
  );
};

const Header = ({ data, look, coins }: { data: InitResponse; look: Look; coins?: number }) => {
  const checks = checkRules(look, data.info.theme);
  return (
    <div className="hdr">
      <div className="hdr-top">
        <span className="mark">
          <b>FIT CHECK</b>#{data.info.day} · today’s situation
        </span>
        {coins !== undefined && <span className="coins" title="Coins: earn them on the runway, spend them on new pieces">🪙 {coins}</span>}
      </div>
      <div className="theme">{data.info.theme.title}</div>
      <div className="blurb twist">{data.info.theme.blurb}</div>
      {checks.length > 0 && (
        <div className="rules">
          {checks.map((c) => (
            <span key={c.label} className={`rule ${c.ok ? 'ok' : 'no'}`}>
              {c.ok ? '✓' : '○'} {c.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

const Editor = ({
  data,
  wallet,
  setWallet,
  look,
  setLook,
  setBody,
  onDone,
  onRunway,
}: {
  data: InitResponse;
  wallet: Wallet;
  setWallet: (w: Wallet) => void;
  look: Look;
  setLook: (l: Look) => void;
  setBody: (b: Body) => void;
  onDone: (image: string) => void;
  onRunway: () => void;
}) => {
  const [tab, setTab] = useState<Tab>('who');
  const [, rerender] = useState(0);
  const locked = lockedIn(look, wallet.owned);
  const lockedCount = locked.items.length + (locked.species ? 1 : 0);
  const [unlocking, setUnlocking] = useState(false);
  // prints worn in the draft or browsed later: once they load, redraw the doll
  useEffect(() => {
    void loadArts().then(() => {
      dollRef.current?.setLook(look);
      rerender((n) => n + 1);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const unlockAll = async () => {
    if (wallet.coins < locked.cost) return toast(`You need ${locked.cost - wallet.coins} more coins. Place on the runway to earn them.`);
    setUnlocking(true);
    try {
      let w = wallet;
      const todo: { kind: 'item' | 'species'; id: string }[] = [
        ...(locked.species ? [{ kind: 'species' as const, id: locked.species.id }] : []),
        ...locked.items.map((it) => ({ kind: 'item' as const, id: it.id })),
      ];
      for (const t of todo) {
        const res = await fetch('/api/unlock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t) });
        const d: UnlockResponse | { message: string } = await res.json();
        if (!res.ok || !('wallet' in d)) throw new Error('message' in d ? d.message : 'Could not unlock');
        w = d.wallet;
        setWallet(w);
      }
      toast(todo.length > 1 ? `Unlocked ${todo.length} pieces. They're yours to keep.` : 'Unlocked. It’s yours to keep.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not unlock');
    } finally {
      setUnlocking(false);
    }
  };
  const [accFocus, setAccFocus] = useState(0);
  const [stickerFocus, setStickerFocus] = useState<number | null>(null);
  const [placing, setPlacing] = useState<StickerId | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const dollRef = useRef<Doll | null>(null);
  const dragRef = useRef<{ x: number; y: number; yaw: number; moved: boolean; sticker: number } | null>(null);
  const checks = checkRules(look, data.info.theme);
  const ready = checks.every((c) => c.ok) && lockedCount === 0;
  const firstFail = checks.find((c) => !c.ok);

  useEffect(() => {
    if (!hostRef.current) return;
    const d = createDoll(hostRef.current);
    dollRef.current = d;
    return () => {
      d.dispose();
      dollRef.current = null;
    };
  }, []);
  useEffect(() => {
    dollRef.current?.setLook(look);
  }, [look]);

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dollRef.current;
    if (!d) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const sticker = tab === 'point' ? d.nearestSticker(e.clientX, e.clientY) : -1;
    if (sticker >= 0) setStickerFocus(sticker);
    dragRef.current = { x: e.clientX, y: e.clientY, yaw: d.getYaw(), moved: false, sticker };
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dollRef.current;
    const st = dragRef.current;
    if (!d || !st) return;
    const dx = e.clientX - st.x;
    if (Math.abs(dx) + Math.abs(e.clientY - st.y) > 6) st.moved = true;
    if (st.sticker >= 0) {
      const hit = d.pick(e.clientX, e.clientY);
      if (hit) setLook({ ...look, stickers: look.stickers.map((s, i) => (i === st.sticker ? { ...s, p: hit.p, n: hit.n } : s)) });
      return;
    }
    d.setYaw(st.yaw + dx * 0.012);
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dollRef.current;
    const st = dragRef.current;
    dragRef.current = null;
    if (!d || !st || st.moved || !placing) return;
    const hit = d.pick(e.clientX, e.clientY);
    if (!hit) return toast('Tap on the outfit to place it');
    if (look.stickers.length >= MAX_STICKERS) return toast(`${MAX_STICKERS} stickers max`);
    setLook({ ...look, stickers: [...look.stickers, { s: placing, p: hit.p, n: hit.n, k: 1, c: 0 }] });
    setStickerFocus(look.stickers.length);
    setPlacing(null);
  };

  const finish = () => {
    const d = dollRef.current;
    if (!d) return;
    try {
      onDone(d.snapshot({ title: data.info.theme.title, user: data.username ?? 'you', day: data.info.day }));
    } catch {
      toast('Could not render your fit');
    }
  };

  return (
    <div className="app">
      <Header data={data} look={look} coins={wallet.coins} />
      <div className="stage" style={{ background: BACKDROPS[look.bg] }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
        <div className="doll3d" ref={hostRef} />
        <BodySwitch body={look.body ?? 'f'} setBody={setBody} />
        {lockedCount > 0 && (
          <div className="trybar" onPointerDown={(e) => e.stopPropagation()}>
            <span>
              🔒 Trying on {lockedCount === 1 ? (locked.species?.name ?? locked.items[0]?.name) : `${lockedCount} locked pieces`}
            </span>
            <button onClick={unlockAll} disabled={unlocking}>
              {unlocking ? '…' : `Unlock · 🪙 ${locked.cost}`}
            </button>
          </div>
        )}
        <div className="stage-hint">
          <span>{placing ? `tap the outfit to place the ${placing}` : tab === 'point' && look.stickers.length ? 'drag a sticker to move it · drag elsewhere to spin' : 'drag to spin'}</span>
        </div>
      </div>
      <div className="tabs">
        {TABS.map(([t, label]) => (
          <button key={t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>
      <div className="panel">
        {tab === 'who' && <CharacterPanel look={look} setLook={setLook} />}
        {tab === 'face' && <FacePanel look={look} setLook={setLook} />}
        {tab === 'hair' && <HairPanel look={look} setLook={setLook} />}
        {(tab === 'top' || tab === 'bottom' || tab === 'dress' || tab === 'outer' || tab === 'shoes') && (
          <GarmentPanel key={tab} slot={tab} look={look} setLook={setLook} />
        )}
        {tab === 'acc' && <AccPanel look={look} setLook={setLook} focus={accFocus} setFocus={setAccFocus} />}
        {tab === 'point' && (
          <PointPanel look={look} setLook={setLook} focus={stickerFocus} setFocus={setStickerFocus} placing={placing} setPlacing={setPlacing} />
        )}
        {tab === 'make' && <MakePanel />}
        {tab === 'bg' && (
          <>
            <div className="sub-h">Backdrop</div>
            <div className="swatches">
              {BACKDROPS.map((c, i) => (
                <button key={c} className={`sw ${look.bg === i ? 'on' : ''}`} style={{ background: c }} onClick={() => setLook({ ...look, bg: i })} />
              ))}
            </div>
          </>
        )}
      </div>
      <div className="foot">
        <div className="row">
          {(data.mine || data.entries > 0) && (
            <button className="ghost" onClick={onRunway}>
              Runway ({data.entries})
            </button>
          )}
          <button className="go" style={{ flex: 2 }} disabled={!ready || !!data.mine} onClick={finish}>
            {data.mine ? 'Already posted today' : lockedCount > 0 ? 'Unlock to post' : ready ? (data.entries > 0 ? 'Post the fit ▸' : 'Ready. Post the fit ▸') : 'Meet the rules'}
          </button>
        </div>
        {lockedCount > 0 && (
          <div className="note">
            Try-ons are free. To post, unlock them (🪙 {locked.cost}) or swap them out
            {wallet.coins < locked.cost ? ` · you have 🪙 ${wallet.coins}` : ''}.
          </div>
        )}
        {lockedCount === 0 && !ready && firstFail && <div className="note">Still needed: {firstFail.label}</div>}
      </div>
    </div>
  );
};

const Swatches = ({ colors, value, onPick, allowNone }: { colors: string[]; value: number | null; onPick: (i: number | null) => void; allowNone?: boolean }) => (
  <div className="swatches">
    {allowNone && <button className={`sw off ${value === null ? 'on' : ''}`} onClick={() => onPick(null)} aria-label="none" />}
    {colors.map((c, i) => (
      <button key={c + i} className={`sw ${value === i ? 'on' : ''}`} style={{ background: c }} onClick={() => onPick(i)} aria-label={c} />
    ))}
  </div>
);

// Rendered thumbnails for every catalog item, hairstyle, expression and brow shape
// (public/icons.webp, built by tools/build-icons.mjs). Items added later in the Studio
// have no thumbnail yet and fall back to a text tile.
const iconStyle = (id: string): CSSProperties | null => {
  const k = ICONS.at[id as keyof typeof ICONS.at];
  if (k === undefined) return null;
  const cols = ICONS.cols;
  const rows = ICONS.h / ICONS.cell;
  const c = k % cols;
  const r = Math.floor(k / cols);
  return {
    backgroundImage: 'url(/icons.webp)',
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${(c / (cols - 1)) * 100}% ${(r / (rows - 1)) * 100}%`,
  };
};

const Tile = ({ id, on, onClick, label, sub, price, lock }: { id: string; on: boolean; onClick: () => void; label: string; sub?: string; price?: number; lock?: number }) => {
  const ic = iconStyle(id);
  return (
    <button className={`tile ${ic ? 'pic' : 'txt'} ${on ? 'on' : ''} ${lock ? 'locked' : ''}`} onClick={onClick} data-id={id} title={sub ? `${label}: ${sub}` : label}>
      {lock ? <span className="lk">🔒{lock}</span> : price !== undefined && price > 0 && <span className="px">${price}</span>}
      {ic && <span className="ic" style={ic} />}
      <span className="nm2">{label}</span>
      {sub && !ic && <span className="sub">{sub}</span>}
    </button>
  );
};

const FacePanel = ({ look, setLook }: { look: Look; setLook: (l: Look) => void }) => (
  <>
    <div className="sub-h">Expression (how is today going?)</div>
    <div className="grid">
      {FACES.map(([id, name]) => (
        <Tile key={id} id={id} label={name} on={(look.face ?? 'neutral') === id} onClick={() => setLook({ ...look, face: id })} />
      ))}
    </div>
    <div className="sub-h">{isAnimal(look) ? 'Fur' : 'Skin'}</div>
    <Swatches colors={isAnimal(look) ? speciesOf(look).furs : SKINS} value={look.skin} onPick={(i) => i !== null && setLook({ ...look, skin: i })} />
    <div className="sub-h">Brows</div>
    <div className="grid">
      {BROWS.map(([id, name]) => (
        <Tile key={id} id={id} label={name} on={look.brows === id} onClick={() => setLook({ ...look, brows: id })} />
      ))}
    </div>
    <div className="sub-h">Eyeshadow</div>
    <Swatches colors={SHADOW_COLORS} value={look.shadow} allowNone onPick={(i) => setLook({ ...look, shadow: i })} />
    <div className="sub-h">Lips</div>
    <Swatches colors={LIP_COLORS} value={look.lips} onPick={(i) => i !== null && setLook({ ...look, lips: i })} />
    <div className="sub-h">Blush</div>
    <Swatches colors={BLUSH_COLORS} value={look.blush} allowNone onPick={(i) => setLook({ ...look, blush: i })} />
    <div className="sub-h">Details</div>
    <div className="chips">
      <button className={`chip ${look.liner ? 'on' : ''}`} onClick={() => setLook({ ...look, liner: !look.liner })}>
        Winged liner
      </button>
      <button className={`chip ${look.freckles ? 'on' : ''}`} onClick={() => setLook({ ...look, freckles: !look.freckles })}>
        Freckles
      </button>
    </div>
  </>
);

// Girl and Guy are two separate characters: each keeps its own outfit.
const BodySwitch = ({ body, setBody }: { body: Body; setBody: (b: Body) => void }) => (
  <div className="bodysw" onPointerDown={(e) => e.stopPropagation()}>
    <button className={body === 'f' ? 'on' : ''} onClick={() => setBody('f')}>
      ♀ Girl
    </button>
    <button className={body === 'm' ? 'on' : ''} onClick={() => setBody('m')}>
      ♂ Guy
    </button>
  </div>
);

const HairPanel = ({ look, setLook }: { look: Look; setLook: (l: Look) => void }) => {
  const body: Body = look.body ?? 'f';
  const [other, setOther] = useState(false);
  const ids = HAIR_FOR[other ? (body === 'm' ? 'f' : 'm') : body];
  if (isAnimal(look))
    return (
      <div className="card">
        {speciesOf(look).name}s wear their fur. Hats, glasses and everything else still go on. Change the fur color in the Face tab.
      </div>
    );
  return (
    <>
      <div className="sub-h">Color</div>
      <Swatches colors={HAIR_COLORS} value={look.hairColor} onPick={(i) => i !== null && setLook({ ...look, hairColor: i })} />
      <div className="sub-h">Style</div>
      <BodyFilter body={body} all={other} setAll={setOther} />
      <div className="grid">
        {ids.map((id) => (
          <Tile key={id} id={id} label={HAIRS.find((h) => h[0] === id)?.[1] ?? id} on={look.hair === id} onClick={() => setLook({ ...look, hair: id })} />
        ))}
      </div>
    </>
  );
};

// Clothes are split into a men's and a women's section, like a real shop. Your own body's
// section opens first; the other one is a tap away (anyone can wear anything).
const BodyFilter = ({ body, all, setAll }: { body: Body; all: boolean; setAll: (b: boolean) => void }) => {
  const other: Body = body === 'm' ? 'f' : 'm';
  const label = (b: Body) => (b === 'm' ? "♂ Men's" : "♀ Women's");
  return (
    <div className="chips" style={{ marginBottom: 6 }}>
      <button className={`chip ${!all ? 'on' : ''}`} onClick={() => setAll(false)}>
        {label(body)}
      </button>
      <button className={`chip ${all ? 'on' : ''}`} onClick={() => setAll(true)}>
        {label(other)}
      </button>
    </div>
  );
};

const GarmentOptions = ({ g, onChange }: { g: Garment; onChange: (g: Garment) => void }) => {
  const it = itemById(g.id);
  return (
    <>
      {it?.colorable && (
        <>
          <div className="sub-h">Color</div>
          <Swatches colors={COLORS.map((c) => c.hex)} value={g.color} onPick={(i) => i !== null && onChange({ ...g, color: i })} />
        </>
      )}
      {it?.patternable && (
        <>
          <div className="sub-h">Pattern</div>
          <div className="chips">
            {PATTERNS.map((p) => (
              <button key={p} className={`chip ${g.pattern === p ? 'on' : ''}`} onClick={() => {
                  const { art: _art, ...rest } = g;
                  void _art;
                  onChange({ ...rest, pattern: p as Pattern });
                }}>
                {p === 'check' ? 'gingham' : p}
              </button>
            ))}
            <button className={`chip ${g.pattern === 'print' ? 'on' : ''}`} onClick={() => {
                const first = g.art ?? [...ARTS.keys()][0];
                if (!first) return toast('No prints yet. Draw the first one in the “Make a print” tab!');
                onChange({ ...g, pattern: 'print', art: first });
              }}>
              community print ✦
            </button>
          </div>
          {g.pattern === 'print' && <PrintPicker g={g} onChange={onChange} />}
          {g.pattern !== 'solid' && g.pattern !== 'print' && (
            <>
              <div className="sub-h">Pattern color</div>
              <Swatches colors={COLORS.map((c) => c.hex)} value={g.pcolor} onPick={(i) => i !== null && onChange({ ...g, pcolor: i })} />
            </>
          )}
        </>
      )}
    </>
  );
};

const BASE_LABEL: Record<string, string> = {
  pants: 'Pants', shorts: 'Shorts', skirt: 'Skirts', dress: 'Dresses', jumpsuit: 'Jumpsuits', set: 'Sets',
  bag: 'Bags', hat: 'Hats', hair: 'Hair', eyewear: 'Eyewear', jewelry: 'Jewelry', scarf: 'Scarves', belt: 'Belts', hand: 'Gloves', legs: 'Legs', tech: 'Tech',
};

const BaseFilter = ({ items, value, onPick }: { items: { base: string }[]; value: string; onPick: (b: string) => void }) => {
  const bases = [...new Set(items.map((i) => i.base))];
  if (bases.length < 2) return null;
  return (
    <div className="chips" style={{ marginBottom: 8 }}>
      {['all', ...bases].map((b) => (
        <button key={b} className={`chip ${value === b ? 'on' : ''}`} onClick={() => onPick(b)}>
          {b === 'all' ? 'All' : (BASE_LABEL[b] ?? b)}
        </button>
      ))}
    </div>
  );
};

// first pick in an empty slot starts in a colour that contrasts with the default outfit
const START_COLOR: Record<GSlot, number> = { top: 17, bottom: 9, dress: 3, outer: 15, shoes: 17 };

const GarmentPanel = ({ slot, look, setLook }: { slot: GSlot; look: Look; setLook: (l: Look) => void }) => {
  const [base, setBase] = useState('all');
  const [everything, setEverything] = useState(false);
  const body: Body = look.body ?? 'f';
  const cur = look[slot];
  const set = (g: Garment | null) => {
    const next: Look = { ...look, [slot]: g };
    if (g && slot === 'dress') {
      next.top = null;
      next.bottom = null;
    }
    // Leaving a dress: it replaced both halves, so put the missing half back instead of
    // leaving the doll half-dressed (picking a top used to leave no bottom at all).
    const dflt = defaultLook(body);
    if (g && (slot === 'top' || slot === 'bottom') && look.dress) {
      next.dress = null;
      if (slot === 'top' && !next.bottom) next.bottom = dflt.bottom;
      if (slot === 'bottom' && !next.top) next.top = dflt.top;
    }
    if (!g && slot === 'dress' && look.dress) {
      next.top = next.top ?? dflt.top;
      next.bottom = next.bottom ?? dflt.bottom;
    }
    setLook(next);
  };
  const all = ITEMS.filter((i) => i.slot === slot && fitsBody(i, everything ? (body === 'm' ? 'f' : 'm') : body));
  const items = all.filter((i) => base === 'all' || i.base === base);
  return (
    <>
      {cur && slot === 'outer' && !itemById(cur.id)?.p['cape'] && (
        <div className="chips" style={{ marginTop: 4 }}>
          <button className={`chip ${!cur.zip ? 'on' : ''}`} onClick={() => set({ ...cur, zip: false })}>
            Worn open
          </button>
          <button className={`chip ${cur.zip ? 'on' : ''}`} onClick={() => set({ ...cur, zip: true })}>
            Zipped / buttoned
          </button>
        </div>
      )}
      {cur && <GarmentOptions g={cur} onChange={set} />}
      <BodyFilter body={body} all={everything} setAll={setEverything} />
      <div className="sub-h">
        {slot === 'dress' ? 'Dresses, jumpsuits & sets (replace top + bottom)' : `Pick one · ${all.length} styles`}
      </div>
      <BaseFilter items={all} value={base} onPick={setBase} />
      <div className="grid">
        <button className={`tile txt none ${cur ? '' : 'on'}`} onClick={() => set(null)}>
          none
        </button>
        {items.map((it) => (
          <Tile
            key={it.id}
            id={it.id}
            label={it.name}
            sub={it.blurb}
            on={cur?.id === it.id}
            lock={lockCost(it.id)}
            onClick={() => set({ id: it.id, color: cur?.color ?? START_COLOR[slot], pattern: it.patternable ? (cur?.pattern ?? 'solid') : 'solid', pcolor: cur?.pcolor ?? 16, ...(slot === 'outer' && cur?.zip ? { zip: true } : {}) })}
          />
        ))}
      </div>
    </>
  );
};

const AccPanel = ({ look, setLook, focus, setFocus }: { look: Look; setLook: (l: Look) => void; focus: number; setFocus: (n: number) => void }) => {
  const [base, setBase] = useState('all');
  const [everything, setEverything] = useState(false);
  const body: Body = look.body ?? 'f';
  const remove = (idx: number) => {
    setLook({ ...look, acc: look.acc.filter((_, i) => i !== idx) });
    setFocus(Math.max(0, Math.min(focus, look.acc.length - 2)));
  };
  const wear = (id: string) => {
    const idx = look.acc.findIndex((a) => a.id === id);
    if (idx >= 0) return remove(idx); // tap a worn item again to take it off
    const it = itemById(id);
    const grp = it ? accGroup(it) : null;
    const clash = grp ? look.acc.findIndex((a) => {
      const o = itemById(a.id);
      return o ? accGroup(o) === grp : false;
    }) : -1;
    // sensible starting colour per kind; the player recolours from the chip row
    const startColor: Record<string, number> = { eyewear: 16, tech: 16, belt: 14, bag: 15, hat: 15, scarf: 0, hand: 16, legs: 17, hair: 3 };
    const g = { id, color: startColor[it?.base ?? ''] ?? 16, pattern: 'solid' as Pattern, pcolor: 17 };
    if (clash >= 0) {
      // same kind (e.g. a second hat) replaces the old one instead of stacking on top
      setLook({ ...look, acc: look.acc.map((a, i) => (i === clash ? { ...g, color: a.color } : a)) });
      setFocus(clash);
      return;
    }
    if (look.acc.length >= MAX_ACC) return toast(`${MAX_ACC} accessories max`);
    setLook({ ...look, acc: [...look.acc, g] });
    setFocus(look.acc.length);
  };
  const all = ITEMS.filter((i) => i.slot === 'acc' && fitsBody(i, everything ? (body === 'm' ? 'f' : 'm') : body));
  const cur = look.acc[focus];
  return (
    <>
      <div className="sub-h">
        Wearing · {look.acc.length}/{MAX_ACC} {look.acc.length > 0 && <span className="muted">· tap to recolor, × to remove</span>}
      </div>
      <div className="chips worn">
        {look.acc.length === 0 && <span className="muted">Nothing yet — stack as many as you like.</span>}
        {look.acc.map((a, i) => (
          <span key={a.id} className={`chip wornchip ${i === focus ? 'on' : ''}`}>
            <button onClick={() => setFocus(i)}>{itemById(a.id)?.name ?? a.id}</button>
            <button className="x" aria-label="remove" onClick={() => remove(i)}>
              ×
            </button>
          </span>
        ))}
      </div>
      {cur && <GarmentOptions g={cur} onChange={(g) => setLook({ ...look, acc: look.acc.map((x, i) => (i === focus ? g : x)) })} />}
      <BodyFilter body={body} all={everything} setAll={setEverything} />
      <BaseFilter items={all} value={base} onPick={setBase} />
      <div className="grid">
        {all
          .filter((i) => base === 'all' || i.base === base)
          .map((it) => (
            <Tile key={it.id} id={it.id} label={it.name} sub={it.blurb} lock={lockCost(it.id)} on={look.acc.some((x) => x.id === it.id)} onClick={() => wear(it.id)} />
          ))}
      </div>
    </>
  );
};

const PointPanel = ({
  look,
  setLook,
  focus,
  setFocus,
  placing,
  setPlacing,
}: {
  look: Look;
  setLook: (l: Look) => void;
  focus: number | null;
  setFocus: (n: number | null) => void;
  placing: StickerId | null;
  setPlacing: (s: StickerId | null) => void;
}) => {
  const cur = focus !== null ? look.stickers[focus] : undefined;
  const upd = (patch: Partial<NonNullable<typeof cur>>) =>
    focus !== null && setLook({ ...look, stickers: look.stickers.map((s, i) => (i === focus ? { ...s, ...patch } : s)) });
  return (
    <>
      <div className="sub-h">
        Point details · pick one, then tap the outfit · {look.stickers.length}/{MAX_STICKERS}
      </div>
      <div className="grid">
        {STICKERS.map((s) => (
          <button key={s} className={`tile ${placing === s ? 'on' : ''}`} onClick={() => setPlacing(placing === s ? null : s)}>
            <svg viewBox="-18 -18 36 36" dangerouslySetInnerHTML={{ __html: stickerSvg(s, '#f19bb4') }} />
            <span className="nm">{s}</span>
          </button>
        ))}
      </div>
      {cur && (
        <>
          <div className="sub-h">Selected sticker</div>
          <Swatches colors={COLORS.map((c) => c.hex)} value={cur.c} onPick={(i) => i !== null && upd({ c: i })} />
          <div className="range" style={{ marginTop: 8 }}>
            size
            <input type="range" min={0.6} max={2.2} step={0.1} value={cur.k} onChange={(e) => upd({ k: Number(e.target.value) })} />
          </div>
          <div className="chips" style={{ marginTop: 6 }}>
            <button
              className="chip"
              onClick={() => {
                setLook({ ...look, stickers: look.stickers.filter((_, i) => i !== focus) });
                setFocus(null);
              }}
            >
              Remove sticker
            </button>
          </div>
        </>
      )}
    </>
  );
};

const Runway = ({ data, wallet, onEdit, setData }: { data: InitResponse; wallet: Wallet; onEdit: () => void; setData: (d: InitResponse) => void }) => {
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    try {
      const r: RunwayResponse = await (await fetch('/api/runway')).json();
      setData({ ...data, runway: r.runway, entries: r.entries, mine: r.runway.find((e) => e.username === data.username) ?? data.mine });
    } finally {
      setBusy(false);
    }
  };
  const open = (e: Entry) => navigateTo(`https://www.reddit.com${e.permalink}`);
  const sorted = [...data.runway].sort((a, b) => b.score - a.score);
  return (
    <div className="app">
      <div className="hdr">
        <div className="hdr-top">
          <span className="mark">
            <b>FIT CHECK</b>#{data.info.day} runway
          </span>
          <span className="cost">
            {data.entries} fits · 🪙 {wallet.coins}
          </span>
        </div>
        <div className="theme">“{data.info.theme.title}”</div>
        <div className="blurb">
          {data.closed ? 'This runway is closed.' : 'Upvote your favorites in the comments. Most upvoted fit at 00:00 UTC wins the crown.'}
        </div>
      </div>
      <div className="scroll">
        {data.yesterday?.winner && (
          <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <img src={data.yesterday.winner.mediaUrl} alt="" style={{ width: 70, border: '2px solid var(--ink)' }} />
            <div>
              <div className="mark">👑 YESTERDAY · #{data.yesterday.info.day}</div>
              <h3>u/{data.yesterday.winner.username}</h3>
              <div className="blurb">
                won “{data.yesterday.info.theme.title}” with {data.yesterday.winner.score} upvotes
              </div>
            </div>
          </div>
        )}
        {sorted.length === 0 && <div className="card">No fits yet. Be the first on the runway.</div>}
        <div className="runway">
          {sorted.map((e, i) => (
            <button key={e.username} className={`fit ${e.username === data.username ? 'mine' : ''} ${i === 0 ? 'crown' : ''}`} onClick={() => open(e)}>
              <span className="rank">{i === 0 ? '👑 ' : ''}#{i + 1}</span>
              <img src={e.mediaUrl} alt={`u/${e.username}'s fit`} />
              <span className="meta">
                <span>u/{e.username}</span>
                <span>▲ {e.score}</span>
              </span>
            </button>
          ))}
        </div>
        <p className="note">Tap a fit to open its comment and upvote it.</p>
        <div className="card payouts">
          <div className="mark">🪙 WHEN THE RUNWAY CLOSES</div>
          <div className="pay-row">
            {REWARD_TABLE.map(([k, v]) => (
              <span key={k}>
                <b>{v}</b> {k}
              </span>
            ))}
          </div>
          <div className="blurb">Spend coins on locked pieces and animals. Make a print: you earn 🪙 5 each time someone posts a fit wearing it.</div>
        </div>
      </div>
      <div className="foot">
        <div className="row">
          <button className="ghost" onClick={refresh} disabled={busy}>
            {busy ? '…' : '↻ Refresh'}
          </button>
          {!data.mine && !data.closed && (
            <button className="go alt" style={{ flex: 2 }} onClick={onEdit}>
              Style my fit
            </button>
          )}
          {data.mine && (
            <button className="go" style={{ flex: 2 }} onClick={() => open(data.mine!)}>
              My fit · ▲ {data.mine.score}
            </button>
          )}
        </div>
        <div className="note">
          {data.me.streak > 1 ? `🔥 ${data.me.streak}-day streak · ` : ''}
          {data.me.wins > 0 ? `👑 ${data.me.wins} crowns · ` : ''}new theme daily at 00:05 UTC
        </div>
      </div>
    </div>
  );
};

// ---- Character: human or an unlockable animal ----
const CharacterPanel = ({ look, setLook }: { look: Look; setLook: (l: Look) => void }) => {
  const cur = look.species ?? 'human';
  const pick = (id: Species) => {
    if (id === cur) return;
    // fur and skin palettes differ in length: start each character on its first color
    const { species: _s, ...rest } = look;
    void _s;
    setLook(id === 'human' ? { ...rest, skin: 1 } : { ...rest, species: id, skin: 0 });
  };
  const owned = ownedSet();
  return (
    <>
      <div className="sub-h">Who walks the runway today? · try any, unlock to post</div>
      <div className="grid">
        {SPECIES.map((sp) => {
          const lock = sp.cost > 0 && !owned.has(speciesKey(sp.id)) ? sp.cost : 0;
          return (
            <button key={sp.id} className={`tile txt species ${cur === sp.id ? 'on' : ''} ${lock ? 'locked' : ''}`} onClick={() => pick(sp.id)}>
              {lock ? <span className="lk">🔒{lock}</span> : null}
              <span className="sp-dot" style={{ background: sp.furs[0] ?? SKINS[1] }} />
              <span className="nm2">{sp.name}</span>
            </button>
          );
        })}
      </div>
      <p className="note" style={{ textAlign: 'left' }}>
        Girl / Guy (top left) sets the body shape for every character. Animals keep all clothes, hats and stickers.
      </p>
    </>
  );
};

// ---- picking a community print for a garment ----
const PrintPicker = ({ g, onChange }: { g: Garment; onChange: (g: Garment) => void }) => {
  const [arts, setArts] = useState<ArtsResponse | null>(null);
  const [tab, setTab] = useState<'top' | 'fresh' | 'mine'>('top');
  useEffect(() => {
    void loadArts().then(setArts);
  }, []);
  const list = arts ? arts[tab] : [];
  return (
    <>
      <div className="chips" style={{ margin: '8px 0 6px' }}>
        {(['top', 'fresh', 'mine'] as const).map((t) => (
          <button key={t} className={`chip ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {t === 'top' ? 'Most worn' : t === 'fresh' ? 'New' : 'Mine'}
          </button>
        ))}
      </div>
      {!arts && <div className="muted">Loading prints…</div>}
      {arts && list.length === 0 && <div className="muted">{tab === 'mine' ? 'Draw one in the “Make a print” tab.' : 'No prints yet. Be the first: “Make a print” tab.'}</div>}
      <div className="grid prints">
        {list.map((a) => (
          <button key={a.id} className={`tile print ${g.art === a.id ? 'on' : ''}`} onClick={() => onChange({ ...g, pattern: 'print', art: a.id })} title={`${a.name} by u/${a.by}`}>
            <img src={printUrl(a.px, PALETTE[g.color]?.hex)} alt="" />
            <span className="nm">{a.name}</span>
            <span className="by">u/{a.by} · {a.uses}×</span>
          </button>
        ))}
      </div>
    </>
  );
};

// ---- Make a print: a 12x12 pixel editor that publishes to everyone ----
const blankPx = () => '.'.repeat(PRINT_SIZE * PRINT_SIZE);
const MakePanel = () => {
  const [px, setPx] = useState<string>(() => {
    try {
      return window.localStorage.getItem('fitcheck-print') ?? blankPx();
    } catch {
      return blankPx();
    }
  });
  const [ink, setInk] = useState<string>('0');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<ArtDef[]>([]);
  const painting = useRef(false);
  useEffect(() => {
    void loadArts().then((d) => d && setMine(d.mine));
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem('fitcheck-print', px);
    } catch {
      // ignore
    }
  }, [px]);
  const paint = (i: number) => setPx((cur) => (cur[i] === ink ? cur : cur.slice(0, i) + ink + cur.slice(i + 1)));
  const fromPoint = (e: RPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const c = Math.floor(((e.clientX - r.left) / r.width) * PRINT_SIZE);
    const row = Math.floor(((e.clientY - r.top) / r.height) * PRINT_SIZE);
    if (c < 0 || row < 0 || c >= PRINT_SIZE || row >= PRINT_SIZE) return;
    paint(row * PRINT_SIZE + c);
  };
  const publish = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/art', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, px }) });
      const d: ArtCreateResponse | { message: string } = await res.json();
      if (!res.ok || !('art' in d)) throw new Error('message' in d ? d.message : 'Could not publish');
      addArts([d.art]);
      setMine((m) => [d.art, ...m]);
      void loadArts(true);
      setName('');
      toast('Published! Everyone can wear it now. You earn 🪙 5 each time someone posts a fit in it.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not publish');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="make">
      <div className="sub-h">Draw a 12×12 print · it tiles across the fabric</div>
      <div className="make-row">
        <div
          className="pixgrid"
          onPointerDown={(e) => {
            painting.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            fromPoint(e);
          }}
          onPointerMove={(e) => painting.current && fromPoint(e)}
          onPointerUp={() => (painting.current = false)}
        >
          {[...px].map((c, i) => (
            <span key={i} style={{ background: c === '.' ? undefined : PALETTE[PRINT_CHARS.indexOf(c)]?.hex }} />
          ))}
        </div>
        <div className="make-side">
          <div className="tiled" style={{ backgroundImage: `url(${printUrl(px, '#f4efe6', 3)})` }} />
          <span className="muted">preview on fabric</span>
        </div>
      </div>
      <div className="swatches" style={{ marginTop: 8 }}>
        <button className={`sw off ${ink === '.' ? 'on' : ''}`} onClick={() => setInk('.')} aria-label="eraser" title="Eraser: lets the garment color show" />
        {PALETTE.map((c, i) => (
          <button key={c.hex} className={`sw ${ink === PRINT_CHARS[i] ? 'on' : ''}`} style={{ background: c.hex }} onClick={() => setInk(PRINT_CHARS[i]!)} aria-label={c.name} />
        ))}
      </div>
      <div className="make-row" style={{ marginTop: 10, alignItems: 'center' }}>
        <input className="namebox" value={name} maxLength={24} placeholder="Name it (e.g. Tiny pigeons)" onChange={(e) => setName(e.target.value)} />
        <button className="chip" onClick={() => setPx(blankPx())}>
          Clear
        </button>
        <button className="chip on" disabled={busy || name.trim().length < 2 || !/[^.]/.test(px)} onClick={publish}>
          {busy ? '…' : 'Publish'}
        </button>
      </div>
      {mine.length > 0 && (
        <>
          <div className="sub-h">Your prints · worn in {mine.reduce((a, m) => a + m.uses, 0)} fits</div>
          <div className="grid prints">
            {mine.map((a) => (
              <div key={a.id} className="tile print">
                <img src={printUrl(a.px)} alt="" />
                <span className="nm">{a.name}</span>
                <span className="by">{a.uses}× worn</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

// ---- once-a-day payout card ----
const ordinal = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? `${n}st` : n % 10 === 2 && n % 100 !== 12 ? `${n}nd` : n % 10 === 3 && n % 100 !== 13 ? `${n}rd` : `${n}th`);
const RewardPop = ({ wallet, onClose }: { wallet: Wallet; onClose: () => void }) => {
  const r = wallet.lastReward!;
  return (
    <div className="pop" onClick={onClose}>
      <div className="pop-card" onClick={(e) => e.stopPropagation()}>
        <div className="mark">FIT CHECK #{r.day} · RUNWAY CLOSED</div>
        <div className="pop-rank">{r.rank <= 3 ? ['👑', '🥈', '🥉'][r.rank - 1] : '✦'} {ordinal(r.rank)} of {r.of}</div>
        <div className="pop-coins">+🪙 {r.coins}</div>
        <div className="blurb">You now have 🪙 {wallet.coins}. Spend it on locked pieces or a new character.</div>
        <button className="go" onClick={onClose}>
          Nice
        </button>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
