// ===== DSP core (no DOM). Internal level convention: amplitude RMS 1.0 = 100 dB SPL =====
const REF = 100;
const AUD_F = [250, 500, 1000, 2000, 3000, 4000, 6000, 8000];
// Normal hearing threshold (approx. ISO 389-7 free field), dB SPL
const TN_F = [125, 250, 500, 1000, 2000, 3000, 4000, 6000, 8000, 12000];
const TN_V = [22, 11, 4.4, 2.4, -1.3, -5.8, -5.4, 4.4, 12.6, 20];
// 1/3-octave centres and rough long-term average speech spectrum (Byrne et al. 1994 shape), dB at 70 dB overall
const OCT_F = [125, 250, 500, 1000, 2000, 4000]; // octave bands for reverberation time
const TO_F = [125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000];
const LTASS = [57, 56, 56, 58, 59, 58, 58, 56, 53, 52, 50, 49, 47, 46, 46, 45, 44, 42, 40];
// SII 1/3-octave band importance (ANSI S3.5, 160-8000 Hz; 125 given 0)
const SII_I = [0, .0083, .0095, .015, .0289, .044, .0578, .0653, .0711, .0818, .0844, .0882, .0898, .0868, .0844, .0771, .0527, .0364, .0185];
// A-weighting at TO_F
const AW = [-16.1, -13.4, -10.9, -8.6, -6.6, -4.8, -3.2, -1.9, -.8, 0, .6, 1, 1.2, 1.3, 1.2, 1, .5, -.1, -1.1];

function interpLog(fs, vs, f) {
  if (f <= fs[0]) return vs[0];
  for (let i = 1; i < fs.length; i++) if (f <= fs[i]) {
    const t = Math.log(f / fs[i - 1]) / Math.log(fs[i] / fs[i - 1]);
    return vs[i - 1] + t * (vs[i] - vs[i - 1]);
  }
  return vs[vs.length - 1];
}
const lerpTab = (xs, ys, x) => { if (x <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (x - xs[i - 1]) / (xs[i] - xs[i - 1]) * (ys[i] - ys[i - 1]); return ys[ys.length - 1]; };
const dbp = p => 10 * Math.log10(p + 1e-20);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const erb = f => 24.7 * (4.37 * f / 1000 + 1);

// ---- radix-2 complex FFT ----
function makeFFT(n) {
  const lev = Math.log2(n) | 0, rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < lev; b++) r |= ((i >> b) & 1) << (lev - 1 - b); rev[i] = r; }
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  return function fft(re, im, inv) {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    const s = inv ? -1 : 1;
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2, step = n / size;
      for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
        const a = i + j, b = a + half, c = cos[k], d = s * sin[k];
        const tr = re[b] * c + im[b] * d, ti = -re[b] * d + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  };
}

// ---- band layout: 1/3-octave bands merged until each holds >= 1 FFT bin ----
function makeBands(fs, N) {
  const df = fs / N, nb = N / 2 + 1, raw = [];
  for (let i = 0; i < TO_F.length; i++) {
    const lo = i ? Math.sqrt(TO_F[i - 1] * TO_F[i]) : 0, hi = i < TO_F.length - 1 ? Math.sqrt(TO_F[i] * TO_F[i + 1]) : fs / 2;
    raw.push({ lo, hi, idx: [i] });
  }
  const bands = [];
  let cur = null;
  for (const b of raw) {
    if (!cur) cur = { lo: b.lo, hi: b.hi, idx: [...b.idx] }; else { cur.hi = b.hi; cur.idx.push(...b.idx); }
    const k0 = Math.ceil(cur.lo / df), k1 = Math.ceil(cur.hi / df) - 1;
    if (k1 >= k0) { cur.k0 = k0; cur.k1 = Math.min(k1, nb - 1); bands.push(cur); cur = null; }
  }
  if (cur) { const l = bands[bands.length - 1]; l.hi = cur.hi; l.idx.push(...cur.idx); l.k1 = nb - 1; }
  for (const b of bands) {
    b.fc = b.lo > 0 ? Math.sqrt(Math.max(b.lo, 20) * Math.min(b.hi, 12000)) : TO_F[b.idx[b.idx.length - 1]];
    b.ltass = dbp(b.idx.reduce((s, i) => s + 10 ** ((LTASS[i] - 70 + 65) / 10), 0)); // band level of 65 dB speech
    b.imp = b.idx.reduce((s, i) => s + SII_I[i], 0);
    b.aw = 10 * Math.log10(b.idx.reduce((s, i) => s + 10 ** ((LTASS[i] + AW[i]) / 10), 0) / b.idx.reduce((s, i) => s + 10 ** (LTASS[i] / 10), 0));
  }
  // per-bin interpolation weights between band centres (log frequency)
  const lb = new Int32Array(nb), wt = new Float32Array(nb), fcs = bands.map(b => b.fc);
  for (let k = 0; k < nb; k++) {
    const f = Math.max(k * df, 1);
    if (f <= fcs[0]) { lb[k] = 0; wt[k] = 0; continue; }
    if (f >= fcs[fcs.length - 1]) { lb[k] = fcs.length - 2; wt[k] = 1; continue; }
    let i = 1; while (fcs[i] < f) i++;
    lb[k] = i - 1; wt[k] = Math.log(f / fcs[i - 1]) / Math.log(fcs[i] / fcs[i - 1]);
  }
  return { bands, lb, wt, df, nb };
}

// ---- audiogram helpers ----
const hlAt = (hl, f) => interpLog(AUD_F, hl, f);
const tnAt = f => interpLog(TN_F, TN_V, f);

// ---- prescription (rough DSL v5 child-like / NAL-like approximation, NOT the licensed formulas) ----
function prescribe(hl, rule, bands) {
  return bands.map(b => {
    const h = Math.max(0, hlAt(hl, b.fc));
    const lowCut = lerpTab([250, 500, 1000], rule === 'nal' ? [-8, -4, 0] : [-5, -2, 0], b.fc);
    const g65 = clamp((rule === 'nal' ? 0.46 : 0.6) * h + lowCut, 0, 60);
    const cr = clamp(1 + Math.max(0, h - 20) / 40, 1, rule === 'nal' ? 2.5 : 3);
    const ct = b.ltass - 15;                     // compression threshold, band level (~50 dB SPL speech)
    const mpo = clamp(96 + 0.25 * h, 96, 120);   // band output limit, dB SPL
    return { g65, cr, ct, mpo, h, ref: b.ltass };
  });
}
// static gain (dB) for a band input level L
function wdrcGain(p, L) {
  const Lc = Math.max(L, p.ct);
  let g = p.g65 + (1 / p.cr - 1) * (Lc - p.ref);
  if (L + g > p.mpo) g = p.mpo - L;
  return g;
}

// ---- generic streaming STFT processor ----
class Stft {
  constructor(fs, N, hop, frameFn) {
    Object.assign(this, { fs, N, hop, frameFn });
    this.fft = makeFFT(N);
    this.win = new Float32Array(N);
    for (let i = 0; i < N; i++) this.win[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    this.norm = hop * 2 / N; // sqrt-hann^2 = hann; OLA of hann at hop sums to N/(2hop)
    this.inBuf = new Float32Array(N); this.outBuf = new Float32Array(N);
    this.re = new Float64Array(N); this.im = new Float64Array(N);
    this.fill = 0; this.pending = new Float32Array(hop); this.pOut = new Float32Array(hop); this.pos = 0;
  }
  // processes x in place-ish; returns output of same length (delay = N samples)
  process(x, out) {
    out = out || new Float32Array(x.length);
    const { N, hop } = this;
    for (let i = 0; i < x.length; i++) {
      this.pending[this.pos] = x[i];
      out[i] = this.pOut[this.pos];
      if (++this.pos === hop) { this.pos = 0; this._frame(); }
    }
    return out;
  }
  _frame() {
    const { N, hop, re, im, win } = this;
    this.inBuf.copyWithin(0, hop); this.inBuf.set(this.pending, N - hop);
    for (let i = 0; i < N; i++) { re[i] = this.inBuf[i] * win[i]; im[i] = 0; }
    this.fft(re, im, false);
    this.frameFn(re, im);
    for (let k = 1; k < N / 2; k++) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    im[0] = 0; im[N / 2] = 0;
    this.fft(re, im, true);
    const o = this.outBuf;
    for (let i = 0; i < N; i++) o[i] += re[i] * win[i] * this.norm;
    for (let i = 0; i < hop; i++) this.pOut[i] = o[i];
    o.copyWithin(0, hop); o.fill(0, N - hop);
  }
}
// band mean-square from one-sided spectrum of a sqrt-hann frame
function bandPowers(re, im, N, layout, P, bp) {
  const c = 4 / (N * N);
  for (let k = 0; k <= N / 2; k++) P[k] = re[k] * re[k] + im[k] * im[k];
  layout.bands.forEach((b, j) => { let s = 0; for (let k = b.k0; k <= b.k1; k++) s += P[k]; bp[j] = s * c; });
}
function applyBandGains(re, im, N, layout, gdb, extra) {
  const { lb, wt, nb } = layout;
  for (let k = 0; k < nb; k++) {
    const g = 10 ** (((1 - wt[k]) * gdb[lb[k]] + wt[k] * gdb[lb[k] + 1] + (extra ? extra[k] : 0)) / 20);
    re[k] *= g; im[k] *= g;
  }
}
const coef = (tau, fs, hop) => Math.exp(-hop / (tau * fs));

// ---- hearing aid ----
function makeHearingAid(fs, hl, opt = {}) {
  const N = 512, hop = 128, layout = makeBands(fs, N), nbd = layout.bands.length;
  const presc = prescribe(hl, opt.rule || 'dsl', layout.bands);
  const extra = new Float32Array(layout.nb);
  for (let k = 0; k < layout.nb; k++) {
    const f = k * layout.df;
    // receiver: mild resonance near 2.7 kHz, bandwidth limit ~8.5 kHz
    let g = 3 * Math.exp(-((Math.log2(f / 2700 + 1e-9)) ** 2) / 0.18);
    if (f > 7500) g -= f > 10000 ? 60 : 60 * ((f - 7500) / 2500) ** 1.5;
    extra[k] = g;
  }
  const P = new Float64Array(N / 2 + 1), bp = new Float64Array(nbd), env = new Float64Array(nbd).fill(1e-6), gdb = new Float64Array(nbd);
  const aA = coef(0.005, fs, hop), aR = coef(0.08, fs, hop);
  const levelsIn = new Float32Array(nbd), levelsOut = new Float32Array(nbd);
  const stft = new Stft(fs, N, hop, (re, im) => {
    bandPowers(re, im, N, layout, P, bp);
    for (let j = 0; j < nbd; j++) {
      const a = bp[j] > env[j] ? aA : aR; env[j] = a * env[j] + (1 - a) * bp[j];
      const L = dbp(env[j]) + REF; gdb[j] = wdrcGain(presc[j], L);
      levelsIn[j] = dbp(bp[j]) + REF; levelsOut[j] = levelsIn[j] + gdb[j];
    }
    applyBandGains(re, im, N, layout, gdb, extra);
  });
  // microphone: self-noise floor (~28 dB SPL broadband) and input clipping at 110 dB SPL peak
  const noiseAmp = 10 ** ((28 - REF) / 20) * Math.sqrt(3), clip = 10 ** ((110 - REF) / 20) * Math.SQRT2;
  let seed = opt.seed || 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  const tmp = { b: new Float32Array(0) };
  return {
    layout, presc, levelsIn, levelsOut, latencyMs: N / fs * 1000,
    process(x) {
      if (tmp.b.length !== x.length) tmp.b = new Float32Array(x.length);
      const b = tmp.b;
      for (let i = 0; i < x.length; i++) { const v = x[i] + noiseAmp * rnd(); b[i] = v > clip ? clip : v < -clip ? -clip : v; }
      return stft.process(b);
    }
  };
}

// ---- hearing loss simulator: threshold elevation + loudness recruitment + spectral smearing ----
function makeHearingLoss(fs, hl) {
  const N = 512, hop = 128, layout = makeBands(fs, N), nbd = layout.bands.length, nb = layout.nb, df = layout.df;
  const U = 105; // level where impaired loudness catches up with normal
  const par = layout.bands.map(b => { const tn = tnAt(b.fc), h = Math.max(0, hlAt(hl, b.fc)); return { tn, ti: tn + h, h }; });
  // smearing kernels: auditory filters widened 1x..3x with loss
  const kern = [];
  for (let k = 0; k < nb; k++) {
    const f = Math.max(k * df, 50), h = Math.max(0, hlAt(hl, f));
    const B = 1 + 2 * clamp((h - 25) / 75, 0, 1), hw = erb(f) * (B - 1) / 2 / df;
    const idx = [], w = [];
    if (hw > 0.3) { const r = Math.ceil(hw * 2); for (let j = Math.max(0, k - r); j <= Math.min(nb - 1, k + r); j++) { const ww = Math.max(0, 1 - Math.abs(j - k) / (2 * hw + 1e-9)); if (ww > 0) { idx.push(j); w.push(ww); } } }
    const s = w.reduce((a, c) => a + c, 0); kern.push(idx.length > 1 ? { idx, w: w.map(v => v / s) } : null);
  }
  const P = new Float64Array(nb), Ps = new Float64Array(nb), bp = new Float64Array(nbd), env = new Float64Array(nbd).fill(1e-9), gdb = new Float64Array(nbd);
  const aA = coef(0.002, fs, hop), aR = coef(0.03, fs, hop);
  const stft = new Stft(fs, N, hop, (re, im) => {
    for (let k = 0; k < nb; k++) P[k] = re[k] * re[k] + im[k] * im[k];
    for (let k = 0; k < nb; k++) {
      const kk = kern[k]; if (!kk) continue;
      let s = 0; for (let i = 0; i < kk.idx.length; i++) s += kk.w[i] * P[kk.idx[i]];
      const g = Math.min(Math.sqrt(s / (P[k] + 1e-30)), 10); re[k] *= g; im[k] *= g;
    }
    bandPowers(re, im, N, layout, Ps, bp);
    for (let j = 0; j < nbd; j++) {
      const a = bp[j] > env[j] ? aA : aR; env[j] = a * env[j] + (1 - a) * bp[j];
      const L = dbp(env[j]) + REF, p = par[j];
      let Lo;
      if (L >= U) Lo = L;
      else if (L >= p.ti) Lo = p.tn + (L - p.ti) * (U - p.tn) / (U - p.ti);
      else Lo = p.tn + (L - p.ti) - 10;
      gdb[j] = Math.min(0, Lo - L);
    }
    applyBandGains(re, im, N, layout, gdb, null);
  });
  return { layout, process: x => stft.process(x) };
}

// ---- room / listening environment analyzer ----
class RoomAnalyzer {
  constructor(fs) {
    this.fs = fs; this.N = 2048; this.hop = Math.round(fs * 0.01);
    this.layout = makeBands(fs, this.N); this.fft = makeFFT(this.N);
    this.win = new Float32Array(this.N); for (let i = 0; i < this.N; i++) this.win[i] = Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / this.N));
    this.buf = new Float32Array(this.N); this.cnt = 0;
    this.re = new Float64Array(this.N); this.im = new Float64Array(this.N); this.P = new Float64Array(this.N / 2 + 1);
    this.bp = new Float64Array(this.layout.bands.length);
    // octave bands for reverberation time (125 Hz - 4 kHz): which analysis bands belong to which octave
    this.octF = OCT_F; this.octOf = this.layout.bands.map(b => OCT_F.findIndex(f => b.fc >= f / Math.SQRT2 && b.fc < f * Math.SQRT2));
    this.maxBlocks = Infinity; this.reset();
  }
  reset() { this.env = []; this.blocks = []; this.acc = null; this.accN = 0; this.phase = 'live'; this.blockCount = 0; this.tagged = { quiet: [], talk: [] }; this.clap = null; this.clapWatch = null; this.frames = 0; this.hfBg = null; this.hfHist = []; this.sharp = []; this.lastSharp = -1e9; this.onSharp = null; this.resetStats(); }
  // level statistics over the whole measurement (not limited by maxBlocks): LAeq, LA10/50/90, LAmax (100 ms blocks ~ 'fast')
  resetStats() { this.stats = { n: 0, sum: 0, max: -Infinity, hist: new Uint32Array(300) }; }
  levelStats() {
    const S = this.stats; if (S.n < 10) return null;
    const at = q => { let c = 0; const k = S.n * q; for (let i = S.hist.length - 1; i >= 0; i--) { c += S.hist[i]; if (c >= k) return i / 2; } return 0; }; // level exceeded q of the time
    return { leq: dbp(S.sum / S.n), l10: at(0.1), l50: at(0.5), l90: at(0.9), lmax: S.max, seconds: S.n / 10 };
  }
  push(x) { // x: calibrated internal units
    const { N, hop } = this;
    for (let i = 0; i < x.length; i++) {
      this.buf[this.cnt++ % N] = x[i];
      if (this.cnt % hop === 0 && this.cnt >= N) this._frame();
    }
  }
  _frame() {
    const { N, re, im, layout } = this, s = this.cnt % N;
    for (let i = 0; i < N; i++) { re[i] = this.buf[(s + i) % N] * this.win[i]; im[i] = 0; }
    this.fft(re, im, false);
    bandPowers(re, im, N, layout, this.P, this.bp);
    let tot = 0, totA = 0;
    layout.bands.forEach((b, j) => { if (b.fc < 100) return; tot += this.bp[j]; totA += this.bp[j] * 10 ** (b.aw / 10); });
    this.env.push(dbp(tot) + REF);
    this._sharpFrame();
    if (this.env.length > 3000) this.env.splice(0, this.env.length - 3000);
    if (!this.acc) this.acc = new Float64Array(this.bp.length + 1);
    for (let j = 0; j < this.bp.length; j++) this.acc[j] += this.bp[j];
    this.acc[this.bp.length] += totA; this.accN++;
    if (this.accN === 10) { // 100 ms block
      const lv = Array.from(this.acc, v => dbp(v / 10) + REF);
      const blk = { la: lv.pop(), bands: lv, phase: this.phase };
      const S = this.stats; if (!this.clapWatch) { S.n++; S.sum += 10 ** (blk.la / 10); if (blk.la > S.max) S.max = blk.la; S.hist[clamp(Math.round(blk.la * 2), 0, 299)]++; } // claps are not part of the room's level
      this.blocks.push(blk); this.blockCount++;
      const tg = this.tagged[this.phase]; if (tg) { tg.push(blk); if (tg.length > 300) tg.shift(); } // measured phases are kept until re-measured
      if (this.blocks.length > this.maxBlocks) this.blocks.shift();
      this.acc.fill(0); this.accN = 0;
    }
    if (this.clapWatch) {
      const o = this.clapWatch.oct, e = new Float64Array(OCT_F.length);
      for (let j = 0; j < this.bp.length; j++) if (this.octOf[j] >= 0) e[this.octOf[j]] += this.bp[j];
      o.push(e); this.clapWatch.env.push(this.env[this.env.length - 1]); this._clapFrame();
    }
  }
  startClap() { this.clapWatch = { t0: this.env.length, peak: -1e9, pi: -1, done: false, oct: [], env: [], octNoise: this.octaveNoise() }; this.clap = null; }
  // background level per octave (power, internal units): 10th percentile of recent 100 ms blocks
  octaveNoise() {
    const B = this.blocks.slice(-300);
    return OCT_F.map((_, o) => {
      if (!B.length) return 1e-12;
      const v = B.map(b => b.bands.reduce((s, l, j) => s + (this.octOf[j] === o ? 10 ** ((l - REF) / 10) : 0), 0));
      return pct(v, 0.1);
    });
  }
  _clapFrame() {
    // uses the watch's own envelope copy: this.env is trimmed at 30 s, which used to shift the peak index
    const w = this.clapWatch, e = w.env, i = e.length - 1, nz = this.noiseLevel();
    if (e[i] > w.peak) { w.peak = e[i]; w.pi = i; }
    if (w.pi >= 0 && i - w.pi > 250) { // 2.5 s after peak: evaluate
      this.clapWatch = null;
      if (w.peak - nz < 25) { this.clap = { ok: false, why: 'clapQuiet' }; return; }
      const tail = e.slice(w.pi, i), top = w.peak - 5, bot = Math.max(w.peak - 35, nz + 8);
      const xs = [], ys = [];
      tail.forEach((v, k) => { if (v <= top && v >= bot) { xs.push(k * 0.01); ys.push(v); } });
      const firstBelow = tail.findIndex(v => v < bot);
      if (xs.length < 3 || firstBelow < 0) { this.clap = { ok: false, why: 'clapNoDecay' }; return; }
      const sl = slope(xs.filter((_, k) => k < firstBelow), ys.filter((_, k) => k < firstBelow));
      this.clap = sl < 0 ? { ok: true, rt: clamp(-60 / sl, 0.1, 4), bands: this._octaveRt(w) } : { ok: false, why: 'clapNoDecay' };
    }
  }
  // reverberation time per octave from the clap: Schroeder backward integration of the noise-compensated decay,
  // truncated where it meets the background; T20 (-5..-25 dB) when the range allows, else T15 or T10, else null
  _octaveRt(w) {
    const out = {}, start = w.pi; // index of the broadband peak in w.oct (same frames as w.env)
    OCT_F.forEach((f, o) => {
      const e = w.oct.map(v => v[o]), n = w.octNoise[o];
      let p = start; for (let k = Math.max(0, start - 3); k < Math.min(e.length, start + 4); k++) if (e[k] > e[p]) p = k;
      if (p < 0 || !(e[p] > n * 10 ** 2)) { out[f] = null; return; } // needs 20 dB above the background in this octave
      let T = e.length; for (let k = p + 2; k < e.length; k++) if ((e[k - 1] + e[k] + (e[k + 1] || e[k])) / 3 < n * 2) { T = k; break; }
      const d = e.slice(p, T).map(v => Math.max(v - n, 0)), S = new Float64Array(d.length);
      for (let k = d.length - 1, acc = 0; k >= 0; k--) { acc += d[k]; S[k] = acc; }
      const db = Array.from(S, v => 10 * Math.log10(v / S[0] + 1e-30)), range = Math.min(e[p] / n > 0 ? 10 * Math.log10(e[p] / n) - 10 : 0, 40);
      for (const lo of [25, 20, 15]) {
        if (range < lo) continue;
        const xs = [], ys = []; db.forEach((v, k) => { if (v <= -5 && v >= -lo) { xs.push(k * 0.01); ys.push(v); } });
        if (xs.length >= 4) { const sl = slope(xs, ys); if (sl < 0) { out[f] = clamp(-60 / sl, 0.1, 4); return; } }
      }
      out[f] = null;
    });
    return out;
  }
  noiseLevel(phase) {
    const b = this.blocks.filter(x => !phase || x.phase === phase).map(x => x.la);
    return b.length ? pct(b, phase === 'quiet' ? 0.5 : 0.1) : 30;
  }
  // sharp sounds: sudden, loud, high-frequency (2-8 kHz) events such as metal on porcelain or rustling plastic
  _sharpFrame() {
    this.frames++;
    let hf = 0, lf = 0;
    this.layout.bands.forEach((b, j) => { if (b.fc >= 2000 && b.fc <= 8500) hf += this.bp[j]; else if (b.fc >= 100 && b.fc < 1000) lf += this.bp[j]; });
    const H = dbp(hf) + REF, L = dbp(lf) + REF, hist = this.hfHist;
    hist.push(H); if (hist.length > 4) hist.shift();
    if (this.hfBg == null) this.hfBg = H;
    const rise = H - Math.min(...hist), ref = this.hfBg;
    if (H > ref + 15 && rise > 10 && H >= 62 && H > L + 6 && this.frames - this.lastSharp > 30) {
      this.lastSharp = this.frames; this.sharp.push({ t: this.frames * 0.01, lvl: H });
      if (this.sharp.length > 500) this.sharp.shift();
      if (this.onSharp) this.onSharp(H);
    }
    // slow background: follows downward fast, upward slowly
    this.hfBg = H < this.hfBg ? 0.9 * this.hfBg + 0.1 * H : 0.995 * this.hfBg + 0.005 * H;
  }
  sharpStats() {
    const now = this.frames * 0.01, last60 = this.sharp.filter(e => now - e.t <= 60).length;
    return { total: this.sharp.length, last60, minutes: now / 60 };
  }
  blindRT() {
    const e = this.env, nz = pct(e, 0.1), rts = [];
    for (let i = 1; i < e.length - 10; i++) {
      if (!(e[i - 1] < e[i] && e[i] >= e[i + 1]) || e[i] < nz + 15) continue;
      let j = i; while (j + 1 < e.length && e[j + 1] <= e[j] + 0.5 && e[j + 1] > nz + 3) j++;
      if (j - i >= 8 && e[i] - e[j] >= 10) {
        const a = i + 1, xs = [], ys = []; for (let k = a; k <= j; k++) { xs.push(k * 0.01); ys.push(e[k]); }
        const s = slope(xs, ys); if (s < 0) rts.push(-60 / s);
      }
      i = j;
    }
    if (rts.length < 4) return null;
    return clamp(pct(rts, 0.2), 0.15, 4);
  }
  // results: background noise (dBA), speech level, SNR, RT, SII-style aided audibility
  summary(hl, rule, lastN) {
    const B = lastN ? this.blocks.slice(-lastN) : this.blocks; if (B.length < 20) return null;
    const quiet = this.tagged.quiet, talk = this.tagged.talk;
    const nb = this.layout.bands.length;
    const noiseBlocks = quiet.length >= 20 ? quiet : B;
    const meanP = arr => dbp(arr.reduce((s, v) => s + 10 ** (v / 10), 0) / arr.length);
    const est = arr => quiet.length >= 20 ? meanP(arr) : pct(arr, 0.1);
    const noiseA = est(noiseBlocks.map(b => b.la));
    const noiseBand = [...Array(nb)].map((_, j) => est(noiseBlocks.map(b => b.bands[j])));
    const pool = talk.length >= 20 ? talk : B;
    const guided = quiet.length >= 20 && talk.length >= 20;
    const act = guided ? talk : pool.filter(b => b.la > noiseA + 3);
    let snr = null, speechA = null, speechBand = null;
    if (act.length >= Math.max(5, pool.length * 0.08)) {
      const spn = guided ? meanP(act.map(b => b.la)) : pct(act.map(b => b.la), 0.5);
      speechA = psub(spn, noiseA);
      snr = speechA - noiseA;
      speechBand = [...Array(nb)].map((_, j) => psub(guided ? meanP(act.map(b => b.bands[j])) : pct(act.map(b => b.bands[j]), 0.5), noiseBand[j]));
      this._dbg = { speechBand, noiseBand };
    }
    const rt = this.clap && this.clap.ok ? this.clap.rt : this.blindRT();
    let sii = null, siiUn = null; const presc = hl ? prescribe(hl, rule || 'dsl', this.layout.bands) : null;
    if (speechBand && hl) {
      const calc = aided => {
        let s = 0, wsum = 0;
        this.layout.bands.forEach((b, j) => {
          if (!b.imp) return;
          const p = presc[j];
          const g = aided && p ? wdrcGain(p, speechBand[j]) : 0;
          const thr = tnAt(b.fc) + Math.max(0, hlAt(hl, b.fc)) + 10 * Math.log10(b.hi - b.lo) - 10 * Math.log10(erb(b.fc)); // tone threshold -> band level
          const Ls = speechBand[j] + g, Ln = Math.max(noiseBand[j] + g, thr);
          let snrb = Ls - Ln;
          if (rt) snrb = Math.min(snrb, 10 * Math.log10(Math.exp(0.69 / rt) - 1) + 3); // reverb as noise (50 ms early window)
          s += b.imp * clamp((snrb + 15) / 30, 0, 1); wsum += b.imp;
        });
        return s / wsum;
      };
      sii = calc(true); siiUn = calc(false);
    }
    return { mode: quiet.length >= 20 ? 'guided' : 'blind', noiseA, speechA, snr, rt, rtSource: this.clap && this.clap.ok ? 'clap' : 'blind', sii, siiUn, seconds: B.length / 10, sharp: this.sharpStats() };
  }
}
const psub = (a, b) => (a - b < 0.5 ? b - 7 : dbp(10 ** (a / 10) - 10 ** (b / 10)));
function pct(a, p) { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; }
function slope(x, y) { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; } return sxy / sxx; }

// ---- score + tips (returns language-neutral keys) ----
function scoreRoom(s) {
  if (!s) return null;
  const parts = [];
  parts.push({ key: 'noise', w: 0.3, v: lerpTab([30, 35, 45, 55, 60], [100, 85, 50, 10, 0], s.noiseA) });
  if (s.snr != null) parts.push({ key: 'snr', w: 0.45, v: lerpTab([-5, 0, 5, 10, 15, 20], [0, 10, 35, 65, 90, 100], s.snr) });
  if (s.sharp && s.sharp.minutes > 0.25) parts.push({ key: 'sharp', w: 0.15, v: lerpTab([0, 1, 3, 6], [100, 80, 45, 10], s.sharp.last60) });
  if (s.rt != null) parts.push({ key: 'rt', w: 0.25, v: lerpTab([0.3, 0.4, 0.6, 0.8, 1.2, 1.6], [100, 90, 70, 45, 15, 0], s.rt) });
  const W = parts.reduce((a, p) => a + p.w, 0), total = Math.round(parts.reduce((a, p) => a + p.w * p.v, 0) / W);
  const grade = total >= 80 ? 'good' : total >= 60 ? 'ok' : total >= 40 ? 'hard' : 'vhard';
  const tips = [];
  const by = k => (parts.find(p => p.key === k) || {}).v;
  if (s.snr != null && by('snr') < 90) tips.push({ p: 100 - by('snr'), k: 'closer' }, { p: 90 - by('snr'), k: 'remote' }, { p: 70 - by('snr'), k: 'oneAtATime' });
  if (by('noise') < 85) tips.push({ p: 95 - by('noise'), k: 'lowerNoise' }, { p: 60 - by('noise'), k: 'seatAway' });
  if (s.rt != null && by('rt') < 85) tips.push({ p: 92 - by('rt'), k: 'echo' });
  if (by('sharp') != null && by('sharp') < 85) tips.push({ p: 90 - by('sharp'), k: 'sharp' });
  if (s.snr == null) tips.push({ p: 50, k: 'noSpeech' });
  if (!tips.length) tips.push({ p: 1, k: 'allGood' });
  tips.sort((a, b) => b.p - a.p);
  // main problem, for one plain-language headline
  const worst = parts.filter(p => p.v < 70).sort((a, b) => a.v - b.v)[0];
  const headline = worst ? worst.key : s.snr == null ? 'wait' : 'good';
  return { total, grade, parts, headline, tips: tips.slice(0, 4).map(x => x.k) };
}

if (typeof module !== 'undefined') module.exports = { OCT_F, makeHearingAid, makeHearingLoss, RoomAnalyzer, scoreRoom, prescribe, wdrcGain, makeBands, AUD_F, REF, tnAt, hlAt };
