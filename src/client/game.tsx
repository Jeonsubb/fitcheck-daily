import ICONS from '../shared/icons.json';
import {
  isMuted,
  isUnlocked,
  play as playBgm,
  setMuted,
  stop as stopBgm,
  unlock as unlockBgm,
} from './bgm';
import './index.css';

import {
  StrictMode,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as RPointerEvent,
} from 'react';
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
  PATTERNS,
  SHADOW_COLORS,
  SKINS,
  SPECIES,
  REWARD_TABLE,
  HAIR_FOR,
  isAnimal,
  lockedSpecies,
  speciesOf,
  accGroup,
  checkRules,
  defaultLook,
  fitsBody,
  newWardrobe,
  validateLook,
  validateWardrobe,
  itemById,
  signature,
  type Body,
  type Wardrobe,
  type Garment,
  type Look,
  type Pattern,
  type SpeciesDef,
  NOTE_MAX,
} from '../shared/wardrobe';
import {
  ROUND_SECONDS,
  fmtClock,
  keepQuotes,
  type BuyResponse,
  type Entry,
  type InitResponse,
  type Wallet,
  type RunwayResponse,
  type StartResponse,
  type SubmitResponse,
} from '../shared/api';
import { createDoll, type Doll } from './three/doll';

type View = 'intro' | 'edit' | 'confirm' | 'runway';
type Tab =
  | 'char'
  | 'face'
  | 'hair'
  | 'top'
  | 'bottom'
  | 'dress'
  | 'outer'
  | 'shoes'
  | 'acc'
  | 'bg';
const TABS: [Tab, string][] = [
  ['char', 'Character'],
  ['face', 'Face'],
  ['hair', 'Hair'],
  ['top', 'Tops'],
  ['bottom', 'Bottoms'],
  ['dress', 'Dresses'],
  ['outer', 'Outer'],
  ['shoes', 'Shoes'],
  ['acc', 'Accessories'],
  ['bg', 'Backdrop'],
];
// character thumbnails: one row in /species.webp, in SPECIES order (tools/build-icons.mjs)
const speciesPic = (i: number): CSSProperties => ({
  backgroundSize: `${SPECIES.length * 100}% 100%`,
  backgroundPosition: `${(i / (SPECIES.length - 1)) * 100}% 0`,
});
const Coins = ({ n }: { n: number }) => (
  <span className="coins" aria-label={`${n} coins`}>
    <i className="coin-dot" />
    {n}
  </span>
);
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
      const l = validateLook({
        ...defaultLook(),
        ...(JSON.parse(old) as object),
      });
      if (l) {
        const body = l.body ?? 'f';
        const w0 = newWardrobe();
        return {
          ...w0,
          body,
          looks: { ...w0.looks, [body]: { ...l, body } },
          at: 1,
        };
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
    setWd((w) => ({
      ...w,
      looks: { ...w.looks, [w.body]: { ...l, body: w.body } },
      at: Date.now(),
    }));
  const setBody = (b: Body) =>
    setWd((w) => ({ ...w, body: b, at: Date.now() }));
  const synced = useRef(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [note, setNote] = useState('');
  const [timeUp, setTimeUp] = useState(false);
  // the fit just posted: the runway opens on it in 3D so the player can spin and show it off
  const [justPosted, setJustPosted] = useState<Entry | null>(null);
  const [starting, setStarting] = useState(false);
  // end of the round in this device's clock (server start + 180 s, corrected for clock skew)
  const [deadline, setDeadline] = useState<number | undefined>(undefined);
  const [wallet, setWallet] = useState<Wallet>({
    coins: 0,
    owned: [],
    lastReward: null,
  });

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
        if (d.wallet) setWallet(d.wallet);
        if (d.startedAt !== null)
          setDeadline(
            d.startedAt + ROUND_SECONDS * 1000 - (d.serverNow - Date.now())
          );
        setData(d);
        if (d.mine || d.closed) setView('runway');
        else if (d.startedAt === null) setView('intro');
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
      void fetch('/api/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wd),
      }).catch(() => undefined);
    }, 700);
    return () => clearTimeout(t);
  }, [wd]);

  if (err)
    return (
      <div className="scroll">
        The fitting room is closed for a moment. Try again shortly.
      </div>
    );
  if (!data) return <div className="scroll mono">Steaming the clothes…</div>;

  const toConfirm = (image: string, auto: boolean) => {
    setPreview(image);
    setTimeUp(auto);
    setView('confirm');
  };

  const start = async () => {
    // inside the tap, so the browser allows the round music
    unlockBgm();
    setStarting(true);
    try {
      let startedAt = Date.now();
      let end = startedAt + ROUND_SECONDS * 1000;
      if (data.username) {
        const res = await fetch('/api/start', { method: 'POST' });
        const d: StartResponse | { message: string } = await res.json();
        if (!res.ok || !('startedAt' in d))
          throw new Error('message' in d ? d.message : 'failed');
        startedAt = d.startedAt;
        end = d.startedAt + ROUND_SECONDS * 1000 - (d.serverNow - Date.now());
      }
      setDeadline(end);
      // every round starts from a fresh avatar (same body as last time); the newer
      // timestamp makes this reset win over the old server draft too
      // the character (human or a bought animal, with its fur) carries over to the new round
      setWd((w) => {
        const fresh = newWardrobe();
        for (const b of ['f', 'm'] as const) {
          const old = w.looks[b];
          if (old.species && !lockedSpecies(old, wallet.owned))
            fresh.looks[b] = {
              ...fresh.looks[b],
              species: old.species,
              skin: old.skin,
            };
        }
        return { ...fresh, body: w.body, at: Date.now() };
      });
      setData({ ...data, startedAt });
      setView('edit');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not start');
    } finally {
      setStarting(false);
    }
  };

  const post = async () => {
    if (!preview) return;
    if (!data.username) return toast('Log in to post your fit');
    setPosting(true);
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ look, image: preview, note }),
      });
      const d: SubmitResponse | { message: string } = await res.json();
      if (!res.ok || !('entry' in d))
        throw new Error('message' in d ? d.message : 'failed');
      toast(
        d.postedAs === 'user'
          ? 'Your fit is in the comments!'
          : 'Posted! Upvotes on that comment count.'
      );
      setData({
        ...data,
        mine: d.entry,
        runway: [...data.runway, d.entry],
        entries: data.entries + 1,
      });
      setJustPosted(d.entry);
      setView('runway');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not post');
    } finally {
      setPosting(false);
    }
  };

  const closeReward = () => {
    setWallet({ ...wallet, lastReward: null });
    void fetch('/api/reward-seen', { method: 'POST' }).catch(() => undefined);
  };
  const reward = wallet.lastReward ? (
    <RewardCard wallet={wallet} onClose={closeReward} />
  ) : null;
  const buy = async (sp: SpeciesDef) => {
    if (!data.username) return toast('Log in to buy characters');
    if (wallet.coins < sp.cost)
      return toast(
        `You need ${sp.cost - wallet.coins} more coins. Place on the runway to earn them.`
      );
    try {
      const res = await fetch('/api/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ species: sp.id }),
      });
      const d: BuyResponse | { message: string } = await res.json();
      if (!res.ok || !('wallet' in d))
        throw new Error('message' in d ? d.message : 'Could not buy');
      setWallet(d.wallet);
      toast(`${sp.name} is yours!`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not buy');
    }
  };

  if (view === 'confirm' && preview) {
    return (
      <div className="app">
        <Header data={data} look={look} deadline={deadline} />
        <div className="scroll">
          {timeUp && (
            <div className="timeup">⏱ Time’s up! This is your fit.</div>
          )}
          <img className="preview" src={preview} alt="Your fit" />
          <label className="say">
            <span>Say something (optional)</span>
            <input
              value={note}
              maxLength={NOTE_MAX}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add a line to your comment"
              enterKeyHint="done"
            />
          </label>
          <p className="note">
            Tapping Post puts this picture in the comments of today’s post,
            from your account. Upvotes there decide the winner.
          </p>
        </div>
        <div className="foot">
          <div className="row">
            {!timeUp && (
              <button
                className="ghost"
                onClick={() => setView('edit')}
                disabled={posting}
              >
                ← Keep styling
              </button>
            )}
            <button
              className="go"
              style={{ flex: 2 }}
              onClick={post}
              disabled={posting}
            >
              {posting ? 'Posting…' : 'Post my fit'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'runway')
    return (
      <>
        <Runway
          data={data}
          onEdit={() => setView(data.startedAt === null ? 'intro' : 'edit')}
          setData={setData}
          initial={justPosted}
          myLook={look}
        />
        {reward}
      </>
    );

  if (view === 'intro')
    return (
      <>
        <Intro
          data={data}
          look={look}
          wallet={wallet}
          onStart={start}
          starting={starting}
          onRunway={() => setView('runway')}
        />
        {reward}
      </>
    );

  return (
    <Editor
      data={data}
      look={look}
      wallet={wallet}
      onBuy={buy}
      deadline={deadline}
      setLook={setLook}
      setBody={setBody}
      onDone={toConfirm}
      onRunway={() => setView('runway')}
    />
  );
};

const Intro = ({
  data,
  look,
  wallet,
  onStart,
  starting,
  onRunway,
}: {
  data: InitResponse;
  look: Look;
  wallet: Wallet;
  onStart: () => void;
  starting: boolean;
  onRunway: () => void;
}) => {
  const checks = checkRules(look, data.info.theme);
  return (
    <div className="app">
      <div className="hdr">
        <div className="hdr-top">
          <span className="mark">
            <b>FIT CHECK</b>#{data.info.day}
            <span className="mark-sub"> · today’s situation</span>
          </span>
          <span className="hdr-right">
            <span className="cost">{data.entries} fits</span>
            <Coins n={wallet.coins} />
          </span>
        </div>
      </div>
      <div className="scroll intro">
        <div className="intro-clock">{fmtClock(ROUND_SECONDS)}</div>
        <div className="theme">{keepQuotes(data.info.theme.title)}</div>
        {data.info.theme.blurb && (
          <div className="blurb twist">{data.info.theme.blurb}</div>
        )}
        {checks.length > 0 && (
          <div className="rules" style={{ justifyContent: 'center' }}>
            {checks.map((c) => (
              <span key={c.label} className="rule">
                ○ {c.label}
              </span>
            ))}
          </div>
        )}
        <ol className="how">
          <li>You get {ROUND_SECONDS} seconds to dress for the situation.</li>
          <li>Post early, or at 0:00 your fit goes out as it is.</li>
          <li>Everyone’s fits walk the runway. Upvotes pick today’s crown.</li>
          <li>
            Every fit earns coins when the runway closes (1st 300, 2nd 200,
            3rd 150). Coins buy animal characters. Clothes are always free.
          </li>
        </ol>
        <p className="note">
          One round per day. The clock keeps running if you leave.
        </p>
      </div>
      <div className="foot">
        <div className="row">
          {data.entries > 0 && (
            <button className="ghost" onClick={onRunway}>
              Runway ({data.entries})
            </button>
          )}
          <button
            className="go"
            style={{ flex: 2 }}
            onClick={onStart}
            disabled={starting}
          >
            {starting ? '…' : `Start ▸ ${fmtClock(ROUND_SECONDS)}`}
          </button>
        </div>
      </div>
    </div>
  );
};

// Ticks every 250 ms and returns the seconds left until `deadline` (device ms).
const useSecondsLeft = (deadline: number | undefined) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === undefined) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline === undefined ? null : Math.max(0, (deadline - now) / 1000);
};

const Clock = ({ left }: { left: number }) => (
  <span
    className={`clock ${left <= 10 ? 'hot' : left <= 30 ? 'warm' : ''}`}
    aria-label={`${Math.ceil(left)} seconds left`}
  >
    ⏱ {fmtClock(left)}
  </span>
);

const Header = ({
  data,
  look,
  deadline,
  coins,
}: {
  data: InitResponse;
  look: Look;
  deadline?: number | undefined;
  coins?: number;
}) => {
  const checks = checkRules(look, data.info.theme);
  const left = useSecondsLeft(deadline);
  return (
    <div className="hdr">
      <div className="hdr-top">
        <span className="mark">
          <b>FIT CHECK</b>#{data.info.day}
          <span className="mark-sub"> · today’s situation</span>
        </span>
        <span className="hdr-right">
          {coins !== undefined && <Coins n={coins} />}
          {left !== null && <Clock left={left} />}
        </span>
      </div>
      <div className="theme">{keepQuotes(data.info.theme.title)}</div>
      {data.info.theme.blurb && (
        <div className="blurb twist">{data.info.theme.blurb}</div>
      )}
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
  look,
  wallet,
  onBuy,
  setLook,
  setBody,
  onDone,
  onRunway,
  deadline,
}: {
  data: InitResponse;
  look: Look;
  wallet: Wallet;
  onBuy: (sp: SpeciesDef) => Promise<void>;
  deadline: number | undefined;
  setLook: (l: Look) => void;
  setBody: (b: Body) => void;
  onDone: (image: string, timeUp: boolean) => void;
  onRunway: () => void;
}) => {
  const [tab, setTab] = useState<Tab>('char');
  const locked = lockedSpecies(look, wallet.owned);
  const [buying, setBuying] = useState(false);
  const buyLocked = async () => {
    if (!locked) return;
    setBuying(true);
    await onBuy(locked);
    setBuying(false);
  };
  const [accFocus, setAccFocus] = useState(0);
  const [muted, setMutedState] = useState(isMuted());
  const hostRef = useRef<HTMLDivElement>(null);
  const dollRef = useRef<Doll | null>(null);
  const dragRef = useRef<{ x: number; yaw: number } | null>(null);
  const checks = checkRules(look, data.info.theme);
  const ready = checks.every((c) => c.ok) && !locked;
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
  // round music: plays while styling, stops when the editor closes (post, time up, runway)
  useEffect(() => {
    if (deadline !== undefined && isUnlocked()) playBgm(deadline);
  }, [deadline]);
  useEffect(() => () => stopBgm(), []);
  // every tap re-arms the audio: after a mid-round reload (no Start tap) the first tap starts
  // the music, and a phone that suspended the audio (call, lock screen) gets it back
  const wake = () => {
    if (deadline !== undefined && unlockBgm()) playBgm(deadline);
  };

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dollRef.current;
    if (!d) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, yaw: d.getYaw() };
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = dollRef.current;
    const st = dragRef.current;
    if (d && st) d.setYaw(st.yaw + (e.clientX - st.x) * 0.012);
  };
  const onUp = () => {
    dragRef.current = null;
  };

  const finish = (auto = false) => {
    const d = dollRef.current;
    if (!d) return;
    // time ran out on an animal that was only tried on: it walks as the human instead
    if (auto && locked) {
      const human: Look = { ...look, species: 'human', skin: 1 };
      setLook(human);
      d.setLook(human);
    }
    try {
      onDone(
        d.snapshot({
          title: data.info.theme.title,
          user: data.username ?? 'you',
          day: data.info.day,
        }),
        auto
      );
    } catch {
      toast('Could not render your fit');
    }
  };

  // When the clock hits 0:00 the outfit is locked and sent to the post screen as it is.
  // `look` is read through a ref so the snapshot uses the latest outfit, after React has applied it.
  const left = useSecondsLeft(deadline) ?? ROUND_SECONDS;
  const fired = useRef(false);
  useEffect(() => {
    if (left > 0 || fired.current || data.mine) return;
    fired.current = true;
    // give the doll one frame to show the last change before the snapshot
    requestAnimationFrame(() => finish(true));
  });

  return (
    <div className="app" onPointerDownCapture={wake}>
      <Header
        data={data}
        look={look}
        deadline={deadline}
        coins={wallet.coins}
      />
      <div
        className="stage"
        style={{ background: BACKDROPS[look.bg] }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      >
        <div className="doll3d" ref={hostRef} />
        <BodySwitch body={look.body ?? 'f'} setBody={setBody} />
        {locked && (
          <div className="trybar" onPointerDown={(e) => e.stopPropagation()}>
            <span>Trying on: {locked.name}</span>
            <button onClick={buyLocked} disabled={buying}>
              {wallet.coins >= locked.cost ? 'Buy' : 'Need'}{' '}
              <Coins n={locked.cost} />
            </button>
          </div>
        )}
        <button
          className="sound"
          aria-label={muted ? 'Turn music on' : 'Turn music off'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            setMuted(!muted);
            setMutedState(!muted);
          }}
        >
          {muted ? '♪ off' : '♪ on'}
        </button>
        <div className="stage-hint">
          <span>drag to spin</span>
        </div>
      </div>
      <div className="tabs">
        {TABS.map(([t, label]) => (
          <button
            key={t}
            className={`tab ${tab === t ? 'on' : ''}`}
            onClick={() => setTab(t)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="panel">
        {tab === 'char' && (
          <CharPanel look={look} setLook={setLook} owned={wallet.owned} />
        )}
        {tab === 'face' && <FacePanel look={look} setLook={setLook} />}
        {tab === 'hair' && <HairPanel look={look} setLook={setLook} />}
        {(tab === 'top' ||
          tab === 'bottom' ||
          tab === 'dress' ||
          tab === 'outer' ||
          tab === 'shoes') && (
          <GarmentPanel key={tab} slot={tab} look={look} setLook={setLook} />
        )}
        {tab === 'acc' && (
          <AccPanel
            look={look}
            setLook={setLook}
            focus={accFocus}
            setFocus={setAccFocus}
          />
        )}
        {tab === 'bg' && (
          <>
            <div className="sub-h">Backdrop</div>
            <div className="swatches">
              {BACKDROPS.map((c, i) => (
                <button
                  key={c}
                  className={`sw ${look.bg === i ? 'on' : ''}`}
                  style={{ background: c }}
                  onClick={() => setLook({ ...look, bg: i })}
                />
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
          <button
            className="go"
            style={{ flex: 2 }}
            disabled={!ready || !!data.mine}
            onClick={() => finish()}
          >
            {data.mine
              ? 'Already posted today'
              : locked
                ? `Buy the ${locked.name} to post`
                : ready
                  ? 'Post it ▸'
                  : 'Meet the rules'}
          </button>
        </div>
        <div className="note">
          {locked
            ? 'Try-ons are free. At 0:00 an unbought animal posts as your human. · '
            : !ready && firstFail
              ? `Still needed: ${firstFail.label} · `
              : ''}
          at 0:00 your fit posts as it is
        </div>
      </div>
    </div>
  );
};

const Swatches = ({
  colors,
  value,
  onPick,
  allowNone,
}: {
  colors: string[];
  value: number | null;
  onPick: (i: number | null) => void;
  allowNone?: boolean;
}) => (
  <div className="swatches">
    {allowNone && (
      <button
        className={`sw off ${value === null ? 'on' : ''}`}
        onClick={() => onPick(null)}
        aria-label="none"
      />
    )}
    {colors.map((c, i) => (
      <button
        key={c + i}
        className={`sw ${value === i ? 'on' : ''}`}
        style={{ background: c }}
        onClick={() => onPick(i)}
        aria-label={c}
      />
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
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${(c / (cols - 1)) * 100}% ${(r / (rows - 1)) * 100}%`,
  };
};

const Tile = ({
  id,
  on,
  onClick,
  label,
  sub,
  price,
}: {
  id: string;
  on: boolean;
  onClick: () => void;
  label: string;
  sub?: string;
  price?: number;
}) => {
  const ic = iconStyle(id);
  return (
    <button
      className={`tile ${ic ? 'pic' : 'txt'} ${on ? 'on' : ''}`}
      onClick={onClick}
      data-id={id}
      title={sub ? `${label}: ${sub}` : label}
    >
      {price !== undefined && price > 0 && <span className="px">${price}</span>}
      {ic && <span className="ic" style={ic} />}
      <span className="nm2">{label}</span>
      {sub && !ic && <span className="sub">{sub}</span>}
    </button>
  );
};

const FacePanel = ({
  look,
  setLook,
}: {
  look: Look;
  setLook: (l: Look) => void;
}) => (
  <>
    <div className="sub-h">Expression (how is today going?)</div>
    <div className="grid">
      {FACES.map(([id, name]) => (
        <Tile
          key={id}
          id={id}
          label={name}
          on={(look.face ?? 'neutral') === id}
          onClick={() => setLook({ ...look, face: id })}
        />
      ))}
    </div>
    <div className="sub-h">{isAnimal(look) ? 'Fur' : 'Skin'}</div>
    <Swatches
      colors={isAnimal(look) ? speciesOf(look).furs : SKINS}
      value={look.skin}
      onPick={(i) => i !== null && setLook({ ...look, skin: i })}
    />
    <div className="sub-h">Brows</div>
    <div className="grid">
      {BROWS.map(([id, name]) => (
        <Tile
          key={id}
          id={id}
          label={name}
          on={look.brows === id}
          onClick={() => setLook({ ...look, brows: id })}
        />
      ))}
    </div>
    <div className="sub-h">Eyeshadow</div>
    <Swatches
      colors={SHADOW_COLORS}
      value={look.shadow}
      allowNone
      onPick={(i) => setLook({ ...look, shadow: i })}
    />
    <div className="sub-h">Lips</div>
    <Swatches
      colors={LIP_COLORS}
      value={look.lips}
      onPick={(i) => i !== null && setLook({ ...look, lips: i })}
    />
    <div className="sub-h">Blush</div>
    <Swatches
      colors={BLUSH_COLORS}
      value={look.blush}
      allowNone
      onPick={(i) => setLook({ ...look, blush: i })}
    />
    <div className="sub-h">Details</div>
    <div className="chips">
      <button
        className={`chip ${look.liner ? 'on' : ''}`}
        onClick={() => setLook({ ...look, liner: !look.liner })}
      >
        Winged liner
      </button>
      <button
        className={`chip ${look.freckles ? 'on' : ''}`}
        onClick={() => setLook({ ...look, freckles: !look.freckles })}
      >
        Freckles
      </button>
    </div>
  </>
);

// Girl and Guy are two separate characters: each keeps its own outfit.
const BodySwitch = ({
  body,
  setBody,
}: {
  body: Body;
  setBody: (b: Body) => void;
}) => (
  <div className="bodysw" onPointerDown={(e) => e.stopPropagation()}>
    <button className={body === 'f' ? 'on' : ''} onClick={() => setBody('f')}>
      ♀ Girl
    </button>
    <button className={body === 'm' ? 'on' : ''} onClick={() => setBody('m')}>
      ♂ Guy
    </button>
  </div>
);

// Who walks today: humans are free, animals are bought with coins (Girl/Guy still sets the body).
const CharPanel = ({
  look,
  setLook,
  owned,
}: {
  look: Look;
  setLook: (l: Look) => void;
  owned: string[];
}) => {
  const cur = speciesOf(look).id;
  return (
    <>
      <div className="sub-h">Who walks today? Try anyone, buy to post</div>
      <div className="grid chars">
        {SPECIES.map((sp, i) => {
          const have = sp.cost === 0 || owned.includes(sp.id);
          return (
            <button
              key={sp.id}
              className={`tile pic char ${cur === sp.id ? 'on' : ''}`}
              onClick={() =>
                setLook({
                  ...look,
                  species: sp.id,
                  // humans keep their skin tone; animals start on their first fur
                  skin:
                    sp.id === 'human'
                      ? Math.min(look.skin, SKINS.length - 1)
                      : 0,
                })
              }
            >
              {!have && (
                <span className="price">
                  <Coins n={sp.cost} />
                </span>
              )}
              <span className="ic" style={speciesPic(i)} />
              <span className="nm2">{sp.name}</span>
            </button>
          );
        })}
      </div>
    </>
  );
};

const RewardCard = ({
  wallet,
  onClose,
}: {
  wallet: Wallet;
  onClose: () => void;
}) => {
  const r = wallet.lastReward!;
  const next = SPECIES.filter(
    (sp) => sp.cost > 0 && !wallet.owned.includes(sp.id)
  ).sort((a, b) => a.cost - b.cost)[0];
  const ord = (n: number) =>
    n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th');
  return (
    <div className="reward" role="dialog" aria-label="Runway payout">
      <div className="reward-card">
        <div className="sub-h">Fit Check #{r.day} · runway closed</div>
        <div className="reward-rank">
          {ord(r.rank)} <span>of {r.of} fits</span>
        </div>
        <div className="reward-coins">+{r.coins} coins</div>
        <p className="note">
          You now have <Coins n={wallet.coins} />
          {next
            ? wallet.coins >= next.cost
              ? ` · enough for the ${next.name}!`
              : ` · ${next.cost - wallet.coins} more for the ${next.name}`
            : ''}
        </p>
        <table className="payout">
          <tbody>
            {REWARD_TABLE.map(([k, v]) => (
              <tr key={k}>
                <td>{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="go" onClick={onClose}>
          Nice
        </button>
      </div>
    </div>
  );
};

const HairPanel = ({
  look,
  setLook,
}: {
  look: Look;
  setLook: (l: Look) => void;
}) => {
  const body: Body = look.body ?? 'f';
  const [other, setOther] = useState(false);
  const ids = HAIR_FOR[other ? (body === 'm' ? 'f' : 'm') : body];
  return (
    <>
      <div className="sub-h">Color</div>
      <Swatches
        colors={HAIR_COLORS}
        value={look.hairColor}
        onPick={(i) => i !== null && setLook({ ...look, hairColor: i })}
      />
      <div className="sub-h">Style</div>
      <BodyFilter body={body} all={other} setAll={setOther} />
      <div className="grid">
        {ids.map((id) => (
          <Tile
            key={id}
            id={id}
            label={HAIRS.find((h) => h[0] === id)?.[1] ?? id}
            on={look.hair === id}
            onClick={() => setLook({ ...look, hair: id })}
          />
        ))}
      </div>
    </>
  );
};

// Clothes are split into a men's and a women's section, like a real shop. Your own body's
// section opens first; the other one is a tap away (anyone can wear anything).
const BodyFilter = ({
  body,
  all,
  setAll,
}: {
  body: Body;
  all: boolean;
  setAll: (b: boolean) => void;
}) => {
  const other: Body = body === 'm' ? 'f' : 'm';
  const label = (b: Body) => (b === 'm' ? "♂ Men's" : "♀ Women's");
  return (
    <div className="chips" style={{ marginBottom: 6 }}>
      <button
        className={`chip ${!all ? 'on' : ''}`}
        onClick={() => setAll(false)}
      >
        {label(body)}
      </button>
      <button
        className={`chip ${all ? 'on' : ''}`}
        onClick={() => setAll(true)}
      >
        {label(other)}
      </button>
    </div>
  );
};

const GarmentOptions = ({
  g,
  onChange,
}: {
  g: Garment;
  onChange: (g: Garment) => void;
}) => {
  const it = itemById(g.id);
  return (
    <>
      {it?.colorable && (
        <>
          <div className="sub-h">Color</div>
          <Swatches
            colors={COLORS.map((c) => c.hex)}
            value={g.color}
            onPick={(i) => i !== null && onChange({ ...g, color: i })}
          />
        </>
      )}
      {it?.patternable && (
        <>
          <div className="sub-h">Pattern</div>
          <div className="chips">
            {PATTERNS.map((p) => (
              <button
                key={p}
                className={`chip ${g.pattern === p ? 'on' : ''}`}
                onClick={() => onChange({ ...g, pattern: p as Pattern })}
              >
                {p === 'check' ? 'gingham' : p === 'tiedye' ? 'tie-dye' : p}
              </button>
            ))}
          </div>
        </>
      )}
      {it && (it.twoTone || (it.patternable && g.pattern !== 'solid')) && (
        <>
          <div className="sub-h">
            {g.pattern !== 'solid' ? 'Pattern color' : 'Accent color'}
          </div>
          <Swatches
            colors={COLORS.map((c) => c.hex)}
            value={g.pcolor}
            onPick={(i) => i !== null && onChange({ ...g, pcolor: i })}
          />
        </>
      )}
    </>
  );
};

const BASE_LABEL: Record<string, string> = {
  pants: 'Pants',
  shorts: 'Shorts',
  skirt: 'Skirts',
  dress: 'Dresses',
  jumpsuit: 'Jumpsuits',
  set: 'Sets',
  bag: 'Bags',
  hat: 'Hats',
  hair: 'Hair',
  eyewear: 'Eyewear',
  jewelry: 'Jewelry',
  scarf: 'Scarves',
  belt: 'Belts',
  hand: 'Gloves',
  legs: 'Legs',
  tech: 'Tech',
  back: 'Wings & tails',
  neck: 'Ties',
  held: 'Props',
};

const BaseFilter = ({
  items,
  value,
  onPick,
}: {
  items: { base: string }[];
  value: string;
  onPick: (b: string) => void;
}) => {
  const bases = [...new Set(items.map((i) => i.base))];
  if (bases.length < 2) return null;
  return (
    <div className="chips" style={{ marginBottom: 8 }}>
      {['all', ...bases].map((b) => (
        <button
          key={b}
          className={`chip ${value === b ? 'on' : ''}`}
          onClick={() => onPick(b)}
        >
          {b === 'all' ? 'All' : (BASE_LABEL[b] ?? b)}
        </button>
      ))}
    </div>
  );
};

// first pick in an empty slot starts in a colour that contrasts with the default outfit
const START_COLOR: Record<GSlot, number> = {
  top: 17,
  bottom: 9,
  dress: 3,
  outer: 15,
  shoes: 17,
};

const GarmentPanel = ({
  slot,
  look,
  setLook,
}: {
  slot: GSlot;
  look: Look;
  setLook: (l: Look) => void;
}) => {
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
  const all = ITEMS.filter(
    (i) =>
      i.slot === slot &&
      fitsBody(i, everything ? (body === 'm' ? 'f' : 'm') : body)
  );
  const items = all.filter((i) => base === 'all' || i.base === base);
  return (
    <>
      {cur && slot === 'outer' && !itemById(cur.id)?.p['cape'] && (
        <div className="chips" style={{ marginTop: 4 }}>
          <button
            className={`chip ${!cur.zip ? 'on' : ''}`}
            onClick={() => set({ ...cur, zip: false })}
          >
            Worn open
          </button>
          <button
            className={`chip ${cur.zip ? 'on' : ''}`}
            onClick={() => set({ ...cur, zip: true })}
          >
            Zipped / buttoned
          </button>
        </div>
      )}
      {cur && <GarmentOptions g={cur} onChange={set} />}
      <BodyFilter body={body} all={everything} setAll={setEverything} />
      <div className="sub-h">
        {slot === 'dress'
          ? 'Dresses, jumpsuits & sets (replace top + bottom)'
          : `Pick one · ${all.length} styles`}
      </div>
      <BaseFilter items={all} value={base} onPick={setBase} />
      <div className="grid">
        <button
          className={`tile txt none ${cur ? '' : 'on'}`}
          onClick={() => set(null)}
        >
          none
        </button>
        {items.map((it) => (
          <Tile
            key={it.id}
            id={it.id}
            label={it.name}
            sub={it.blurb}
            on={cur?.id === it.id}
            onClick={() => {
              // statement pieces bring their own colours; plain pieces keep what you had on,
              // unless that was a statement piece's signature look
              const sig = signature(it);
              const keep =
                cur && !Object.keys(signature(itemById(cur.id))).length
                  ? cur
                  : null;
              set({
                id: it.id,
                color: sig.color ?? keep?.color ?? START_COLOR[slot],
                pattern: it.patternable
                  ? (sig.pattern ?? keep?.pattern ?? 'solid')
                  : 'solid',
                pcolor: sig.pcolor ?? keep?.pcolor ?? 16,
                ...(slot === 'outer' && cur?.zip ? { zip: true } : {}),
              });
            }}
          />
        ))}
      </div>
    </>
  );
};

const AccPanel = ({
  look,
  setLook,
  focus,
  setFocus,
}: {
  look: Look;
  setLook: (l: Look) => void;
  focus: number;
  setFocus: (n: number) => void;
}) => {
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
    const clash = grp
      ? look.acc.findIndex((a) => {
          const o = itemById(a.id);
          return o ? accGroup(o) === grp : false;
        })
      : -1;
    // sensible starting colour per kind; the player recolours from the chip row
    const startColor: Record<string, number> = {
      eyewear: 16,
      tech: 16,
      belt: 14,
      bag: 15,
      hat: 15,
      scarf: 0,
      hand: 16,
      legs: 17,
      hair: 3,
    };
    const g = {
      id,
      color: startColor[it?.base ?? ''] ?? 16,
      pattern: 'solid' as Pattern,
      pcolor: 17,
      ...signature(it),
    };
    if (clash >= 0) {
      // same kind (e.g. a second hat) replaces the old one instead of stacking on top
      setLook({
        ...look,
        acc: look.acc.map((a, i) =>
          i === clash ? { ...g, color: signature(it).color ?? a.color } : a
        ),
      });
      setFocus(clash);
      return;
    }
    if (look.acc.length >= MAX_ACC) return toast(`${MAX_ACC} accessories max`);
    setLook({ ...look, acc: [...look.acc, g] });
    setFocus(look.acc.length);
  };
  const all = ITEMS.filter(
    (i) =>
      i.slot === 'acc' &&
      fitsBody(i, everything ? (body === 'm' ? 'f' : 'm') : body)
  );
  const cur = look.acc[focus];
  return (
    <>
      <div className="sub-h">
        Wearing · {look.acc.length}/{MAX_ACC}{' '}
        {look.acc.length > 0 && (
          <span className="muted">· tap to recolor, × to remove</span>
        )}
      </div>
      <div className="chips worn">
        {look.acc.length === 0 && (
          <span className="muted">
            Nothing yet — stack as many as you like.
          </span>
        )}
        {look.acc.map((a, i) => (
          <span
            key={a.id}
            className={`chip wornchip ${i === focus ? 'on' : ''}`}
          >
            <button onClick={() => setFocus(i)}>
              {itemById(a.id)?.name ?? a.id}
            </button>
            <button className="x" aria-label="remove" onClick={() => remove(i)}>
              ×
            </button>
          </span>
        ))}
      </div>
      {cur && (
        <GarmentOptions
          g={cur}
          onChange={(g) =>
            setLook({
              ...look,
              acc: look.acc.map((x, i) => (i === focus ? g : x)),
            })
          }
        />
      )}
      <BodyFilter body={body} all={everything} setAll={setEverything} />
      <BaseFilter items={all} value={base} onPick={setBase} />
      <div className="grid">
        {all
          .filter((i) => base === 'all' || i.base === base)
          .map((it) => (
            <Tile
              key={it.id}
              id={it.id}
              label={it.name}
              sub={it.blurb}
              on={look.acc.some((x) => x.id === it.id)}
              onClick={() => wear(it.id)}
            />
          ))}
      </div>
    </>
  );
};

const Runway = ({
  data,
  onEdit,
  setData,
  initial,
  myLook,
}: {
  data: InitResponse;
  onEdit: () => void;
  setData: (d: InitResponse) => void;
  initial: Entry | null;
  /** fallback for a fit posted before entries carried their outfit */
  myLook: Look;
}) => {
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(data.joined);
  // Join is its own tap (Devvit user-action rules). Reddit enables it once an app version is
  // approved; until then point at the subreddit's own Join button instead of failing loudly.
  const join = async () => {
    setJoined(true);
    try {
      const res = await fetch('/api/join', { method: 'POST' });
      if (!res.ok) throw new Error();
      toast(`Joined r/${data.subreddit}. Tomorrow’s situation will find you.`);
    } catch {
      toast(`Couldn’t join from here. Use Join at the top of r/${data.subreddit}.`);
    }
  };
  const refresh = async () => {
    setBusy(true);
    try {
      const r: RunwayResponse = await (await fetch('/api/runway')).json();
      setData({
        ...data,
        runway: r.runway,
        entries: r.entries,
        mine: r.runway.find((e) => e.username === data.username) ?? data.mine,
      });
    } finally {
      setBusy(false);
    }
  };
  const open = (e: Entry) => navigateTo(`https://www.reddit.com${e.permalink}`);
  const [viewing, setViewingRaw] = useState<Entry | null>(initial);
  const setViewing = (e: Entry | null) =>
    setViewingRaw(
      e && !e.look && e.username === data.username ? { ...e, look: myLook } : e
    );
  const sorted = [...data.runway].sort((a, b) => b.score - a.score);
  return (
    <div className="app">
      {viewing && (
        <FitViewer
          entry={viewing}
          onClose={() => setViewing(null)}
          onVote={() => open(viewing)}
        />
      )}
      <div className="hdr">
        <div className="hdr-top">
          <span className="mark">
            <b>FIT CHECK</b>#{data.info.day} runway
          </span>
          <span className="cost">{data.entries} fits</span>
        </div>
        <div className="theme">{keepQuotes(data.info.theme.title)}</div>
        <div className="blurb">
          {data.closed
            ? 'This runway is closed.'
            : 'Upvote your favorites in the comments. Most upvoted fit at 00:00 UTC wins the crown.'}
        </div>
      </div>
      <div className="scroll">
        {data.yesterday?.winner && (
          <div
            className="card"
            style={{ display: 'flex', gap: 12, alignItems: 'center' }}
          >
            <img
              src={data.yesterday.winner.mediaUrl}
              alt=""
              style={{ width: 70, border: '2px solid var(--ink)' }}
            />
            <div>
              <div className="mark">
                👑 YESTERDAY · #{data.yesterday.info.day}
              </div>
              <h3>u/{data.yesterday.winner.username}</h3>
              <div className="blurb">
                won “{data.yesterday.info.theme.title.replace(/[“”]/g, '')}”
                with {data.yesterday.winner.score} upvotes
              </div>
            </div>
          </div>
        )}
        {sorted.length === 0 && (
          <div className="card">No fits yet. Be the first on the runway.</div>
        )}
        <div className="runway">
          {sorted.map((e, i) => (
            <button
              key={e.username}
              className={`fit ${e.username === data.username ? 'mine' : ''} ${i === 0 ? 'crown' : ''}`}
              onClick={() => setViewing(e)}
            >
              <span className="rank">
                {i === 0 ? '👑 ' : ''}#{i + 1}
              </span>
              <img src={e.mediaUrl} alt={`u/${e.username}'s fit`} />
              <span className="meta">
                <span>u/{e.username}</span>
                <span>
                  {typeof e.secs === 'number' ? `⏱${fmtClock(e.secs)} ` : ''}▲{' '}
                  {e.score}
                </span>
              </span>
              {e.note && <span className="said">“{e.note}”</span>}
            </button>
          ))}
        </div>
        <p className="note">Tap a fit to spin it in 3D and upvote it.</p>
      </div>
      <div className="foot">
        <div className="row">
          <button className="ghost" onClick={refresh} disabled={busy}>
            {busy ? '…' : '↻ Refresh'}
          </button>
          {!data.mine && !data.closed && (
            <button className="go alt" style={{ flex: 2 }} onClick={onEdit}>
              {data.startedAt === null
                ? `Play · ${fmtClock(ROUND_SECONDS)}`
                : 'Back to my fit'}
            </button>
          )}
          {data.mine && (
            <button
              className="go"
              style={{ flex: 2 }}
              onClick={() => setViewing(data.mine)}
            >
              My fit · ▲ {data.mine.score}
            </button>
          )}
        </div>
        <div className="me-row">
          {data.avatar && <img className="ava" src={data.avatar} alt="" />}
          <span className="note">
            {data.me.streak > 1 ? `🔥 ${data.me.streak}-day streak · ` : ''}
            {data.me.wins > 0 ? `👑 ${data.me.wins} crowns · ` : ''}new theme
            daily at 00:05 UTC
          </span>
          {!joined && data.subreddit && (
            <button className="join" onClick={join}>
              Join r/{data.subreddit}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// Full-screen look at one posted fit: the live 3D doll (drag to spin, slow turn until touched),
// or the posted photo for entries that carry no outfit data.
const FitViewer = ({
  entry,
  onClose,
  onVote,
}: {
  entry: Entry;
  onClose: () => void;
  onVote: () => void;
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const dollRef = useRef<Doll | null>(null);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const touched = useRef(false);
  const look = entry.look;
  useEffect(() => {
    if (!look || !hostRef.current) return;
    const d = createDoll(hostRef.current);
    dollRef.current = d;
    d.setLook(look);
    let raf = 0;
    const spin = () => {
      if (!touched.current) d.setYaw(d.getYaw() + 0.012);
      raf = requestAnimationFrame(spin);
    };
    raf = requestAnimationFrame(spin);
    return () => {
      cancelAnimationFrame(raf);
      d.dispose();
      dollRef.current = null;
    };
  }, [look]);
  return (
    <div className="viewer">
      <div className="viewer-top">
        <span className="mark">u/{entry.username}</span>
        <span className="cost">
          {typeof entry.secs === 'number' ? `⏱${fmtClock(entry.secs)} · ` : ''}▲{' '}
          {entry.score}
        </span>
      </div>
      {look ? (
        <div
          className="stage viewer-stage"
          style={{ background: BACKDROPS[look.bg] }}
          onPointerDown={(e) => {
            const d = dollRef.current;
            if (!d) return;
            touched.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, yaw: d.getYaw() };
          }}
          onPointerMove={(e) => {
            const d = dollRef.current;
            if (d && drag.current)
              d.setYaw(drag.current.yaw + (e.clientX - drag.current.x) * 0.012);
          }}
          onPointerUp={() => (drag.current = null)}
        >
          <div className="doll3d" ref={hostRef} />
          <div className="stage-hint">
            <span>drag to spin 360°</span>
          </div>
        </div>
      ) : (
        <div className="viewer-stage viewer-img">
          <img src={entry.mediaUrl} alt={`u/${entry.username}'s fit`} />
        </div>
      )}
      {entry.note && <div className="viewer-said">“{entry.note}”</div>}
      <div className="foot">
        <div className="row">
          <button className="ghost" onClick={onClose}>
            ← Back
          </button>
          <button className="go" style={{ flex: 2 }} onClick={onVote}>
            ▲ Upvote on Reddit
          </button>
        </div>
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
