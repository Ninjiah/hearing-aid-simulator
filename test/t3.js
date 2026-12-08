// Clap test: synthetic room responses with known reverberation time per octave, plus background noise.
// Checks the per-octave estimate (Schroeder, T20/T15/T10) and the level statistics. Run: node test/t3.js
const D = require('../engine/dsp.js');
const fs = 48000;
function noise(n) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1; return x; }
// simple octave bandpass via FFT-free biquad pair
function bp(x, f) { const out = new Float32Array(x.length); const Q = 1.41, w = 2 * Math.PI * f / fs, a = Math.sin(w) / (2 * Q);
  const b0 = a, b2 = -a, a0 = 1 + a, a1 = -2 * Math.cos(w), a2 = 1 - a; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let p = 0; p < 2; p++) { x1 = x2 = y1 = y2 = 0; const src = p ? out.slice() : x; for (let i = 0; i < x.length; i++) { const y = (b0 * src[i] + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = src[i]; y2 = y1; y1 = y; out[i] = y; } }
  return out; }
function run(rts, bgDb, peakDb) {
  const an = new D.RoomAnalyzer(fs), N = fs * 14, x = new Float32Array(N);
  const bg = noise(N), gBg = 10 ** ((bgDb - 100) / 20) * 1.7; for (let i = 0; i < N; i++) x[i] = bg[i] * gBg;
  // decaying noise per octave starting at 8 s
  const t0 = 8 * fs, L = 3 * fs;
  D.OCT_F.forEach((f, o) => { const nn = bp(noise(L), f), g = 10 ** ((peakDb - 100) / 20) * 3, k = 6.91 / rts[o];
    for (let i = 0; i < L; i++) x[t0 + i] += nn[i] * g * Math.exp(-k * i / fs); });
  for (let i = 0; i < N; i += 2048) { if (i === 7 * fs - (7 * fs) % 2048) an.startClap(); an.push(x.subarray(i, i + 2048)); }
  return an;
}
let fail = 0;
for (const [rts, bg] of [[[0.9, 0.7, 0.6, 0.5, 0.45, 0.4], 35], [[0.5, 0.45, 0.4, 0.4, 0.35, 0.3], 40], [[1.6, 1.4, 1.2, 1.1, 1.0, 0.8], 30]]) {
  const an = run(rts, bg, 95), c = an.clap;
  const got = D.OCT_F.map(f => c && c.bands ? c.bands[f] : null);
  const err = got.map((v, o) => v == null ? null : Math.abs(v - rts[o]) / rts[o]);
  console.log('true', rts.join(' '), '| got', got.map(v => v == null ? '-' : v.toFixed(2)).join(' '), '| broadband', c && c.rt && c.rt.toFixed(2), c && c.why || '');
  if (!c || !c.ok || err.some(e => e == null || e > 0.2)) fail++;
}
// level statistics: 60 s at 45 dB(A)-ish steady noise -> L10 ~ L90, Leq close
const an = new D.RoomAnalyzer(fs), x = noise(fs * 20).map(v => v * 10 ** ((50 - 100) / 20) * 1.7);
for (let i = 0; i < x.length; i += 2048) an.push(x.subarray(i, i + 2048));
const st = an.levelStats(); console.log('stats', JSON.stringify(st, (k, v) => typeof v === 'number' ? +v.toFixed(1) : v));
if (!st || st.l10 - st.l90 > 3 || st.seconds < 19) fail++;
console.log(fail ? `FAIL ${fail}` : 'OK'); process.exit(fail ? 1 : 0);
