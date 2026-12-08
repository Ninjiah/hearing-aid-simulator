/* Hearing engine: browser audio layer on top of dsp.js.
   No DOM, no text shown to users. Interfaces talk to it through methods and events.
   See docs/ENGINE.md for the API. Requires dsp.js to be loaded first. */
(function (root) {
  'use strict';
  const VERSION = '1.4.1';
  const PLAY = 2.8; // internal units (1.0 = 100 dB SPL) -> playback; 65 dB SPL speech plays near -26 dBFS at volume 0
  const MODES = ['normal', 'unaided', 'aided', 'haout'];

  // ---------- tiny event emitter ----------
  class Emitter {
    constructor() { this._h = {}; }
    on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return () => this.off(ev, fn); }
    off(ev, fn) { this._h[ev] = (this._h[ev] || []).filter(f => f !== fn); }
    emit(ev, data) { (this._h[ev] || []).forEach(f => { try { f(data); } catch (e) { console.error(e); } }); }
  }

  // ---------- shared audio context, output chain, calibration ----------
  const AID_TRIM = 0.1; // -20 dB: hearing aid output is ~20 dB louder than what the child perceives
  const store = { get(k, d) { try { const v = localStorage.getItem('hs_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hs_' + k, JSON.stringify(v)); } catch (e) {} } };
  const finiteCal = v => (typeof v === 'number' && isFinite(v) && v > 60 && v < 180) ? v : 115;
  const audio = { ctx: null, master: null, cal: finiteCal(store.get('cal', 115)), lastBlock: 0 };
  function ensureCtx() {
    if (audio.ctx) return audio.ctx;
    const ctx = audio.ctx = new (root.AudioContext || root.webkitAudioContext)();
    const lim = ctx.createDynamicsCompressor(); // safety limiter: playback level is always capped
    lim.threshold.value = -8; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.1;
    audio.master = ctx.createGain(); audio.master.gain.value = PLAY; audio.master.connect(lim); lim.connect(ctx.destination);
    return ctx;
  }
  async function resume() { ensureCtx(); try { await audio.ctx.resume(); } catch (e) {} return audio.ctx; }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // iOS can leave an AudioContext 'interrupted' or 'suspended' for good (after a call, Siri, or another app using
  // the mic). Then no audio flows and resume() may never settle. Try to resume briefly; otherwise start a new context.
  async function healthyCtx() {
    ensureCtx();
    if (audio.ctx.state !== 'running') { try { await Promise.race([audio.ctx.resume(), sleep(500)]); } catch (e) {} }
    if (audio.ctx.state !== 'running') {
      try { if (audio.ctx.state !== 'closed') audio.ctx.close().catch(() => {}); } catch (e) {}
      audio.ctx = null; audio.master = null; ensureCtx();
      try { await Promise.race([audio.ctx.resume(), sleep(500)]); } catch (e) {}
    }
    return audio.ctx;
  }
  try { document.addEventListener('visibilitychange', () => { if (!document.hidden && audio.ctx && audio.ctx.state !== 'running') audio.ctx.resume().catch(() => {}); }); } catch (e) {}
  // Microphone. Prefers the phone/computer's built-in mic when a Bluetooth headset (AirPods etc.) is connected:
  // headset mics are narrowband, sit in the wrong place and switch the headphones to low-quality call mode.
  // Browsers may ignore the choice (iOS sometimes does); `mic` reports what was actually used.
  const BT = /airpods|bluetooth|beats|buds|headset|hands-?free|bose|sony|jabra|wh-|wf-|sennheiser|jbl|bt\b/i;
  const BUILTIN = /iphone|ipad|built-?in|inbyggd|internal|intern|macbook|mikrofon i|microphone array|default/i;
  const mic = { label: '', bluetoothInput: false, bluetoothPresent: false, switched: false };
  async function openMic() {
    await healthyCtx();
    const base = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let stream = await navigator.mediaDevices.getUserMedia({ audio: base });
    let label = (stream.getAudioTracks()[0] || {}).label || '';
    let devs = [];
    try { devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput'); } catch (e) {}
    mic.bluetoothPresent = BT.test(label) || devs.some(d => BT.test(d.label));
    mic.switched = false;
    if (BT.test(label)) {
      const alt = devs.find(d => d.label && !BT.test(d.label) && BUILTIN.test(d.label)) || devs.find(d => d.label && !BT.test(d.label));
      if (alt) {
        try {
          const s2 = await navigator.mediaDevices.getUserMedia({ audio: Object.assign({ deviceId: { exact: alt.deviceId } }, base) });
          const l2 = (s2.getAudioTracks()[0] || {}).label || '';
          if (!BT.test(l2)) { stream.getTracks().forEach(t => t.stop()); stream = s2; label = l2; mic.switched = true; }
          else s2.getTracks().forEach(t => t.stop());
        } catch (e) {}
      }
    }
    mic.label = label; mic.bluetoothInput = BT.test(label);
    return stream;
  }
  // runs fn(calibratedBlock) for every mic block; fn returns what to play: null, one array, or [left, right]. Returns a stop() function
  // left/right audiograms: hlR null = same as left
  const earsOf = (hl, hlR) => [hl, hlR && hlR.join() !== hl.join() ? hlR : hl];
  const sameEars = (hl, hlR) => !hlR || hlR.join() === hl.join();
  function micTap(stream, size, fn, toOutput) {
    const ctx = audio.ctx, sp = ctx.createScriptProcessor(size, 1, 2);
    let sink = toOutput;
    if (!sink) { sink = ctx.createGain(); sink.gain.value = 0; sink.connect(ctx.destination); }
    sp.onaudioprocess = ev => {
      audio.lastBlock = Date.now();
      const inp = ev.inputBuffer.getChannelData(0), k = 10 ** ((audio.cal - 100) / 20), x = new Float32Array(inp.length);
      for (let i = 0; i < x.length; i++) x[i] = inp[i] * k;
      const y = fn(x); // null, one array (both ears) or [left, right]
      for (let c = 0; c < 2; c++) { const out = ev.outputBuffer.getChannelData(c), v = y && (Array.isArray(y) ? y[c] : y); if (v) out.set(v.subarray ? v.subarray(0, out.length) : v); else out.fill(0); }
    };
    let src = ctx.createMediaStreamSource(stream);
    src.connect(sp); sp.connect(sink);
    const stop = () => { sp.disconnect(); src.disconnect(); stream.getTracks().forEach(t => t.stop()); };
    stop.swap = ns => { src.disconnect(); stream.getTracks().forEach(t => t.stop()); stream = ns; src = ctx.createMediaStreamSource(ns); src.connect(sp); };
    stop.stream = () => stream;
    return stop;
  }
  // iOS can move recording to AirPods later (for example when playback starts). Ask for the built-in mic again
  // on device changes and a moment after playback starts; at most a few times per minute so it never fights the system.
  function keepBuiltIn(tap) {
    const tries = [];
    const attempt = async () => {
      const now = Date.now(); while (tries.length && now - tries[0] > 60000) tries.shift();
      if (tries.length >= 3 || !mic.bluetoothPresent) return; tries.push(now);
      try {
        const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
        const alt = devs.find(d => d.label && !BT.test(d.label) && BUILTIN.test(d.label)) || devs.find(d => d.label && !BT.test(d.label));
        if (!alt) return;
        const ns = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: alt.deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        const l = (ns.getAudioTracks()[0] || {}).label || '';
        if (BT.test(l)) { ns.getTracks().forEach(t => t.stop()); return; }
        tap.swap(ns); mic.label = l; mic.bluetoothInput = false; mic.switched = true;
      } catch (e) {}
    };
    const onChange = () => setTimeout(attempt, 500);
    try { navigator.mediaDevices.addEventListener('devicechange', onChange); } catch (e) {}
    return { attempt, stop: () => { try { navigator.mediaDevices.removeEventListener('devicechange', onChange); } catch (e) {} } };
  }
  const calibration = {
    get: () => audio.cal,
    DEFAULT: 115,
    set(db) { audio.cal = finiteCal(+db); store.set('cal', audio.cal); },
    // offset vs the uncalibrated default, and when the user last saved a calibration (ms) or null
    get offset() { return audio.cal - 115; },
    get savedAt() { return store.get('calDate', null); },
    markSaved() { store.set('calDate', Date.now()); },
    reset() { calibration.set(115); try { localStorage.removeItem('hs_calDate'); } catch (e) {} },
    // set the offset so that the analyzer's last 3 s match a sound level meter reading (dB(A))
    matchReading(analyzer, readingDbA) {
      const B = analyzer.blocks.slice(-30); if (B.length < 10) return null;
      const now = 10 * Math.log10(B.reduce((s, b) => s + 10 ** (b.la / 10), 0) / B.length);
      calibration.set(Math.round((audio.cal + readingDbA - now) * 10) / 10); return audio.cal;
    }
  };

  async function decodeScene(scene) {
    await resume();
    if (!scene._buf) {
      let ab;
      if (scene.mp3) { const bin = atob(scene.mp3), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); ab = u.buffer; }
      else ab = await (await fetch(scene.url)).arrayBuffer();
      scene._buf = await audio.ctx.decodeAudioData(ab);
    }
    const k = 10 ** ((scene.fsSPL - 100) / 20);
    return { x: scene._buf.getChannelData(0).map(v => v * k), fs: scene._buf.sampleRate };
  }
  function calibrateSpeech(x, fs, target) { // scale so active speech has `target` dB SPL
    const h = Math.round(fs * 0.1), lv = [];
    for (let i = 0; i + h <= x.length; i += h) { let s = 0; for (let k = i; k < i + h; k++) s += x[k] * x[k]; lv.push(10 * Math.log10(s / h + 1e-20)); }
    const top = [...lv].sort((a, b) => a - b)[Math.floor(lv.length * 0.95)] || 0;
    const act = lv.filter(v => v > top - 20), lev = 10 * Math.log10(act.reduce((s, v) => s + 10 ** (v / 10), 0) / act.length);
    const g = 10 ** ((target - 100 - lev) / 20); for (let i = 0; i < x.length; i++) x[i] *= g;
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const sharpStatus = sh => !sh || sh.total === 0 ? 'none' : sh.last60 >= 3 ? 'recurring' : sh.last60 >= 1 ? 'sometimes' : 'once';

  // ======================================================================
  // LevelMeter: live A-weighted level for calibration. events: level {la (dB(A), last `avgSec`), cal}, state
  // ======================================================================
  class LevelMeter extends Emitter {
    constructor(opt = {}) { super(); this.avgSec = opt.avgSec || 1; }
    get running() { return !!this._stop; }
    async start() {
      if (this._stop) return true;
      let stream; try { stream = await openMic(); } catch (e) { this.emit('state', { state: 'blocked' }); return false; }
      const an = this.analyzer = new RoomAnalyzer(audio.ctx.sampleRate); an.maxBlocks = 100;
      const stopTap = micTap(stream, 2048, x => { an.push(x); return null; });
      const iv = setInterval(() => { const la = this.level(); if (la != null) this.emit('level', { la, cal: audio.cal }); }, 250);
      this._stop = () => { stopTap(); clearInterval(iv); };
      this.emit('state', { state: 'live' }); return true;
    }
    level(sec = this.avgSec) {
      const B = this.analyzer ? this.analyzer.blocks.slice(-Math.round(sec * 10)) : []; if (!B.length) return null;
      return 10 * Math.log10(B.reduce((s, b) => s + 10 ** (b.la / 10), 0) / B.length);
    }
    stop() { if (!this._stop) return; if (this._m) this._m.cancel(); this._stop(); this._stop = null; this.emit('state', { state: 'idle' }); }
  }

  // ======================================================================
  // RoomMonitor: live microphone -> listening environment score. No audio output.
  // events: state {state:'idle'|'live'|'blocked'|'muted'}, update {result}, sharp {level}, clap {ok, rt|why}, listen {on}
  // ======================================================================
  class RoomMonitor extends Emitter {
    constructor(opt = {}) { super(); this.windowSec = opt.windowSec || 30; this.state = 'idle'; this.result = null; this.clapRt = null; this.claps = []; }
    get running() { return !!this._stop; }
    async start() {
      if (this._stop) return;
      let stream;
      try { stream = await openMic(); } catch (e) { this._set('blocked'); return false; }
      const an = this.analyzer = new RoomAnalyzer(audio.ctx.sampleRate); an.maxBlocks = this.windowSec * 20;
      an.onSharp = level => this.emit('sharp', { level, stats: an.sharpStats() });
      this._tapOn(stream);
      let wake = null; try { wake = await navigator.wakeLock.request('screen'); } catch (e) {}
      this._fails = 0; this._lastRevive = 0; audio.lastBlock = Date.now();
      const iv = setInterval(() => { this._watch(); this._tick(); }, 1000);
      this._stop = () => { this._tap(); this._keep && this._keep.stop(); clearInterval(iv); try { wake && wake.release(); } catch (e) {} };
      this.result = null; this.clapRt = null; this.claps = []; this._set('live');
      return true;
    }
    _tapOn(stream) {
      const an = this.analyzer, fs = audio.ctx.sampleRate;
      const stopTap = this._tap = micTap(stream, 2048, x => {
        an.push(x);
        const L = this._listen; if (!L) return null;
        if (!L.ha) { const E = sameEars(L.hl, L.hlR) ? [L.hl] : earsOf(L.hl, L.hlR); L.ha = E.map((h, i) => makeHearingAid(fs, h, { rule: L.rule, seed: 12345 + i * 7919 })); L.hs = E.map(h => makeHearingLoss(fs, h)); }
        // one hearing aid per ear when the ears differ (the mic is mono, so both ears get the same sound in)
        const out = L.ha.map((ha, e) => {
          const y = ha.process(x);
          if (L.mode === 'aid') { const z = new Float32Array(y.length); for (let i = 0; i < y.length; i++) z[i] = y[i] * AID_TRIM; return z; } // hearing aid output, level-matched
          return L.hs[e].process(y).slice(); // perceived: hearing aid output through the simulated hearing loss
        });
        return out.length === 1 ? out[0] : out;
      }, audio.master);
      if (this._keep) this._keep.stop();
      this._keep = keepBuiltIn(stopTap);
      const tr = stream.getAudioTracks()[0]; if (tr) tr.addEventListener('ended', () => { if (this._tap === stopTap) audio.lastBlock = 0; });
    }
    // watchdog: if no mic audio for 2.5 s, resume the context; if that does not help, rebuild context + mic. Emits state 'stalled' after 3 failed tries.
    async _watch() {
      if (!this._stop || this._reviving || Date.now() - audio.lastBlock < 2500) { if (Date.now() - audio.lastBlock < 2500) this._fails = 0; return; }
      if (Date.now() - this._lastRevive < 4000) return;
      this._reviving = true; this._lastRevive = Date.now(); this._fails++;
      try {
        if (this._fails === 1 && audio.ctx && audio.ctx.state !== 'closed') { await Promise.race([audio.ctx.resume(), sleep(500)]); }
        else {
          this._tap(); try { if (audio.ctx.state !== 'closed') audio.ctx.close().catch(() => {}); } catch (e) {} audio.ctx = null; audio.master = null;
          const stream = await openMic();
          if (this._stop) { this._tapOn(stream); if (this._listen) this._listen.ha = null; } else stream.getTracks().forEach(t => t.stop());
        }
      } catch (e) {}
      this._reviving = false;
      if (this._fails >= 3 && this.state !== 'stalled') this._set('stalled');
    }
    stop() { if (!this._stop) return; this._stop(); this._stop = null; this._keep = null; this._listen = null; this._g = null; this.emit('listen', { on: false }); this._set('idle'); }
    // play the room live as a hearing aid user perceives it (headphones!). Playback goes through the capped output.
    setListen(on, opt = {}) {
      this._listen = on && this._stop ? { hl: (opt.audiogram || store.get('hl', [40, 45, 50, 55, 60, 65, 70, 70])).slice(), hlR: opt.audiogram ? opt.audiogramR || null : store.get('hlR', null), rule: opt.rule || store.get('rule', 'dsl'), mode: opt.mode || store.get('listenMode', 'child') } : null;
      if (this._listen && audio.master) audio.master.gain.setTargetAtTime(PLAY * 10 ** ((opt.volumeDb || 0) / 20), audio.ctx.currentTime, 0.03);
      if (this._listen && this._keep) setTimeout(() => this._keep && this._keep.attempt(), 1200);
      this.emit('listen', { on: !!this._listen });
      return !!this._listen;
    }
    get listening() { return !!this._listen; }
    // 'child' = as the child hears it (hearing aid + hearing loss), 'aid' = the hearing aid's output (about 20 dB quieter than real, to protect normal ears)
    setListenMode(mode) { mode = mode === 'aid' ? 'aid' : 'child'; store.set('listenMode', mode); if (this._listen) this._listen.mode = mode; this.emit('listen', { on: !!this._listen, mode }); return mode; }
    get listenMode() { return this._listen ? this._listen.mode : store.get('listenMode', 'child'); }
    // measure echo from one hand clap; resolves {ok, rt} or {ok:false, why:'clapQuiet'|'clapNoDecay'|'clapNone'}
    clap(timeoutMs = 9000) {
      if (!this._stop) return Promise.resolve({ ok: false, why: 'notRunning' });
      const an = this.analyzer; an.startClap();
      return new Promise(res => {
        const t0 = Date.now(), iv = setInterval(() => {
          if (!this._stop) { clearInterval(iv); return res({ ok: false, why: 'notRunning' }); }
          if (an.clap || Date.now() - t0 > timeoutMs) {
            clearInterval(iv);
            let r;
            if (an.clap && an.clap.ok) {
              this.claps.push(an.clap); // several claps (or balloons) in one session are averaged
              this.clapRt = mean(this.claps.map(c => c.rt)); r = { ok: true, rt: this.clapRt, last: an.clap.rt, bands: this.rtBands(), n: this.claps.length };
            }
            else { an.clapWatch = null; r = { ok: false, why: an.clap ? an.clap.why : 'clapNone' }; }
            this.emit('clap', r); this._tick(); res(r);
          }
        }, 200);
      });
    }
    // Guided measurement: quiet -> talk -> clap. Emits 'step' {step:'quiet'|'talk'|'clap'|'done'|'aborted', left (s)}.
    // Resolves with the clap result (or null when skipped/stopped). Call skip() to jump to free listening.
    async guided(opt = {}) {
      if (!this._stop) return null;
      const an = this.analyzer, quiet = opt.quiet || 10, talk = opt.talk || 15;
      const token = this._g = {};
      const alive = () => this._stop && this._g === token;
      const count = (step, sec) => new Promise(res => {
        let left = sec; this.emit('step', { step, left });
        const iv = setInterval(() => { if (!alive()) { clearInterval(iv); return res(false); } left--; this.emit('step', { step, left }); if (left <= 0) { clearInterval(iv); res(true); } }, 1000);
      });
      an.phase = 'quiet'; if (!(await count('quiet', quiet))) { an.phase = 'live'; this.emit('step', { step: 'aborted' }); return null; }
      an.phase = 'talk'; if (!(await count('talk', talk))) { an.phase = 'live'; this.emit('step', { step: 'aborted' }); return null; }
      an.phase = 'live'; this.emit('step', { step: 'clap', left: 0 });
      const r = await this.clap(opt.clapTimeout || 8000);
      if (!alive()) return null;
      this._g = null; this.emit('step', { step: 'done', clap: r }); this._tick();
      return r;
    }
    // Measure one phase on demand: 'quiet' (background) or 'talk' (usual talker). Replaces any earlier measurement of that phase.
    // Emits 'measure' {phase, left} each second, then {phase, done:true, ok}. Resolves true when completed.
    measure(phase, sec) {
      if (!this._stop || !this.analyzer.tagged[phase]) return Promise.resolve(false);
      const an = this.analyzer; if (this._m) this._m.cancel();
      an.tagged[phase] = []; an.phase = phase; sec = sec || (phase === 'quiet' ? 10 : 15);
      return new Promise(res => {
        let left = sec; const m = this._m = { phase, cancel: () => fin(false) };
        const fin = ok => { clearInterval(iv); if (this._m === m) { this._m = null; an.phase = 'live'; } if (!ok) an.tagged[phase] = []; this.emit('measure', { phase, done: true, ok }); this._tick(); res(ok); };
        this.emit('measure', { phase, left });
        const iv = setInterval(() => { if (!this._stop) return fin(false); left--; if (left <= 0) fin(true); else this.emit('measure', { phase, left }); }, 1000);
      });
    }
    get measuring() { return this._m ? this._m.phase : null; }
    // mean reverberation time per octave over this session's claps ({125: s|null, ...})
    rtBands() {
      const out = {}; for (const f of OCT_F) { const v = this.claps.map(c => c.bands && c.bands[f]).filter(x => x != null); out[f] = v.length ? mean(v) : null; }
      return out;
    }
    // everything worth saving about this measurement, in plain numbers (dB(A), dB, s). hl/rule: for the speech audibility index
    snapshot(hl, rule) {
      const an = this.analyzer; if (!an) return null;
      const st = an.levelStats(), s = an.summary(hl || null, rule || null);
      if (!st || !s) return null;
      const r1 = v => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10, r2 = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
      const rtb = this.rtBands(), bands = {}; for (const f in rtb) bands[f] = r2(rtb[f]);
      return {
        at: Date.now(), seconds: Math.round(st.seconds),
        leq: r1(st.leq), l10: r1(st.l10), l90: r1(st.l90), lmax: r1(st.lmax),
        noiseA: r1(s.noiseA), noiseMeasured: this.measured('quiet'),
        speechA: r1(s.speechA), snr: r1(s.snr), talkMeasured: this.measured('talk'),
        rt: this.claps.length ? r2(this.clapRt) : null, rtBands: bands, claps: this.claps.length,
        sharp: s.sharp ? s.sharp.total : 0,
        sii: s.sii == null ? null : Math.round(s.sii * 100), siiUn: s.siiUn == null ? null : Math.round(s.siiUn * 100),
        cal: { offset: r1(audio.cal - 115), saved: !!store.get('calDate', null) }, mic: mic.label || ''
      };
    }
    measured(phase) { return !!(this.analyzer && this.analyzer.tagged[phase] && this.analyzer.tagged[phase].length >= 20); }
    skip() { if (this._g) { this._g = null; if (this.analyzer) { this.analyzer.phase = 'live'; this.analyzer.clapWatch = null; } this.emit('step', { step: 'aborted' }); } }
    get guiding() { return !!this._g; }
    _set(s) { this.state = s; this.emit('state', { state: s }); }
    _tick() {
      if (!this._stop) return;
      const an = this.analyzer, s = an.summary(null, null, this.windowSec * 10);
      if (this.state === 'stalled' && Date.now() - audio.lastBlock > 2500) return;
      if (s && s.noiseA < 5) { if (this.state !== 'muted') this._set('muted'); return; }
      if (this.state !== 'live') this._set('live');
      if (!s) return;
      if (this.clapRt) { s.rt = this.clapRt; s.rtSource = 'clap'; }
      const r = scoreRoom(s), part = k => { const p = r.parts.find(p => p.key === k); return p ? Math.round(p.v) : null; };
      const recent = an.blocks.slice(-10);
      this.result = {
        score: r.total, grade: r.grade, headline: r.headline, tips: r.tips,
        parts: { noise: part('noise'), snr: part('snr'), rt: part('rt'), sharp: part('sharp') },
        values: { noiseA: s.noiseA, speechA: s.speechA, snr: s.snr, rt: s.rt, rtSource: s.rtSource },
        sharp: Object.assign({ status: sharpStatus(s.sharp) }, s.sharp),
        speaking: recent.filter(b => b.la > s.noiseA + 6).length >= 3,
        history: an.blocks.map(b => b.la)
      };
      this.emit('update', this.result);
    }
  }

  // ======================================================================
  // Simulator: audiogram -> hearing aid + hearing loss simulation on clips or live mic, plus room analysis.
  // events: status {key, vars}, playing {playing}, score {summary, source}, fitting {rows}, live {on}, processed {}
  // status keys: stProcessing, stLoaded {l}, stLoading, stDecoding, stBadFile, stMicBlocked, stMicStopped, stListening,
  //              stQuiet {n}, stTalk {n}, stClap, stCheckDone
  // ======================================================================
  class Simulator extends Emitter {
    constructor(opt = {}) {
      super();
      this.hl = (opt.audiogram || store.get('hl', [40, 45, 50, 55, 60, 65, 70, 70])).slice();
      this.hlR = opt.audiogram ? opt.audiogramR || null : store.get('hlR', null); // right ear; null = same as left
      if (this.hlR && sameEars(this.hl, this.hlR)) this.hlR = null;
      this.rule = opt.rule || store.get('rule', 'dsl');
      this.mode = 'normal'; this.vol = 0; this.clip = null; this.players = null; this.playing = false; this.live = null; this.checking = null;
    }
    // ----- settings -----
    // hl: left ear (or both ears), hlR: right ear (omit or null = same as left)
    setAudiogram(hl, hlR) { this.hl = hl.slice(); this.hlR = sameEars(hl, hlR) ? null : hlR.slice(); store.set('hl', this.hl); store.set('hlR', this.hlR); this._changed(); }
    get ears() { return earsOf(this.hl, this.hlR); }
    setRule(rule) { this.rule = rule; store.set('rule', rule); this._changed(); }
    setVolume(db) { this.vol = db; if (audio.master) audio.master.gain.setTargetAtTime(PLAY * 10 ** (db / 20), audio.ctx.currentTime, 0.03); }
    setMode(m) {
      if (!MODES.includes(m)) return; this.mode = m;
      if (this.players) for (const k in this.players) this.players[k].gain.gain.setTargetAtTime(k === m ? 1 : 0, audio.ctx.currentTime, 0.015);
    }
    fitting() { // per-band prescription table
      const L = makeBands(48000, 512), presc = prescribe(this.hl, this.rule, L.bands);
      return L.bands.map((b, j) => ({ b, p: presc[j] })).filter(r => r.b.fc >= 240 && r.b.fc <= 8100).map(({ b, p }) => {
        const g = lv => Math.round(wdrcGain(p, p.ref + lv - 65));
        return { fc: b.fc, loss: Math.round(p.h), soft: g(50), avg: g(65), loud: g(80), cr: p.cr, mpo: Math.round(p.mpo) };
      });
    }
    _changed() {
      this.emit('fitting', { rows: this.fitting() });
      clearTimeout(this._t);
      this._t = setTimeout(async () => {
        if (this.live) this.live.rebuild();
        if (this.clip) { const was = this.playing; const c = this.clip; await this._load(c.x, c.fs, c.source); if (was) this.play(); }
      }, 250);
    }
    // ----- sources -----
    async loadScene(scene, id) { this.emit('status', { key: 'stLoading' }); const { x, fs } = await decodeScene(scene); await this._load(x, fs, { kind: 'scene', id, quiet: scene.quiet }); }
    async loadFile(file, speechDb = 65, maxSec = 60) {
      await resume(); this.emit('status', { key: 'stDecoding' });
      try {
        const buf = await audio.ctx.decodeAudioData(await file.arrayBuffer());
        const n = Math.min(buf.length, buf.sampleRate * maxSec), x = new Float32Array(n);
        for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }
        calibrateSpeech(x, buf.sampleRate, speechDb);
        await this._load(x, buf.sampleRate, { kind: 'file', name: file.name.slice(0, 60), truncated: buf.length > n });
      } catch (e) { this.emit('status', { key: 'stBadFile' }); }
    }
    async loadBuffer(x, fs, source) { await resume(); await this._load(x, fs, source || { kind: 'buffer' }); }
    async _load(x, fs, source) {
      this.stop(); this.players = null;
      this.clip = { x, fs, source };
      this.emit('status', { key: 'stProcessing' }); await new Promise(r => setTimeout(r, 20));
      this.clip.res = this._process(x, fs);
      const an = new RoomAnalyzer(fs), ps = source.quiet;
      for (let i = 0; i < x.length; i += 1024) { if (ps) an.phase = i < ps * fs ? 'quiet' : 'talk'; an.push(x.subarray(i, i + 1024)); }
      this.emit('score', { summary: an.summary(this.hl, this.rule), source: Object.assign({ guided: !!ps }, source) });
      this.emit('fitting', { rows: this.fitting() });
      this.emit('status', { key: 'stLoaded', vars: { source } });
      this.emit('processed', {});
    }
    // every version as [left ear, right ear] (the same array twice when both ears have the same audiogram)
    _process(x, fs) {
      const N = 512, hop = 128, ears = sameEars(this.hl, this.hlR) ? [this.hl] : this.ears;
      const cut = (a, d) => a.slice(d, d + x.length);
      const per = ears.map((hl, e) => {
        const ha = makeHearingAid(fs, hl, { rule: this.rule, seed: 12345 + e * 7919 }), hl1 = makeHearingLoss(fs, hl), hl2 = makeHearingLoss(fs, hl);
        const pad = new Float32Array(x.length + 2 * N); pad.set(x);
        const haOut = new Float32Array(pad.length), lvIn = [], lvOut = [];
        for (let i = 0; i < pad.length; i += hop) {
          haOut.set(ha.process(pad.subarray(i, i + hop)), i);
          lvIn.push(Float32Array.from(ha.levelsIn)); lvOut.push(Float32Array.from(ha.levelsOut));
        }
        return { ha, lvIn, lvOut, unaided: cut(hl1.process(pad), N), haout: cut(haOut, N), aided: cut(hl2.process(haOut), 2 * N) };
      });
      const two = k => per.length === 1 ? [per[0][k], per[0][k]] : [per[0][k], per[1][k]];
      const out = { normal: [x, x], unaided: two('unaided'), haout: two('haout'), aided: two('aided') };
      const ms = a => a.reduce((s, v) => s + v * v, 0) / a.length;
      const k = Math.sqrt((ms(x) * 2) / (ms(out.haout[0]) + ms(out.haout[1]) + 1e-24)); // one gain for both ears keeps the level difference
      out.haout = per.length === 1 ? (a => [a, a])(out.haout[0].map(v => v * k)) : out.haout.map(a => a.map(v => v * k));
      const p0 = per[0];
      return { out, lvIn: p0.lvIn.slice(2), lvOut: p0.lvOut.slice(2), hop, fs, layout: p0.ha.layout, presc: p0.ha.presc };
    }
    // ----- playback (all four versions play in sync; setMode crossfades) -----
    play() {
      if (!this.clip) return false;
      ensureCtx(); audio.ctx.resume(); this.setVolume(this.vol);
      if (!this.players) {
        const p = {};
        for (const m of MODES) {
          const b = audio.ctx.createBuffer(2, this.clip.x.length, this.clip.fs); b.copyToChannel(this.clip.res.out[m][0], 0); b.copyToChannel(this.clip.res.out[m][1], 1);
          p[m] = { buf: b, gain: audio.ctx.createGain() }; p[m].gain.gain.value = m === this.mode ? 1 : 0; p[m].gain.connect(audio.master);
        }
        this.players = p;
      }
      const t0 = audio.ctx.currentTime + 0.05;
      for (const m in this.players) { const s = audio.ctx.createBufferSource(); s.buffer = this.players[m].buf; s.loop = true; s.connect(this.players[m].gain); s.start(t0); this.players[m].src = s; }
      this.clip.t0 = t0; this.playing = true; this.emit('playing', { playing: true }); return true;
    }
    stop() {
      if (this.players) for (const m in this.players) { try { this.players[m].src && this.players[m].src.stop(); } catch (e) {} }
      if (this.playing) { this.playing = false; this.emit('playing', { playing: false }); }
    }
    // band levels (dB SPL) reaching the ear right now, for drawing; null when nothing plays
    currentLevels() {
      const atEar = this.mode === 'normal' || this.mode === 'unaided' ? 'in' : 'out';
      if (this.live) return { levels: atEar === 'in' ? this.live.ha.levelsIn : this.live.ha.levelsOut, layout: this.live.ha.layout };
      if (!this.playing || !this.clip) return null;
      const c = this.clip, D = c.x.length / c.fs, tt = ((audio.ctx.currentTime - c.t0) % D + D) % D;
      const arr = atEar === 'in' ? c.res.lvIn : c.res.lvOut, i = Math.min(arr.length - 1, Math.floor(tt * c.fs / c.res.hop));
      return { levels: arr[i].map((_, j) => { let s = 0, n = 0; for (let k = Math.max(0, i - 6); k <= i; k++) { s += 10 ** (arr[k][j] / 10); n++; } return 10 * Math.log10(s / n); }), layout: c.res.layout };
    }
    // ----- live microphone -----
    async startLive() {
      if (this.live) return true;
      this.stop();
      let stream;
      try { stream = await openMic(); } catch (e) { this.emit('status', { key: 'stMicBlocked' }); return false; }
      const fs = audio.ctx.sampleRate, an = new RoomAnalyzer(fs); an.maxBlocks = 300;
      let haRms = 1e-6, inRms = 1e-6;
      const live = this.live = {
        an, monitor: false, ha: null, u: null, a: null,
        rebuild: () => { // one hearing aid per ear when the ears differ
          const E = sameEars(this.hl, this.hlR) ? [this.hl] : this.ears;
          live.has = E.map((h, i) => makeHearingAid(fs, h, { rule: this.rule, seed: 12345 + i * 7919 })); live.us = E.map(h => makeHearingLoss(fs, h)); live.as = E.map(h => makeHearingLoss(fs, h)); live.ha = live.has[0];
        }
      };
      live.rebuild();
      const stopTap = micTap(stream, 1024, x => {
        an.push(x);
        const per = live.has.map((ha, e) => { const h = ha.process(x).slice(); return { h, un: live.us[e].process(x).slice(), ai: live.as[e].process(h).slice() }; });
        let si = 0, sh = 0; for (let i = 0; i < x.length; i++) si += x[i] * x[i];
        per.forEach(p => { for (let i = 0; i < x.length; i++) sh += p.h[i] * p.h[i] / per.length; });
        inRms = 0.95 * inRms + 0.05 * si / x.length; haRms = 0.95 * haRms + 0.05 * sh / x.length;
        if (!live.monitor) return null;
        const norm = this.mode === 'haout' ? Math.sqrt(inRms / haRms) : 1;
        const sel = per.map(p => { const v = { normal: x, unaided: p.un, aided: p.ai, haout: p.h }[this.mode]; return norm === 1 ? v : v.map(q => q * norm); });
        return sel.length === 1 ? sel[0] : sel;
      }, audio.master);
      live.iv = setInterval(() => { if (!this.checking) this.emit('score', { summary: an.summary(this.hl, this.rule), source: { kind: 'live' } }); }, 1000);
      live.stop = () => { stopTap(); clearInterval(live.iv); };
      this.emit('live', { on: true }); this.emit('status', { key: 'stListening' });
      return true;
    }
    stopLive() { if (!this.live) return; this.live.stop(); this.live = null; this.checking = null; this.emit('live', { on: false }); this.emit('status', { key: 'stMicStopped' }); }
    setMonitor(on) { if (this.live) this.live.monitor = !!on; }
    // guided room check: 10 s quiet, 15 s talk, clap. onStep('quiet'|'talk'|'clap'|'done')
    async roomCheck(onStep = () => {}) {
      if (!this.live && !(await this.startLive())) return null;
      const an = this.live.an; an.reset(); an.maxBlocks = Infinity; this.checking = true;
      const wait = (sec, key) => new Promise(r => { let n = sec; this.emit('status', { key, vars: { n } }); const iv = setInterval(() => { n--; this.emit('status', { key, vars: { n } }); if (n <= 0) { clearInterval(iv); r(); } }, 1000); });
      an.phase = 'quiet'; onStep('quiet'); await wait(10, 'stQuiet');
      an.phase = 'talk'; onStep('talk'); await wait(15, 'stTalk');
      an.phase = 'other'; onStep('clap'); this.emit('status', { key: 'stClap' }); an.startClap();
      await new Promise(r => { const iv = setInterval(() => { if (an.clap || !an.clapWatch) { clearInterval(iv); r(); } }, 200); setTimeout(() => { clearInterval(iv); r(); }, 9000); });
      onStep('done');
      const summary = an.summary(this.hl, this.rule);
      this.emit('score', { summary, source: { kind: 'check', clap: an.clap } });
      this.emit('status', { key: 'stCheckDone' });
      this.checking = 'done'; an.maxBlocks = 300;
      return summary;
    }
  }

  // ======================================================================
  // RoomScene: an interactive room with sound sources, a talker and switchable acoustics, heard live in three modes.
  // Binaural: every source has a direction (azimuth, degrees, 0 = straight ahead where the talker sits, + = right) and is
  // rendered separately to each ear. Normal hearing ('clean') uses the browser's measured head-related filters (HRTF,
  // head + outer ear). With hearing aids the sound is picked up by microphones behind the ears: a spherical head model
  // (Brown & Duda 1998: head shadow + interaural delay, no outer-ear cues). Room reverb is decorrelated between the ears.
  // Each ear has its own hearing aid and hearing loss (left/right audiograms).
  // All sound files are prepared to 70 dB(A) at gain 1 (gen_sim_sounds.py); levels below are dB(A) at the listener
  // (a frontal source gives this level at each ear).
  // Signal model at each ear / hearing aid mic:
  //   useful   = talker direct sound + early reflections (< 50 ms)
  //   masking  = noise sources (direct + room reverb) + late talker reverb (> 50 ms)
  // Reverb level follows the diffuse-field theory: critical distance rc = 0.057 * sqrt(Q * V / RT60).
  // events: state {running}, update {result} every 250 ms, event {id} when a one-shot sound plays
  // ======================================================================
  const RS_MODES = ['clean', 'haout', 'aided'];
  // Room impulse response (direct sound excluded), split into early (3-50 ms) and late (> 50 ms) parts:
  // a few discrete early reflections (floor, walls, ceiling) plus a diffuse exponential tail whose highs die out
  // faster than the mids, as in a real furnished room. Scaled so its power gain is 1 in the 0.5-2 kHz speech region,
  // which keeps every source's calibrated level and makes the reverb level follow the room model, not the filter.
  // A different seed gives the same room heard at the other ear (decorrelated tail, reflections a little shifted).
  function makeRoomIR(fs, rt, seed = 1) {
    const n = Math.round(fs * Math.min(2.5, rt * 1.4 + 0.05)), e50 = Math.round(fs * 0.05), d0 = Math.round(fs * 0.003);
    let s = (seed * 2654435761) >>> 0; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; };
    const h = new Float32Array(n); let y = 0;
    for (let i = d0; i < n; i++) {
      const t = i / fs, fc = 1800 + 10000 * Math.exp(-t / (0.45 * rt)), a = Math.exp(-2 * Math.PI * fc / fs);
      y = (1 - a) * rnd() + a * y; h[i] = y * Math.exp(-6.91 * t / rt) * (1 + 1.2 * (1 - a)); // (1 - a) term keeps mids level
    }
    let peak = 0; for (let i = d0; i < e50; i++) peak = Math.max(peak, Math.abs(h[i]));
    const shift = seed === 1 ? 0 : 0.35; // ms: the other ear hears each reflection slightly earlier or later
    [[4.5, 0.9], [7.2, -0.75], [9.8, 0.6], [13.5, -0.55], [17.6, 0.45], [23, -0.4], [29, 0.32], [37, -0.25]].forEach(([ms, g], k) => {
      ms += k % 2 ? -shift : shift;
      const i = Math.round(fs * ms / 1000); if (i < n) h[i] += g * peak * 2.2 * Math.exp(-6.91 * (ms / 1000) / rt);
    });
    // power gain in the speech region -> 1
    let N = 1; while (N < n) N *= 2;
    const re = new Float64Array(N), im = new Float64Array(N); re.set(h); makeFFT(N)(re, im, false);
    const k0 = Math.floor(500 * N / fs), k1 = Math.ceil(2000 * N / fs); let pw = 0;
    for (let k = k0; k <= k1; k++) pw += re[k] * re[k] + im[k] * im[k];
    const g = 1 / Math.sqrt(pw / (k1 - k0 + 1) || 1); for (let i = 0; i < n; i++) h[i] *= g;
    const early = h.slice(0, e50), late = new Float32Array(n); late.set(h.subarray(e50), e50);
    let ee = 0, et = 0; for (let i = 0; i < n; i++) { et += h[i] * h[i]; if (i < e50) ee += h[i] * h[i]; }
    return { early, late, full: h, earlyShare: ee / et };
  }
  function pctl(a, p) { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; }
  const dbSum = arr => 10 * Math.log10(arr.reduce((s, v) => s + 10 ** (v / 10), 0) || 1e-12);
  // pure-tone average 0.5-4 kHz (dB HL)
  const pta = hl => [500, 1000, 2000, 4000].reduce((s, f) => s + hlAt(hl, f), 0) / 4;
  // Binaural constants (see docs/ENGINE.md, "Binaural model"):
  // - HRTF_CAL / BTE_CAL: gain so a frontal source gives its nominal dB(A) at each ear (measured, test/t4.js)
  // - binaural interaction ("squelch", on top of the better ear): about 2-2.5 dB for noise at 90 degrees
  //   (Bronkhorst & Plomp 1988, 1989). Aided listeners keep clearly less spatial benefit (Marrone et al. 2008:
  //   bilaterally aided SRM a few dB at most; BTE mics without outer-ear cues and independent compression on each
  //   side), and less with asymmetric hearing (Bronkhorst & Plomp 1989: 2.5 vs 4.2 dB ITD gain).
  // - EAR_D: in noise, each dB of hearing loss costs about 1/3 dB of speech-to-noise ratio (Plomp 1986, distortion
  //   term) - used only to compare the two ears of a hearing aid user, never to change the symmetric verdict.
  const BIN = { HRTF_CAL: 1.27, BTE_CAL: 1.12, nh: 2.5, aided: 1.2, EAR_D: 1 / 3, head: 0.0875, c: 343 };

  class RoomScene extends Emitter {
    // room: { volume (m3), rtRef (s, furnished), talkerDistance (m), sources: [{id, url|mp3, level (dB(A)), az (deg), event?, every?, wind?, drift?}], talker: {url|mp3} }
    constructor(room) {
      super(); this.room = room; this.mode = 'clean'; this.rt = room.rtRef || 0.4;
      this.on_ = {}; this.lv = {}; for (const s of room.sources) { this.on_[s.id] = false; this.lv[s.id] = s.level; }
      this.talker = { level: 60, facing: true, on: true };
      this.hl = store.get('hl', [40, 45, 50, 55, 60, 65, 70, 70]).slice(); this.hlR = store.get('hlR', null); this.rule = store.get('rule', 'dsl');
      this.blocks = []; this.blockCount = 0; this.result = null; this._bufs = {}; this.g = null; this.ear = 0;
    }
    get running() { return !!this.g; }
    isOn(id) { return !!this.on_[id]; }
    // [left, right] audiograms; hlR null = both ears the same
    get ears() { return [this.hl, this.hlR || this.hl]; }
    async _decode(item) {
      if (this._bufs[item.id]) return this._bufs[item.id];
      let ab;
      if (item.mp3) { const bin = atob(item.mp3), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); ab = u.buffer; }
      else ab = await (await fetch(item.url)).arrayBuffer();
      return (this._bufs[item.id] = await audio.ctx.decodeAudioData(ab));
    }
    async load(onProgress) { // decode every sound once; safe to call again
      await resume();
      // the browser loads its HRTF data the first time an HRTF panner exists; ask early so the first seconds are not silent
      if (!audio.hrtfWarm) { try { audio.hrtfWarm = new PannerNode(audio.ctx, { panningModel: 'HRTF' }); } catch (e) {} }
      const all = [...this.room.sources, Object.assign({ id: 'talker' }, this.room.talker)];
      let n = 0; await Promise.all(all.map(async it => { await this._decode(it); onProgress && onProgress(++n / all.length); }));
    }
    // mono in -> stereo out at the two ears, from direction az (degrees). Two paths, chosen by mode in _apply:
    // own ears (browser HRTF) and behind-the-ear microphones (spherical head: shadow filter + delay per ear).
    _spatial(az) {
      const ctx = audio.ctx, fs = ctx.sampleRate, g = this.g, a = az * Math.PI / 180;
      const inp = ctx.createGain(), out = ctx.createGain(); out.channelCount = 2; out.channelCountMode = 'explicit';
      const pn = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'linear', refDistance: 1, maxDistance: 10000, rolloffFactor: 0 });
      pn.positionX.value = Math.sin(a); pn.positionY.value = 0; pn.positionZ.value = -Math.cos(a);
      const hG = ctx.createGain(); hG.gain.value = 0; inp.connect(pn); pn.connect(hG); hG.connect(out);
      const mg = ctx.createChannelMerger(2), bG = ctx.createGain(); bG.gain.value = 0;
      const w0 = BIN.c / BIN.head, K = 2 * fs, T0 = BIN.head / BIN.c;
      [-1, 1].forEach((side, ch) => { // ch 0 = left ear (axis at -90 degrees), 1 = right ear
        const th = Math.acos(Math.max(-1, Math.min(1, side * Math.sin(a)))); // angle between the source and this ear's axis
        const al = 1.05 + 0.95 * Math.cos(th * 1.2); // Brown & Duda: alpha(theta), theta_min 150 degrees
        const f = new IIRFilterNode(ctx, { feedforward: [al * K + w0, w0 - al * K], feedback: [K + w0, w0 - K] });
        const d = ctx.createDelay(0.01); d.delayTime.value = T0 + (th < Math.PI / 2 ? -T0 * Math.cos(th) : T0 * (th - Math.PI / 2));
        inp.connect(f); f.connect(d); d.connect(mg, 0, ch);
      });
      mg.connect(bG); bG.connect(out);
      g.paths.push({ hG, bG });
      return { inp, out };
    }
    async start() {
      if (this.g) return true;
      await healthyCtx(); await this.load();
      const ctx = audio.ctx, fs = ctx.sampleRate, g = this.g = { srcs: {}, timers: [], paths: [] };
      const gain = (v, st) => { const n = ctx.createGain(); n.gain.value = v; if (st) { n.channelCount = 2; n.channelCountMode = 'explicit'; } return n; };
      g.u = gain(1, 1); g.d = gain(1, 1); g.r = gain(1, 1); // useful speech, noise, late speech reverb (stereo: left, right ear)
      g.convE = ctx.createConvolver(); g.convL = ctx.createConvolver(); g.convN = ctx.createConvolver();
      for (const c of [g.convE, g.convL, g.convN]) c.normalize = false;
      g.convE.connect(g.u); g.convL.connect(g.r); g.convN.connect(g.d);
      // talker straight ahead: level -> [facing filter -> direct, spatial] + [reverb send -> early (useful) / late (masking)]
      g.tLevel = gain(0); g.tShelf = ctx.createBiquadFilter(); g.tShelf.type = 'highshelf'; g.tShelf.frequency.value = 1200;
      g.tDirect = gain(0); g.tSendE = gain(0); g.tSendL = gain(0);
      const tsp = this._spatial(this.room.talkerAz || 0);
      g.tLevel.connect(g.tShelf); g.tShelf.connect(g.tDirect); g.tDirect.connect(tsp.inp); tsp.out.connect(g.u);
      g.tLevel.connect(g.tSendE); g.tSendE.connect(g.convE); g.tLevel.connect(g.tSendL); g.tSendL.connect(g.convL);
      g.nSend = gain(1); g.nSend.connect(g.convN);
      // one 6-channel bus into the processor: [useful L, R, noise L, R, late reverb L, R]
      const mg = ctx.createChannelMerger(6); mg.channelInterpretation = 'discrete';
      [g.u, g.d, g.r].forEach((bus, k) => { const sp = ctx.createChannelSplitter(2); bus.connect(sp); sp.connect(mg, 0, 2 * k); sp.connect(mg, 1, 2 * k + 1); });
      const sp = g.sp = ctx.createScriptProcessor(2048, 6, 2);
      sp.channelCountMode = 'explicit'; sp.channelCount = 6; sp.channelInterpretation = 'discrete';
      mg.connect(sp); sp.connect(audio.master);
      // analysis: per ear, three analyzers (useful, masking, late reverb) on the acoustic signal at that ear
      const mk = () => { const a = new RoomAnalyzer(fs); a.maxBlocks = 300; return a; };
      g.an = [0, 1].map(() => ({ u: mk(), d: mk(), r: mk() }));
      this.blocks = []; this.blockCount = 0;
      let inR = 1e-6, haR = 1e-6;
      g.ha = null; g.hs = null;
      sp.onaudioprocess = ev => {
        audio.lastBlock = Date.now();
        const ib = ev.inputBuffer, A = g.an, n0 = A[0].u.blockCount;
        const xs = [0, 1].map(e => {
          const u = ib.getChannelData(e), d = ib.getChannelData(2 + e), r = ib.getChannelData(4 + e);
          A[e].u.push(u); A[e].d.push(d); A[e].r.push(r);
          const x = new Float32Array(u.length); for (let i = 0; i < x.length; i++) x[i] = u[i] + d[i] + r[i]; return x;
        });
        for (let k = n0; k < A[0].u.blockCount; k++) { // one combined block per 100 ms and ear; the fog follows the better ear
          const at = an => an.blocks[an.blocks.length - 1 - (an.blockCount - 1 - k)];
          const ear = A.map(a => { const bu = at(a.u), bd = at(a.d), br = at(a.r); return bu && bd && br ? { la: dbSum([bu.la, bd.la, br.la]), u: bu.la, d: bd.la, r: br.la } : null; });
          if (!ear[0] || !ear[1]) continue;
          this.blocks.push(Object.assign({ L: ear[0], R: ear[1] }, ear[this.ear])); this.blockCount++; if (this.blocks.length > 300) this.blocks.shift();
        }
        const oL = ev.outputBuffer.getChannelData(0), oR = ev.outputBuffer.getChannelData(1);
        if (this.mode === 'clean') { oL.set(xs[0]); oR.set(xs[1]); return; }
        if (!g.ha) { const E = this.ears; g.ha = E.map((h, i) => makeHearingAid(fs, h, { rule: this.rule, seed: 12345 + i * 7919 })); g.hs = E.map(h => makeHearingLoss(fs, h)); }
        const ys = xs.map((x, e) => g.ha[e].process(x));
        if (this.mode === 'aided') { oL.set(g.hs[0].process(ys[0])); oR.set(g.hs[1].process(ys[1])); return; }
        let si = 0, sh = 0; for (let e = 0; e < 2; e++) for (let i = 0; i < xs[e].length; i++) { si += xs[e][i] * xs[e][i]; sh += ys[e][i] * ys[e][i]; }
        inR = 0.97 * inR + 0.03 * si; haR = 0.97 * haR + 0.03 * sh;
        const k = Math.sqrt(inR / haR); for (let i = 0; i < oL.length; i++) { oL[i] = ys[0][i] * k; oR[i] = ys[1][i] * k; } // aid output, level-matched to the room, same gain both ears
      };
      // sources
      for (const s of this.room.sources) {
        if (s.wind) { // wind noise exists only at the hearing aid microphones: independent at each ear, stronger on the fan's side
          const lv = gain(0, 1), m = ctx.createChannelMerger(2), side = Math.sin((s.az || 0) * Math.PI / 180), wl = [];
          [0, 1].forEach(ch => { const w = gain(Math.sqrt(2) * Math.sqrt(1 / (1 + 10 ** (((ch ? 1 : -1) * -side * 6) / 10)))); w.connect(m, 0, ch); wl.push(w); });
          m.connect(lv); lv.connect(g.d);
          const nodes = wl.map(w => { const b = ctx.createBufferSource(); b.buffer = this._bufs[s.id]; b.loop = true; b.connect(w); b.start(ctx.currentTime + 0.05, Math.random() * b.buffer.duration); return b; });
          g.srcs[s.id] = { lv, nodes };
          continue;
        }
        const lv = gain(0), dir = gain(1), snd = gain(1), spt = this._spatial(s.az || 0);
        lv.connect(dir); dir.connect(spt.inp); spt.out.connect(g.d); lv.connect(snd); snd.connect(g.nSend);
        g.srcs[s.id] = { lv, dir, snd, nodes: [] };
        if (!s.event) { const b = ctx.createBufferSource(); b.buffer = this._bufs[s.id]; b.loop = true; b.connect(lv); b.start(ctx.currentTime + 0.05, Math.random() * b.buffer.duration); g.srcs[s.id].nodes.push(b); }
      }
      const tb = ctx.createBufferSource(); tb.buffer = this._bufs.talker; tb.loop = true; tb.connect(g.tLevel); tb.start(ctx.currentTime + 0.05); g.talk = tb;
      this._setIR(); this._apply(true);
      g.iv = setInterval(() => this._tick(), 250);
      g.drift = setInterval(() => this._drift(), 500);
      if (audio.master) audio.master.gain.setTargetAtTime(PLAY, ctx.currentTime, 0.03);
      this.emit('state', { running: true });
      for (const s of this.room.sources) if (s.event && this.on_[s.id]) this._schedule(s, 0.3);
      return true;
    }
    stop() {
      const g = this.g; if (!g) return;
      clearInterval(g.iv); clearInterval(g.drift); g.timers.forEach(clearTimeout);
      try { g.talk.stop(); } catch (e) {}
      for (const id in g.srcs) g.srcs[id].nodes.forEach(b => { try { b.stop(); } catch (e) {} });
      g.sp.onaudioprocess = null; try { g.sp.disconnect(); } catch (e) {}
      this.g = null; this.emit('state', { running: false });
    }
    // ----- controls -----
    setSource(id, on) { if (!(id in this.on_)) return; this.on_[id] = !!on; this._apply(); const s = this.room.sources.find(x => x.id === id); if (s.event && this.g) { if (on) this._schedule(s, 0.2); } return this.on_[id]; }
    toggle(id) { return this.setSource(id, !this.on_[id]); }
    setLevel(id, db) { this.lv[id] = db; this._apply(); }
    setTalker(opt) { Object.assign(this.talker, opt); this._apply(); }
    setRT(rt) { rt = Math.max(0.15, Math.min(2, rt)); if (Math.abs(rt - this.rt) < 0.005) return; this.rt = rt; this._setIR(); this._apply(); }
    setMode(m) { if (!RS_MODES.includes(m)) return; this.mode = m; this._apply(); this.emit('mode', { mode: m }); }
    // hl: left ear (or both), hlR: right ear (null/undefined = same as left)
    setHearing(hl, rule, hlR) { this.hl = hl.slice(); this.hlR = hlR && hlR.join() !== hl.join() ? hlR.slice() : null; this.rule = rule || this.rule; if (this.g) this.g.ha = null; }
    // ----- internals -----
    _rc(Q) { return 0.057 * Math.sqrt(Q * (this.room.volume || 50) / this.rt); }
    _setIR() {
      const g = this.g; if (!g) return;
      const fs = audio.ctx.sampleRate, irs = [makeRoomIR(fs, this.rt, 1), makeRoomIR(fs, this.rt, 2)];
      const mk = k => { const n = Math.max(irs[0][k].length, irs[1][k].length), b = audio.ctx.createBuffer(2, n, fs); b.copyToChannel(irs[0][k], 0); b.copyToChannel(irs[1][k], 1); return b; };
      g.convE.buffer = mk('early'); g.convL.buffer = mk('late'); g.convN.buffer = mk('full'); this._earlyShare = irs[0].earlyShare;
    }
    _apply(now) {
      const g = this.g; if (!g) return;
      const T = audio.ctx.currentTime, tc = now ? 0.001 : 0.08, set = (p, v) => p.setTargetAtTime(v, T, tc);
      const rtRef = this.room.rtRef || 0.4, dist = this.room.talkerDistance || 1.5, clean = this.mode === 'clean';
      // own ears (HRTF) or hearing aid microphones behind the ears
      for (const p of g.paths) { set(p.hG.gain, clean ? BIN.HRTF_CAL : 0); set(p.bG.gain, clean ? 0 : BIN.BTE_CAL); }
      // noise: half of each source's energy is reverberant in the furnished room; reverberant energy grows with RT60
      const rev = Math.sqrt(0.5 * this.rt / rtRef), dir = Math.sqrt(0.5);
      set(g.nSend.gain, rev);
      for (const s of this.room.sources) {
        const n = g.srcs[s.id], on = this.on_[s.id] && !(s.wind && clean); // wind noise exists only at the hearing aid microphone
        set(n.lv.gain, on ? 10 ** ((this.lv[s.id] - 70) / 20) : 0); if (n.dir) set(n.dir.gain, dir);
      }
      // talker: level is dB(A) at 1 m straight ahead.
      // Talking into the room (listener beside/behind the talker's head): the direct sound drops about 8 dB and the
      // highs another 10 dB (head shadow and mouth directivity), and the strong early reflections now come from the far
      // walls, later and weaker: 15 % of the early energy moves into the late, smearing part. The total reverberant
      // energy stays the same (same voice power, same room). So: less clear sound, same echo, dull and distant speech.
      const tk = this.talker, f = tk.facing, tRev = 1 / this._rc(2), es = this._earlyShare || 0.6;
      set(g.tLevel.gain, tk.on ? 10 ** ((tk.level - 70) / 20) : 0);
      set(g.tDirect.gain, (1 / dist) * (f ? 1 : 10 ** (-8 / 20))); set(g.tShelf.gain, f ? 0 : -10);
      set(g.tSendE.gain, tRev * (f ? 1 : Math.sqrt(0.85)));
      set(g.tSendL.gain, tRev * (f ? 1 : Math.sqrt((1 - es * 0.85) / Math.max(0.05, 1 - es))));
    }
    _drift() { // slow level changes for moving sources (robot vacuum)
      const g = this.g; if (!g) return;
      for (const s of this.room.sources) if (s.drift && this.on_[s.id]) {
        const db = this.lv[s.id] + s.drift * Math.sin(Date.now() / 1000 * 2 * Math.PI / 18);
        g.srcs[s.id].lv.gain.setTargetAtTime(10 ** ((db - 70) / 20), audio.ctx.currentTime, 0.4);
      }
    }
    _schedule(s, delay) { // one-shot events at random intervals while switched on
      const g = this.g; if (!g || s._pending) return;
      s._pending = true;
      const t = setTimeout(() => {
        s._pending = false; if (!this.g || !this.on_[s.id]) return;
        const b = audio.ctx.createBufferSource(); b.buffer = this._bufs[s.id]; b.connect(this.g.srcs[s.id].lv); b.start();
        this.emit('event', { id: s.id, dur: b.buffer.duration });
        const [a, z] = s.every || [8, 16]; this._schedule(s, b.buffer.duration + a + Math.random() * (z - a));
      }, delay * 1000);
      g.timers.push(t);
    }
    // ----- analysis -----
    // Levels from the signals at each ear (last seconds), verdict from the effective speech-to-noise ratio:
    //   better ear (per band) + binaural interaction bonus, minus informational masking.
    // Listener: normal hearing in 'clean' mode, hearing aid user otherwise (needs about 10 dB better SNR).
    _ear(e, LATE_W) {
      const a = this.g.an[e];
      const U = a.u.blocks.slice(-80), R = a.r.blocks.slice(-80), D = a.d.blocks.slice(-20), Dl = a.d.blocks.slice(-60);
      const noiseOnly = pctl(D.map(b => b.la), 0.5), noiseOnlyLong = pctl(Dl.map(b => b.la), 0.5); // median: a bark is not background
      const Ul = U.map(b => b.la), top = pctl(Ul, 0.95), actI = Ul.map((v, i) => v > top - 20 ? i : -1).filter(i => i >= 0); // active speech
      const mean = arr => dbSum(arr) - 10 * Math.log10(arr.length);
      const on = this.talker.on && actI.length;
      const speechA = on ? mean(actI.map(i => Ul[i])) : null;
      const lateA = on ? mean(actI.map(i => R[i] && R[i].la).filter(v => isFinite(v))) : -Infinity;
      const noiseA = dbSum([noiseOnly, lateA + LATE_W]), noiseLong = dbSum([noiseOnlyLong, lateA + LATE_W]);
      // per band (for the better-ear-per-band glimpse): speech vs noise + weighted late reverb, SII band importance
      let bandSnr = null;
      if (on) {
        const nb = a.u.layout.bands.length;
        bandSnr = [...Array(nb)].map((_, j) => {
          const s = mean(actI.map(i => U[i].bands[j])), n = pctl(Dl.map(b => b.bands[j]), 0.5), l = mean(actI.map(i => R[i] ? R[i].bands[j] : -200));
          return Math.max(-15, Math.min(15, s - dbSum([n, l + LATE_W])));
        });
      }
      return { speechA, noiseA, noiseLong, noiseOnly, lateA, snr: speechA == null ? null : speechA - noiseLong, bandSnr };
    }
    _tick() {
      const g = this.g; if (!g || g.an[0].u.blocks.length < 10 || g.an[1].u.blocks.length < 10) return;
      // late speech reverb (> 50 ms) smears the next sounds and masks while the talker talks. It is speech-like and
      // partly still helps, so it counts less than noise; hearing aid users lose clearly more once RT60 passes about
      // 0.5 s, so the weight grows with the reverberation: -8 dB at 0.4 s or less, -4 dB at 0.8 s or more.
      const LATE_W = -8 + 4 * Math.max(0, Math.min(1, (this.rt - 0.4) / 0.4));
      const E = [this._ear(0, LATE_W), this._ear(1, LATE_W)];
      const hearingAid = this.mode !== 'clean', goal = hearingAid ? 15 : 6;
      // hearing aid user: the ear with more hearing loss gets less out of the same SNR (only the difference counts)
      const P = this.ears.map(pta), pMin = Math.min(...P), pen = P.map(p => hearingAid ? (p - pMin) * BIN.EAR_D : 0);
      const effE = E.map((x, i) => x.snr == null ? null : x.snr - pen[i]);
      const ear = effE[0] == null ? 0 : effE[1] == null ? 0 : effE[1] > effE[0] + 0.3 || (Math.abs(effE[1] - effE[0]) <= 0.3 && this.ear === 1) ? 1 : 0;
      this.ear = ear; const B = E[ear];
      // better ear per band: in some bands the other ear may have the better SNR (noise on both sides)
      let extra = 0;
      if (E[0].bandSnr && E[1].bandSnr) {
        const imp = g.an[0].u.layout.bands.map(b => b.imp), W = imp.reduce((s, v) => s + v, 0);
        const sii = arr => arr.reduce((s, v, j) => s + imp[j] * v, 0) / W;
        const s0 = sii(E[0].bandSnr.map(v => v - pen[0])), s1 = sii(E[1].bandSnr.map(v => v - pen[1])), sb = sii(E[0].bandSnr.map((v, j) => Math.max(v - pen[0], E[1].bandSnr[j] - pen[1])));
        extra = Math.max(0, sb - Math.max(s0, s1));
      }
      // binaural interaction bonus: how far the maskers are from the talker's direction (time differences between
      // the ears), weighted by their power at the listener. Diffuse reverb counts half, sources behind or in front none.
      const on = this.room.sources.filter(s => this.on_[s.id] && !(s.wind && !hearingAid));
      const rtRef = this.room.rtRef || 0.4, revF = (0.5 * this.rt / rtRef) / (0.5 + 0.5 * this.rt / rtRef), tAz = (this.room.talkerAz || 0) * Math.PI / 180;
      let pw = 0, ps = 0;
      for (const s of on) {
        const p = 10 ** ((this.lv[s.id] - (s.event ? 20 : 0)) / 10), sepDir = Math.min(1, Math.abs(Math.sin((s.az || 0) * Math.PI / 180 - tAz)) / 0.7);
        const sep = s.wind ? 0.5 : (1 - revF) * sepDir + revF * 0.5; pw += p; ps += p * sep;
      }
      if (this.talker.on && isFinite(B.lateA)) { const p = 10 ** ((B.lateA + LATE_W) / 10); pw += p; ps += p * 0.5; }
      const asym = Math.abs(P[0] - P[1]), maxBonus = hearingAid ? BIN.aided * Math.max(0, 1 - asym / 40) : BIN.nh;
      const binaural = pw > 0 ? maxBonus * ps / pw : 0;
      const lift = extra + binaural - pen[ear]; // what the fog's goal line moves down by (the fog shows the better ear's raw levels)
      const snr = B.snr == null ? null : B.snr + lift;
      // speech-like maskers (TV talk, radio) cost extra: the brain tries to follow them too
      const informational = on.some(s => s.speechLike) ? 3 : 0;
      const eff = snr == null ? null : snr - informational;
      const steps = hearingAid ? [15, 8, 3] : [6, 0, -5];
      const grade = eff == null ? null : eff >= steps[0] ? 'easy' : eff >= steps[1] ? 'effort' : eff >= steps[2] ? 'hard' : 'vhard';
      // what hurts most: loudest masker at the listener (late speech reverb counts as a source)
      const revDb = 10 * Math.log10(0.5 + 0.5 * this.rt / rtRef);
      // short events (bark, ring) mask far less than their peak level suggests
      const parts = on.map(s => ({ id: s.id, db: this.lv[s.id] + (s.wind ? 0 : revDb) + (s.speechLike ? informational : 0) - (s.event ? 20 : 0) }));
      const dist = this.room.talkerDistance || 1.5, rc = this._rc(2);
      if (this.talker.on && isFinite(B.lateA)) parts.push({ id: 'reverb', db: B.lateA + LATE_W });
      parts.sort((a, b) => b.db - a.db);
      const directA = this.talker.level - 20 * Math.log10(dist) - (this.talker.facing ? 0 : 6);
      const r = n => n == null || !isFinite(n) ? n : Math.round(n * 10) / 10;
      this.result = { speechA: B.speechA, noiseA: B.noiseA, noiseLong: B.noiseLong, noiseOnly: B.noiseOnly, lateA: B.lateA, snr, eff, goal, grade, hearingAid,
        worst: parts[0] && B.speechA != null && parts[0].db > B.speechA + lift - goal ? parts[0].id : null,
        rt: this.rt, criticalDistance: rc, directA, informational,
        ear: ear ? 'R' : 'L', snrEar: { L: r(E[0].snr), R: r(E[1].snr) }, noiseEar: { L: r(E[0].noiseA), R: r(E[1].noiseA) }, earPenalty: { L: r(pen[0]), R: r(pen[1]) },
        betterEarBands: r(extra), binaural: r(binaural), lift: r(lift) };
      this.emit('update', this.result);
    }
  }

  // ---------- saved audiograms (only in this browser) ----------
  const audiograms = {
    list: () => store.get('audiograms', []),
    // hl: left ear (or both), hlR: right ear when it differs (older saved audiograms have no hlR = same in both ears)
    save(name, hl, rule, hlR) {
      name = String(name || '').trim().slice(0, 40); if (!name) return null;
      const all = audiograms.list().filter(a => a.name !== name), clean = h => h.map(v => Math.max(-10, Math.min(120, Math.round(+v || 0))));
      const item = { name, hl: clean(hl), rule: rule || 'dsl', saved: Date.now() };
      if (hlR && !sameEars(item.hl, clean(hlR))) item.hlR = clean(hlR);
      all.push(item); all.sort((x, y) => x.name.localeCompare(y.name)); store.set('audiograms', all); return item;
    },
    remove(name) { store.set('audiograms', audiograms.list().filter(a => a.name !== name)); },
    get: name => audiograms.list().find(a => a.name === name) || null
  };

  // ---------- saved room measurements (only in this browser): rooms -> measurements at positions ----------
  // room: {id, name, type:'class'|'preschool'|'other', note, created, items:[measurement]}
  // measurement: RoomMonitor.snapshot() + {id, pos (position name), stage:'before'|'after', note, profile (name), hl}
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const rooms = {
    list: () => store.get('rooms', []),
    _put(all) { all.sort((a, b) => b.updated - a.updated); store.set('rooms', all); },
    get: id => rooms.list().find(r => r.id === id) || null,
    create(name, type, note) {
      const r = { id: uid(), name: String(name).trim().slice(0, 60) || '?', type: type || 'class', note: note || '', created: Date.now(), updated: Date.now(), items: [] };
      const all = rooms.list(); all.push(r); rooms._put(all); return r;
    },
    update(id, fields) { const all = rooms.list(), r = all.find(x => x.id === id); if (!r) return null; Object.assign(r, fields, { id, updated: Date.now() }); rooms._put(all); return r; },
    remove(id) { store.set('rooms', rooms.list().filter(r => r.id !== id)); },
    add(id, m) { const all = rooms.list(), r = all.find(x => x.id === id); if (!r) return null; const it = Object.assign({ id: uid() }, m); r.items.push(it); r.updated = Date.now(); rooms._put(all); return it; },
    removeItem(id, mid) { const all = rooms.list(), r = all.find(x => x.id === id); if (!r) return; r.items = r.items.filter(m => m.id !== mid); rooms._put(all); },
    // positions used before (for suggestions), most recent first
    positions() { const seen = []; rooms.list().forEach(r => r.items.slice().reverse().forEach(m => { if (m.pos && !seen.includes(m.pos)) seen.push(m.pos); })); return seen; },
    // backup: JSON text of all rooms; import merges by id
    exportJson: () => JSON.stringify({ app: 'hearing-aid-simulator', kind: 'rooms', version: 1, rooms: rooms.list() }, null, 1),
    importJson(text) {
      const d = JSON.parse(text), inc = Array.isArray(d) ? d : d.rooms; if (!Array.isArray(inc)) throw new Error('format');
      const all = rooms.list(); let n = 0;
      for (const r of inc) { if (!r || !r.id || !Array.isArray(r.items)) continue; const i = all.findIndex(x => x.id === r.id); if (i >= 0) all[i] = r; else all.push(r); n++; }
      rooms._put(all); return n;
    }
  };
  // reference values: SS 25268 sound class C for teaching rooms and preschools (approximate, verify against the standard),
  // reverberation time per octave (s), background noise from installations (LAeq, empty room), speech-to-noise target for hearing aid users
  const LIMITS = { rt: { 125: 0.6, 250: 0.5, 500: 0.5, 1000: 0.5, 2000: 0.5, 4000: 0.5 }, noise: 30, snr: 15 };
  root.HearingEngine = { _audio: audio, audiograms, rooms, LIMITS, OCT_F, VERSION, MODES, mic, Emitter, RoomMonitor, LevelMeter, Simulator, RoomScene, makeRoomIR, calibration, resume, sharpStatus, store,
    dsp: { AUD_F, tnAt, hlAt, makeBands, prescribe, wdrcGain, scoreRoom, RoomAnalyzer, makeHearingAid, makeHearingLoss } };
})(typeof window !== 'undefined' ? window : globalThis);
