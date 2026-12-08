// Round music: a steady, tense loop for the 180-second round (Web Audio only, no audio
// files, nothing to license). Two loops are pre-rendered once with an OfflineAudioContext:
// a lo-fi house groove, and the same groove faster for the last 30 seconds. Everything
// (the loop switch, the ticking clock over the last 10 seconds, the buzzer at 0:00) is
// scheduled on the audio clock up front, so busy UI work such as switching tabs can't
// make the music stutter or stop. Browsers only allow audio after a tap, so `unlock()`
// must be called from a tap handler (Start, or the first tap in the editor).

const MUTE_KEY = 'fitcheck-mute';
const VOL = 0.55;
const FAST_AT = 30; // seconds left when the rhythm speeds up
const TICKS = 10; // seconds left when the clock starts ticking

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let loops: Promise<{ slow: AudioBuffer; fast: AudioBuffer }> | null = null;
let live: AudioScheduledSourceNode[] = [];
let playing = false;
let token = 0;
let roundEnd = 0; // audio time of 0:00
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
})();

// ---- voices: each takes the context and the node to play into ----
type Ctx = BaseAudioContext;
const env = (
  g: GainNode,
  t: number,
  peak: number,
  dec: number,
  att = 0.004
) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + att);
  g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
};
const noiseBuf = (c: Ctx) => {
  const len = Math.floor(c.sampleRate * 0.3);
  const b = c.createBuffer(1, len, c.sampleRate);
  const d = b.getChannelData(0);
  let seed = 1;
  for (let i = 0; i < len; i++) {
    seed = (seed * 16807) % 2147483647;
    d[i] = (seed / 2147483647) * 2 - 1;
  }
  return b;
};
const kick = (c: Ctx, out: AudioNode, t: number) => {
  const o = c.createOscillator();
  const g = c.createGain();
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
  env(g, t, 0.72, 0.22, 0.002);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.3);
};
const hat = (
  c: Ctx,
  out: AudioNode,
  nb: AudioBuffer,
  t: number,
  amp: number,
  dec = 0.03
) => {
  const s = c.createBufferSource();
  s.buffer = nb;
  const f = c.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 7500;
  const g = c.createGain();
  env(g, t, 0.13 * amp, dec, 0.001);
  s.connect(f).connect(g).connect(out);
  s.start(t);
  s.stop(t + 0.1);
};
const tick = (c: Ctx, out: AudioNode, t: number, hi: boolean) => {
  const o = c.createOscillator();
  o.type = 'triangle';
  o.frequency.value = hi ? 1760 : 1320;
  const g = c.createGain();
  env(g, t, 0.4, 0.05, 0.001);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.08);
  return o;
};
const buzzer = (c: Ctx, out: AudioNode, t: number) => {
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(220, t);
  o.frequency.exponentialRampToValueAtTime(110, t + 0.6);
  const g = c.createGain();
  env(g, t, 0.4, 0.6, 0.005);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.7);
  return o;
};

// "Lo-fi house": dusty electric-piano chords (Am7 / Fmaj7) and a light swing over a gentle
// four-on-the-floor kick, offbeat hats, a soft snare and a round sine bass on the offbeats.
// The fast loop is the same groove at a higher tempo with extra 16th hats.
const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const tone = (
  c: Ctx,
  out: AudioNode,
  t: number,
  midi: number,
  dur: number,
  type: OscillatorType,
  amp: number,
  cutoff = 0,
  att = 0.005
) => {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = hz(midi);
  const g = c.createGain();
  env(g, t, amp, dur, att);
  if (cutoff) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    o.connect(f).connect(g);
  } else o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + att + dur + 0.05);
};
const snare = (c: Ctx, out: AudioNode, nb: AudioBuffer, t: number) => {
  const s = c.createBufferSource();
  s.buffer = nb;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1700;
  f.Q.value = 0.9;
  const g = c.createGain();
  env(g, t, 0.2, 0.15, 0.001);
  s.connect(f).connect(g).connect(out);
  s.start(t);
  s.stop(t + 0.2);
};
// tape hiss under the whole loop
const hiss = (c: Ctx, out: AudioNode, nb: AudioBuffer, len: number) => {
  const s = c.createBufferSource();
  s.buffer = nb;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 3000;
  const g = c.createGain();
  g.gain.value = 0.012;
  s.connect(f).connect(g).connect(out);
  s.start(0);
  s.stop(len);
};
const CHORDS = [
  [57, 60, 64, 67],
  [53, 57, 60, 64],
];
const render = (bpm: number, fast: boolean, rate: number) => {
  const l = 60 / bpm / 4; // one 16th
  const len = l * 32; // two bars
  const c = new OfflineAudioContext(1, Math.round(len * rate), rate);
  const out = c.createGain();
  out.gain.value = 1.05;
  out.connect(c.destination);
  const nb = noiseBuf(c);
  hiss(c, out, nb, len);
  for (let i = 0; i < 32; i++) {
    const s = i % 16;
    const t = i * l;
    const sw = i % 2 ? l * 0.12 : 0; // light swing on the off 16ths
    const bar = i < 16 ? 0 : 1;
    if (s % 4 === 0) kick(c, out, t);
    if (s === 4 || s === 12) snare(c, out, nb, t);
    if (s % 4 === 2) hat(c, out, nb, t + sw, 0.6, 0.07);
    if (fast && s % 2 === 1) hat(c, out, nb, t + sw, 0.3, 0.02);
    if (s === 0 || s === 7)
      for (const m of CHORDS[bar]!)
        tone(c, out, t + sw, m, l * (s ? 6 : 7), 'triangle', 0.04, 1500, 0.015);
    if (s % 4 === 2)
      tone(c, out, t, bar ? 41 : 45, l * 1.5, 'sine', 0.26, 0, 0.01);
  }
  return c.startRendering();
};

const ensure = () => {
  if (ctx) return ctx;
  const AC =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : VOL;
  master.connect(ctx.destination);
  const rate = ctx.sampleRate;
  loops = Promise.all([render(104, false, rate), render(126, true, rate)]).then(
    ([slow, fast]) => ({ slow, fast })
  );
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else if (playing) void ctx.resume();
  });
  return ctx;
};

/** Call from a tap handler so the browser lets the page make sound. */
export const unlock = () => {
  const c = ensure();
  if (c && c.state !== 'running') void c.resume();
  return !!c;
};

export const isUnlocked = () => !!ctx;

const loopAt = (buf: AudioBuffer, from: number, to: number) => {
  const s = ctx!.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.connect(master!);
  s.start(Math.max(ctx!.currentTime, from));
  s.stop(to);
  live.push(s);
};

/** Start the round loop for a round that ends at `end` (device ms). */
export const play = (end: number) => {
  if (playing || !ctx || !master || !loops) return;
  playing = true;
  const my = ++token;
  void ctx.resume();
  void loops.then(({ slow, fast }) => {
    if (my !== token || !ctx || !master) return;
    const t0 = ctx.currentTime + 0.05;
    const left = (end - Date.now()) / 1000 - 0.05;
    if (left <= 0) return;
    const tEnd = t0 + left;
    roundEnd = tEnd;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(muted ? 0 : VOL, ctx.currentTime);
    if (left > FAST_AT) {
      loopAt(slow, t0, tEnd - FAST_AT);
      loopAt(fast, tEnd - FAST_AT, tEnd);
    } else loopAt(fast, t0, tEnd);
    for (let k = TICKS; k >= 1; k--) {
      const t = tEnd - k;
      if (t >= t0) live.push(tick(ctx, master, t, k <= 3));
    }
    live.push(buzzer(ctx, master, tEnd));
  });
};

/** Stop the music. At 0:00 everything is already scheduled to end, so the buzzer plays out. */
export const stop = () => {
  if (!playing) return;
  playing = false;
  token++;
  if (!ctx || !master) return;
  const t = ctx.currentTime;
  if (roundEnd && t >= roundEnd - 1) {
    live = [];
    return;
  }
  master.gain.cancelScheduledValues(t);
  master.gain.setValueAtTime(master.gain.value, t);
  master.gain.linearRampToValueAtTime(0, t + 0.3);
  for (const s of live)
    try {
      s.stop(t + 0.32);
    } catch {
      // already stopped
    }
  live = [];
};

export const isMuted = () => muted;

export const setMuted = (m: boolean) => {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    // storage blocked: the choice lasts for this session only
  }
  if (ctx && master) {
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(master.gain.value, t);
    master.gain.linearRampToValueAtTime(m || !playing ? 0 : VOL, t + 0.15);
  }
};
