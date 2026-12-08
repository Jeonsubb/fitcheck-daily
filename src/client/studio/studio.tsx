import { StrictMode, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import CATALOG0 from '../../shared/catalog.json';
import STYLE0 from '../../shared/style.json';
import SIT0 from '../../shared/situations.json';
import { createDoll, type Doll, type Style } from '../three/doll';
import {
  BROWS,
  COLORS,
  FACES,
  HAIRS,
  HAIR_COLORS,
  PATTERNS as ALL_PATTERNS,
  defaultLook,
  itemById,
  signature,
  parseParams,
  setCatalog,
  setSituations,
  type Look,
  type Garment,
  type Pattern,
  type RawItem,
} from '../../shared/wardrobe';

type Item = RawItem & { no?: number; features?: string };
type Situation = { title: string; twist: string };
type Saved = { catalog: Item[]; style: Style; situations: Situation[] };

const KEY = 'fitcheck-studio-v1';
const OUTFIT_KEY = 'fitcheck-studio-outfit';
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const DEFAULTS: Saved = { catalog: clone(CATALOG0) as Item[], style: clone(STYLE0), situations: clone(SIT0) };

const load = (): Saved => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const got = JSON.parse(raw) as Partial<Saved>;
      // keep new style knobs when an older saved style lacks them
      return { ...clone(DEFAULTS), ...got, style: { ...clone(DEFAULTS.style), ...(got.style ?? {}) } };
    }
  } catch {
    /* storage unavailable */
  }
  return clone(DEFAULTS);
};
const save = (s: Saved) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
};

const CATS = ['Tops', 'Bottoms', 'Dresses & Sets', 'Outerwear', 'Shoes', 'Accessories'];
const PREFIX: Record<string, string> = { Tops: 'to', Bottoms: 'bo', 'Dresses & Sets': 'dr', Outerwear: 'ou', Shoes: 'sh', Accessories: 'ac' };
const SLOT: Record<string, keyof Look> = { Tops: 'top', Bottoms: 'bottom', 'Dresses & Sets': 'dress', Outerwear: 'outer', Shoes: 'shoes', Accessories: 'acc' };
const PATTERNS: Pattern[] = ALL_PATTERNS;

const paramsToStr = (p: Record<string, string>) =>
  Object.entries(p)
    .map(([k, v]) => (v === '1' ? k : `${k}=${v}`))
    .join(';');

const download = (name: string, data: unknown) => {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

// ---------- small UI bits ----------
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="row">
    <span>{label}</span>
    <div>{children}</div>
  </label>
);
const Slider = ({ label, v, min, max, step = 0.01, on }: { label: string; v: number; min: number; max: number; step?: number; on: (n: number) => void }) => (
  <Row label={label}>
    <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} />
    <input className="num" type="number" step={step} value={v} onChange={(e) => on(Number(e.target.value))} />
  </Row>
);
const ColorList = ({ list, on }: { list: string[]; on: (l: string[]) => void }) => (
  <div className="clist">
    {list.map((c, i) => (
      <span key={i} className="cl">
        <input type="color" value={c} onChange={(e) => on(list.map((x, j) => (j === i ? e.target.value : x)))} />
        <button className="x" onClick={() => on(list.filter((_, j) => j !== i))} title="Remove">
          ×
        </button>
      </span>
    ))}
    <button className="mini" onClick={() => on([...list, '#cccccc'])}>
      + Color
    </button>
  </div>
);

// ---------- 3D preview ----------
const Preview = ({ look, catalog, style, onDoll }: { look: Look; catalog: unknown; style: Style; onDoll: (d: Doll) => void }) => {
  const host = useRef<HTMLDivElement>(null);
  const doll = useRef<Doll | null>(null);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  useEffect(() => {
    const d = createDoll(host.current!);
    doll.current = d;
    onDoll(d);
    const ro = new ResizeObserver(() => d.resize());
    ro.observe(host.current!);
    return () => {
      ro.disconnect();
      d.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => doll.current?.setStyle(clone(style)), [style]);
  // catalog edits change how the same ids are drawn, so rebuild on those too
  useEffect(() => doll.current?.setLook(look), [look, catalog]);
  return (
    <div
      className="stage"
      ref={host}
      style={{ background: style.backdrops[look.bg] ?? '#eee' }}
      onPointerDown={(e) => (drag.current = { x: e.clientX, yaw: doll.current?.getYaw() ?? 0 })}
      onPointerMove={(e) => drag.current && doll.current?.setYaw(drag.current.yaw + (e.clientX - drag.current.x) * 0.012)}
      onPointerUp={() => (drag.current = null)}
      onPointerLeave={() => (drag.current = null)}
    />
  );
};

// ---------- Items ----------
const ItemsPanel = ({ catalog, setCat, sel, setSel }: { catalog: Item[]; setCat: (c: Item[]) => void; sel: string; setSel: (id: string) => void }) => {
  const [cat, setCatF] = useState(() => catalog.find((i) => i.id === sel)?.category ?? CATS[0]!);
  const [q, setQ] = useState('');
  const list = catalog.filter((i) => i.category === cat && (q === '' || `${i.id} ${i.name_en} ${i.base}`.toLowerCase().includes(q.toLowerCase())));
  const item = catalog.find((i) => i.id === sel);
  const bases = useMemo(() => [...new Set(catalog.filter((i) => i.category === cat).map((i) => i.base))].sort(), [catalog, cat]);
  // known values per param key, for this base
  const known = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const it of catalog) {
      if (item && it.base !== item.base) continue;
      for (const [k, v] of Object.entries(parseParams(it.params))) {
        if (!m.has(k)) m.set(k, new Set());
        m.get(k)!.add(v);
      }
    }
    return m;
  }, [catalog, item]);

  const patch = (p: Partial<Item>) => setCat(catalog.map((i) => (i.id === sel ? { ...i, ...p } : i)));
  const params = item ? parseParams(item.params) : {};
  const setParam = (k: string, v: string | null, rename?: string) => {
    const o: Record<string, string> = {};
    for (const [kk, vv] of Object.entries(params)) {
      if (kk === k) {
        if (v !== null) o[rename ?? kk] = v;
      } else o[kk] = vv;
    }
    if (!(k in params) && v !== null) o[k] = v;
    patch({ params: paramsToStr(o) });
  };
  const nextId = (c: string) => {
    const pre = PREFIX[c] ?? 'xx';
    let n = 1;
    while (catalog.some((i) => i.id === `${pre}${String(n).padStart(2, '0')}`)) n++;
    return `${pre}${String(n).padStart(2, '0')}`;
  };
  const add = (from?: Item) => {
    const id = nextId(cat);
    const base: Item = from
      ? { ...from, id, name_en: from.name_en + ' (copy)' }
      : { id, category: cat, name_en: 'New item', base: bases[0] ?? 'tee', params: '', coins: 0, features: '' };
    const idx = from ? catalog.indexOf(from) + 1 : catalog.length;
    const next = [...catalog];
    next.splice(idx, 0, base);
    setCat(next);
    setSel(id);
  };
  const del = () => {
    if (!item) return;
    const idx = list.indexOf(item);
    setCat(catalog.filter((i) => i.id !== sel));
    setSel(list[idx + 1]?.id ?? list[idx - 1]?.id ?? '');
  };

  return (
    <div className="items">
      <div className="itemlist">
        <select value={cat} onChange={(e) => setCatF(e.target.value)}>
          {CATS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input placeholder="Search (name, base)" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="scroll">
          {list.map((i) => (
            <button key={i.id} className={i.id === sel ? 'li on' : 'li'} onClick={() => setSel(i.id)}>
              <b>{i.name_en}</b>
              <small>
                {i.id} · {i.base}
              </small>
            </button>
          ))}
        </div>
        <button className="mini" onClick={() => add()}>
          + New item
        </button>
      </div>
      {item ? (
        <div className="form">
          <h3>
            {item.id} <span className="muted">{item.category}</span>
          </h3>
          <Row label="English name">
            <input value={item.name_en} onChange={(e) => patch({ name_en: e.target.value })} />
          </Row>
          <Row label="Category">
            <select value={item.category} onChange={(e) => patch({ category: e.target.value })}>
              {CATS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Row>
          <Row label="Section">
            <select value={item.gender ?? 'u'} onChange={(e) => patch({ gender: e.target.value })}>
              <option value="u">Unisex (shown in both)</option>
              <option value="f">Women's</option>
              <option value="m">Men's</option>
            </select>
          </Row>
          <Row label="Base shape">
            <input list="bases" value={item.base} onChange={(e) => patch({ base: e.target.value })} />
            <datalist id="bases">
              {bases.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </Row>
          <Row label="Description">
            <input value={item.features ?? ''} onChange={(e) => patch({ features: e.target.value })} />
          </Row>
          <h4>Parameters</h4>
          <p className="muted">Values used by other items with the same base appear in the dropdown. You can also type your own.</p>
          {Object.entries(params).map(([k, v]) => (
            <div className="param" key={k}>
              <input className="pk" value={k} onChange={(e) => setParam(k, v, e.target.value)} />
              <input className="pv" list={`pv-${k}`} value={v} onChange={(e) => setParam(k, e.target.value)} />
              <datalist id={`pv-${k}`}>
                {[...(known.get(k) ?? [])].map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
              <button className="x" onClick={() => setParam(k, null)}>
                ×
              </button>
            </div>
          ))}
          <div className="param">
            <select
              value=""
              onChange={(e) => {
                const k = e.target.value;
                if (k) setParam(k, [...(known.get(k) ?? ['1'])][0] ?? '1');
              }}
            >
              <option value="">+ Add parameter…</option>
              {[...known.keys()]
                .filter((k) => !(k in params))
                .map((k) => (
                  <option key={k}>{k}</option>
                ))}
            </select>
          </div>
          <Row label="Raw params">
            <input className="mono" value={item.params} onChange={(e) => patch({ params: e.target.value })} />
          </Row>
          <div className="btns">
            <button onClick={() => add(item)}>Duplicate</button>
            <button className="danger" onClick={del}>
              Delete
            </button>
          </div>
        </div>
      ) : (
        <div className="form muted">Pick an item on the left.</div>
      )}
    </div>
  );
};

// ---------- Style ----------
const NUM: [keyof Style, string, number, number][] = [
  ['headScale', 'Head size', 1.1, 2.6],
  ['headY', 'Head height', 1.6, 2.5],
  ['bodyWiden', 'Body chubbiness', 0.9, 1.7],
  ['legLength', 'Leg length', 0.6, 1.6],
  ['outline', 'Outer outline width', 0, 3],
  ['lineWidth', 'Inner line width', 0.5, 3],
  ['lineStrength', 'Inner line strength', 0, 1],
  ['wobble', 'Hand-drawn wobble', 0, 2],
  ['paper', 'Paper grain', 0, 1.5],
  ['folds', 'Fold lines', 0, 1],
  ['hatch', 'Shadow hatching', 0, 1],
  ['rim', 'Rim light', 0, 1],
  ['eyeSize', 'Eye size', 0.6, 1.8],
  ['blushStrength', 'Blush strength', 0, 1.6],
  ['bounce', 'Bounce', 0, 2.5],
];
const COLS: [keyof Style, string][] = [
  ['outlineColor', 'Outline color'],
  ['rimColor', 'Rim light color'],
  ['eyeColor', 'Iris color'],
  ['shadowTint', 'Shadow tint'],
];
const StylePanel = ({ style, set }: { style: Style; set: (s: Style) => void }) => {
  const p = (k: keyof Style, v: unknown) => set({ ...style, [k]: v } as Style);
  return (
    <div className="form wide">
      <h4>Body</h4>
      {NUM.slice(0, 4).map(([k, l, a, b]) => (
        <Slider key={k} label={l} v={style[k] as number} min={a} max={b} on={(v) => p(k, v)} />
      ))}
      <h4>Drawing style</h4>
      {NUM.slice(4).map(([k, l, a, b]) => (
        <Slider key={k} label={l} v={style[k] as number} min={a} max={b} on={(v) => p(k, v)} />
      ))}
      {style.toonBands.map((v, i) => (
        <Slider key={i} label={`Shading band ${i + 1}`} v={v} min={0} max={1} on={(n) => p('toonBands', style.toonBands.map((x, j) => (j === i ? n : x)))} />
      ))}
      <Row label="Lashes">
        <input type="checkbox" checked={style.lashes} onChange={(e) => p('lashes', e.target.checked)} />
      </Row>
      {COLS.map(([k, l]) => (
        <Row key={k} label={l}>
          <input type="color" value={style[k] as string} onChange={(e) => p(k, e.target.value)} />
        </Row>
      ))}
      <h4>Skin tones</h4>
      <ColorList list={style.skins} on={(l) => p('skins', l)} />
      <h4>Backdrops</h4>
      <ColorList list={style.backdrops} on={(l) => p('backdrops', l)} />
    </div>
  );
};

// ---------- Situations ----------
const SitPanel = ({ list, set, sel, setSel }: { list: Situation[]; set: (l: Situation[]) => void; sel: number; setSel: (n: number) => void }) => {
  const upd = (i: number, x: Partial<Situation>) => set(list.map((s, j) => (j === i ? { ...s, ...x } : s)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const n = [...list];
    [n[i], n[j]] = [n[j]!, n[i]!];
    set(n);
    setSel(j);
  };
  return (
    <div className="form wide">
      <p className="muted">One per day, in order (#1 = day one). Loops back to the start after the last one.</p>
      {list.map((s, i) => (
        <div key={i} className={i === sel ? 'sit on' : 'sit'} onClick={() => setSel(i)}>
          <span className="day">#{i + 1}</span>
          <div>
            <input value={s.title} placeholder="Situation (e.g. Your ex’s wedding. You’re a guest.)" onChange={(e) => upd(i, { title: e.target.value })} />
            <textarea value={s.twist} rows={2} placeholder="Twist (e.g. You’re going. Look like your life got better without them.)" onChange={(e) => upd(i, { twist: e.target.value })} />
          </div>
          <div className="ctl">
            <button onClick={() => move(i, -1)}>↑</button>
            <button onClick={() => move(i, 1)}>↓</button>
            <button className="x" onClick={() => set(list.filter((_, j) => j !== i))}>
              ×
            </button>
          </div>
        </div>
      ))}
      <button className="mini" onClick={() => set([...list, { title: '', twist: '' }])}>
        + Add situation
      </button>
    </div>
  );
};

// ---------- App ----------
const App = () => {
  const [data, setData] = useState<Saved>(load);
  const [tab, setTab] = useState<'items' | 'style' | 'sit'>('items');
  const [sel, setSel] = useState('to01');
  const [sitSel, setSitSel] = useState(0);
  // The preview is a real outfit: picking an item puts it on (in its own slot) and leaves
  // everything else you've dressed alone.
  const [look, setLookRaw] = useState<Look>(() => {
    try {
      const raw = localStorage.getItem(OUTFIT_KEY);
      if (raw) return { ...defaultLook(), ...(JSON.parse(raw) as Partial<Look>) };
    } catch {
      /* ignore */
    }
    return { ...defaultLook(), face: 'neutral' };
  });
  const setLook = (l: Look) => {
    setLookRaw(l);
    try {
      localStorage.setItem(OUTFIT_KEY, JSON.stringify(l));
    } catch {
      /* ignore */
    }
  };
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [doll, setDoll] = useState<Doll | null>(null);

  // push edits into the live game modules
  useEffect(() => {
    setCatalog(data.catalog);
    setSituations(data.situations);
    save(data);
  }, [data]);

  const slotOf = (id: string) => SLOT[data.catalog.find((i) => i.id === id)?.category ?? ''];
  const worn = (id: string): Garment | undefined => {
    const slot = slotOf(id);
    if (slot === 'acc') return look.acc.find((a) => a.id === id);
    const g = slot ? (look[slot] as Garment | null) : null;
    return g && g.id === id ? g : undefined;
  };
  const wear = (id: string) => {
    const slot = slotOf(id);
    if (!slot) return;
    const it = itemById(id);
    const l: Look = { ...look, acc: [...look.acc] };
    if (slot === 'acc') {
      if (!l.acc.some((a) => a.id === id)) l.acc = [...l.acc, { id, color: 16, pattern: 'solid' as Pattern, pcolor: 17, ...signature(it) }].slice(-8);
    } else {
      const prev = l[slot] as Garment | null;
      const g: Garment = { id, color: prev?.color ?? 3, pattern: prev?.pattern ?? 'solid', pcolor: prev?.pcolor ?? 17, ...signature(it) };
      if (slot === 'dress') Object.assign(l, { dress: g, top: null, bottom: null });
      else if (slot === 'top' || slot === 'bottom') Object.assign(l, { [slot]: g, dress: null });
      else Object.assign(l, { [slot]: g });
    }
    setLook(l);
  };
  const selectItem = (id: string) => {
    setSel(id);
    if (id) wear(id);
  };
  const restyle = (patch: Partial<Garment>) => {
    const slot = slotOf(sel);
    if (!slot) return;
    if (slot === 'acc') setLook({ ...look, acc: look.acc.map((a) => (a.id === sel ? { ...a, ...patch } : a)) });
    else {
      const g = look[slot] as Garment | null;
      if (g) setLook({ ...look, [slot]: { ...g, ...patch } });
    }
  };
  const takeOff = (slot: keyof Look, id?: string) =>
    setLook(slot === 'acc' ? { ...look, acc: look.acc.filter((a) => a.id !== id) } : { ...look, [slot]: null });
  const cur = worn(sel);
  const color = cur?.color ?? -1;
  const pattern = cur?.pattern ?? 'solid';
  const wornList: { slot: keyof Look; g: Garment }[] = [
    ...(['top', 'bottom', 'dress', 'outer', 'shoes'] as const).flatMap((k) => (look[k] ? [{ slot: k as keyof Look, g: look[k]! }] : [])),
    ...look.acc.map((g) => ({ slot: 'acc' as keyof Look, g })),
  ];

  const flash = (m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(''), 2500);
  };
  const exportAll = () => {
    download('catalog.json', data.catalog);
    download('style.json', data.style);
    download('situations.json', data.situations);
    flash('Downloaded 3 files → overwrite them in src/shared/');
  };
  const importFiles = async (files: FileList | null) => {
    if (!files) return;
    const next = { ...data };
    for (const f of Array.from(files)) {
      try {
        const j = JSON.parse(await f.text()) as unknown;
        if (Array.isArray(j) && j[0] && 'params' in (j[0] as object)) next.catalog = j as Item[];
        else if (Array.isArray(j) && j[0] && 'twist' in (j[0] as object)) next.situations = j as Situation[];
        else if (j && typeof j === 'object' && 'headScale' in j) next.style = { ...DEFAULTS.style, ...(j as Style) };
        else throw new Error('unknown');
      } catch {
        flash(`${f.name}: unknown format`);
        return;
      }
    }
    setData(next);
    flash('Imported');
  };
  const snap = () => {
    if (!doll) return;
    const s = data.situations[sitSel] ?? data.situations[0];
    const url = doll.snapshot({ title: s?.title ?? 'Fit check', user: 'studio', day: sitSel + 1 });
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fitcheck-snapshot.jpg';
    a.click();
  };

  const sit = data.situations[sitSel];
  return (
    <div className="studio">
      <header>
        <h1>
          FIT CHECK <i>studio</i>
        </h1>
        <nav>
          <button className={tab === 'items' ? 'on' : ''} onClick={() => setTab('items')}>
            Items ({data.catalog.length})
          </button>
          <button className={tab === 'style' ? 'on' : ''} onClick={() => setTab('style')}>
            Drawing style
          </button>
          <button className={tab === 'sit' ? 'on' : ''} onClick={() => setTab('sit')}>
            Situations ({data.situations.length})
          </button>
        </nav>
        <div className="io">
          {msg && <span className="msg">{msg}</span>}
          <button onClick={() => fileRef.current?.click()}>Import</button>
          <input ref={fileRef} type="file" accept=".json" multiple hidden onChange={(e) => void importFiles(e.target.files)} />
          <button className="go" onClick={exportAll}>
            Export JSON
          </button>
          <button
            className="ghost"
            onClick={() => {
              if (confirm('Discard all edits and restore the originals?')) setData(clone(DEFAULTS));
            }}
          >
            Reset
          </button>
        </div>
      </header>
      <main>
        <section className="left">
          {tab === 'items' && <ItemsPanel catalog={data.catalog} setCat={(c) => setData({ ...data, catalog: c })} sel={sel} setSel={selectItem} />}
          {tab === 'style' && <StylePanel style={data.style} set={(s) => setData({ ...data, style: s })} />}
          {tab === 'sit' && <SitPanel list={data.situations} set={(l) => setData({ ...data, situations: l })} sel={sitSel} setSel={setSitSel} />}
        </section>
        <section className="right">
          {tab === 'sit' && sit && (
            <div className="card">
              <small>FIT CHECK #{sitSel + 1} · today&apos;s situation</small>
              <b>{sit.title || '…'}</b>
              <em>{sit.twist}</em>
            </div>
          )}
          <Preview look={look} catalog={data.catalog} style={data.style} onDoll={setDoll} />
          <div className="worn">
            <span className="muted">Wearing:</span>
            {wornList.map(({ slot, g }) => (
              <span key={g.id} className={g.id === sel ? 'wchip on' : 'wchip'}>
                <button onClick={() => setSel(g.id)}>{data.catalog.find((i) => i.id === g.id)?.name_en ?? g.id}</button>
                <button className="x" onClick={() => takeOff(slot, g.id)}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="knobs">
            {tab === 'items' && (
              <>
                <div className="sw">
                  {COLORS.map((c, i) => (
                    <button key={i} title={c.name} className={i === color ? 'on' : ''} style={{ background: c.hex }} onClick={() => restyle({ color: i })} />
                  ))}
                </div>
                <select value={pattern} onChange={(e) => restyle({ pattern: e.target.value as Pattern })}>
                  {PATTERNS.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </>
            )}
            <select value={look.body ?? 'f'} onChange={(e) => { const b = e.target.value as 'f' | 'm'; const d = defaultLook(b); setLook({ ...look, body: b, hair: d.hair, brows: d.brows, blush: d.blush }); }}>
              <option value="f">Female body</option>
              <option value="m">Male body</option>
            </select>
            <select value={look.face ?? 'neutral'} onChange={(e) => setLook({ ...look, face: e.target.value })}>
              {FACES.map(([k, n]) => (
                <option key={k} value={k}>
                  Face: {n}
                </option>
              ))}
            </select>
            <select value={look.hair} onChange={(e) => setLook({ ...look, hair: e.target.value })}>
              {HAIRS.map(([k, n]) => (
                <option key={k} value={k}>
                  Hair: {n}
                </option>
              ))}
            </select>
            <select value={look.hairColor} onChange={(e) => setLook({ ...look, hairColor: Number(e.target.value) })}>
              {HAIR_COLORS.map((_, i) => (
                <option key={i} value={i}>
                  Hair color {i + 1}
                </option>
              ))}
            </select>
            <select value={look.brows} onChange={(e) => setLook({ ...look, brows: e.target.value })}>
              {BROWS.map(([k, n]) => (
                <option key={k} value={k}>
                  Brows: {n}
                </option>
              ))}
            </select>
            <select value={look.skin} onChange={(e) => setLook({ ...look, skin: Number(e.target.value) })}>
              {data.style.skins.map((_, i) => (
                <option key={i} value={i}>
                  Skin {i + 1}
                </option>
              ))}
            </select>
            <select value={look.bg} onChange={(e) => setLook({ ...look, bg: Number(e.target.value) })}>
              {data.style.backdrops.map((_, i) => (
                <option key={i} value={i}>
                  Backdrop {i + 1}
                </option>
              ))}
            </select>
            <button onClick={snap}>Save snapshot</button>
          </div>
          <p className="muted hint">Drag to spin. Edits save automatically in this browser.</p>
        </section>
      </main>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
