// Binaural calibration and sanity check for the Simulator (RoomScene) in a real browser.
// Needs a local server at the repo root: python3 -m http.server 8123 --bind 127.0.0.1
// Run: node test/t4.js
// 1) A source straight ahead must reach each ear at its nominal level (own ears and behind-the-ear mics).
// 2) A source at 90 degrees must be louder at the near ear (head shadow), the far ear quieter.
// 3) Better-ear / binaural numbers in the result: noise to the side gives a better ear and a bonus, noise ahead none.
const { chromium } = require('playwright');
const URL = 'http://127.0.0.1:8123/';
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', e => console.log('page error:', e.message));
  await p.goto(URL + 'test/blank.html');
  const out = await p.evaluate(async ([URL, REP]) => {
    const E = HearingEngine, res = [];
    const talk = URL + 'sim/vardagsrum/talker.mp3';
    // steady pink noise calibrated to 70 dB(A) at gain 1 (like the sound files), so levels do not depend on the clip
    let pinkBuf = null;
    async function pink() {
      if (pinkBuf) return pinkBuf;
      const ctx = await E.resume(), fs = ctx.sampleRate, n = fs * 8, x = new Float32Array(n);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; x[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; }
      const an = new E.dsp.RoomAnalyzer(fs); an.push(x); const lv = an.levelStats().leq, k = 10 ** ((70 - lv) / 20);
      for (let i = 0; i < n; i++) x[i] *= k;
      pinkBuf = ctx.createBuffer(1, n, fs); pinkBuf.copyToChannel(x, 0); return pinkBuf;
    }
    async function run(az, mode, opt = {}) {
      const room = { volume: 50, rtRef: 0.35, talkerDistance: 1.5, talker: { url: talk }, sources: [{ id: 'n', az, level: 60, url: talk }] };
      const sc = new E.RoomScene(room); sc._bufs.n = await pink(); sc.setSource('n', true); sc.setTalker({ on: !!opt.talk, level: 66 }); sc.setMode(mode);
      await sc.start();
      if (opt.dry) { sc.g.nSend.gain.cancelScheduledValues(0); sc.g.nSend.gain.value = 0; sc.g.srcs.n.dir.gain.cancelScheduledValues(0); sc.g.srcs.n.dir.gain.value = 1; }
      await new Promise(r => setTimeout(r, 6000));
      const m = e => { const B = sc.g.an[e].d.blocks.slice(-40).map(b => b.la); return 10 * Math.log10(B.reduce((s, v) => s + 10 ** (v / 10), 0) / B.length); };
      const r = { az, mode, L: +m(0).toFixed(1), R: +m(1).toFixed(1), res: sc.result }; sc.stop(); return r;
    }
    await run(0, 'clean', { dry: true }); // warm-up: the browser loads its HRTF data on first use
    if (REP) { for (let i = 0; i < 3; i++) res.push(await run(0, 'clean', { dry: true })); return res; }
    for (const mode of ['clean', 'aided']) for (const az of [0, 90]) res.push(await run(az, mode, { dry: true }));
    for (const mode of ['clean', 'aided']) for (const az of [0, 90]) { const r = await run(az, mode, { talk: true }); res.push({ az, mode, snrEar: r.res.snrEar, ear: r.res.ear, binaural: r.res.binaural, extra: r.res.betterEarBands, snr: r.res.snr }); }
    return res;
  }, [URL, !!process.env.REP]);
  if (process.env.REP) { console.log(out.map(r => [r.L, r.R])); await b.close(); return; }
  let fail = 0;
  const near = (v, t, tol) => Math.abs(v - t) <= tol;
  out.forEach(r => console.log(JSON.stringify(r.res ? { az: r.az, mode: r.mode, L: r.L, R: r.R } : r)));
  // dry source, 60 dB(A) nominal (the fan loop is calibrated to 70 at gain 1)
  const dry = out.slice(0, 4);
  for (const r of dry) {
    if (r.az === 0 && !(near(r.L, 60, 1.5) && near(r.R, 60, 1.5))) { console.log('FAIL frontal level', r.mode); fail++; }
    if (r.az === 90 && !(r.R - r.L > 4)) { console.log('FAIL head shadow', r.mode); fail++; }
  }
  const wet = out.slice(4);
  for (const r of wet) {
    if (r.az === 0 && !(Math.abs(r.snrEar.L - r.snrEar.R) < 1.5 && r.binaural < 0.8)) { console.log('FAIL frontal noise should give no binaural gain', r.mode); fail++; }
    if (r.az === 90 && !(r.ear === 'L' && r.snrEar.L - r.snrEar.R > 1 && r.binaural > 0.3)) { console.log('FAIL side noise should give a better left ear', r.mode); fail++; }
  }
  const s = m => wet.find(r => r.mode === m && r.az === 90).snr - wet.find(r => r.mode === m && r.az === 0).snr;
  console.log('spatial release (noise 90 vs 0): own ears', s('clean').toFixed(1), 'dB, hearing aids', s('aided').toFixed(1), 'dB');
  if (!(s('clean') > s('aided') && s('clean') > 1)) { console.log('FAIL aided spatial release should be smaller'); fail++; }
  await b.close();
  console.log(fail ? fail + ' FAILED' : 'all ok'); process.exit(fail ? 1 : 0);
})();
