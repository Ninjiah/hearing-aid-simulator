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
  // runs fn(calibratedBlock) for every mic block; returns a stop() function
  function micTap(stream, size, fn, toOutput) {
    const ctx = audio.ctx, sp = ctx.createScriptProcessor(size, 1, 1);
    let sink = toOutput;
    if (!sink) { sink = ctx.createGain(); sink.gain.value = 0; sink.connect(ctx.destination); }
    sp.onaudioprocess = ev => {
      audio.lastBlock = Date.now();
      const inp = ev.inputBuffer.getChannelData(0), k = 10 ** ((audio.cal - 100) / 20), x = new Float32Array(inp.length);
      for (let i = 0; i < x.length; i++) x[i] = inp[i] * k;
      const out = ev.outputBuffer.getChannelData(0);
      const y = fn(x);
      if (y) for (let i = 0; i < out.length; i++) out[i] = y[i]; else out.fill(0);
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
    constructor(opt = {}) { super(); this.windowSec = opt.windowSec || 30; this.state = 'idle'; this.result = null; this.clapRt = null; }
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
      this.result = null; this.clapRt = null; this._set('live');
      return true;
    }
    _tapOn(stream) {
      const an = this.analyzer, fs = audio.ctx.sampleRate;
      const stopTap = this._tap = micTap(stream, 2048, x => {
        an.push(x);
        const L = this._listen; if (!L) return null;
        if (!L.ha) { L.ha = makeHearingAid(fs, L.hl, { rule: L.rule }); L.hs = makeHearingLoss(fs, L.hl); }
        const y = L.ha.process(x);
        if (L.mode === 'aid') { for (let i = 0; i < y.length; i++) y[i] *= AID_TRIM; return y; } // hearing aid output, level-matched
        return L.hs.process(y); // perceived: hearing aid output through the simulated hearing loss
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
      this._listen = on && this._stop ? { hl: (opt.audiogram || store.get('hl', [40, 45, 50, 55, 60, 65, 70, 70])).slice(), rule: opt.rule || store.get('rule', 'dsl'), mode: opt.mode || store.get('listenMode', 'child') } : null;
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
            if (an.clap && an.clap.ok) { this.clapRt = an.clap.rt; r = { ok: true, rt: an.clap.rt }; }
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
      this.rule = opt.rule || store.get('rule', 'dsl');
      this.mode = 'normal'; this.vol = 0; this.clip = null; this.players = null; this.playing = false; this.live = null; this.checking = null;
    }
    // ----- settings -----
    setAudiogram(hl) { this.hl = hl.slice(); store.set('hl', this.hl); this._changed(); }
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
    _process(x, fs) {
      const N = 512, hop = 128;
      const ha = makeHearingAid(fs, this.hl, { rule: this.rule }), hl1 = makeHearingLoss(fs, this.hl), hl2 = makeHearingLoss(fs, this.hl);
      const pad = new Float32Array(x.length + 2 * N); pad.set(x);
      const haOut = new Float32Array(pad.length), lvIn = [], lvOut = [];
      for (let i = 0; i < pad.length; i += hop) {
        haOut.set(ha.process(pad.subarray(i, i + hop)), i);
        lvIn.push(Float32Array.from(ha.levelsIn)); lvOut.push(Float32Array.from(ha.levelsOut));
      }
      const un = hl1.process(pad), ai = hl2.process(haOut);
      const cut = (a, d) => a.slice(d, d + x.length);
      const out = { normal: x, unaided: cut(un, N), haout: cut(haOut, N), aided: cut(ai, 2 * N) };
      const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) + 1e-12;
      const k = rms(x) / rms(out.haout); out.haout = out.haout.map(v => v * k);
      return { out, lvIn: lvIn.slice(2), lvOut: lvOut.slice(2), hop, fs, layout: ha.layout, presc: ha.presc };
    }
    // ----- playback (all four versions play in sync; setMode crossfades) -----
    play() {
      if (!this.clip) return false;
      ensureCtx(); audio.ctx.resume(); this.setVolume(this.vol);
      if (!this.players) {
        const p = {};
        for (const m of MODES) {
          const b = audio.ctx.createBuffer(1, this.clip.x.length, this.clip.fs); b.copyToChannel(this.clip.res.out[m], 0);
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
        rebuild: () => { live.ha = makeHearingAid(fs, this.hl, { rule: this.rule }); live.u = makeHearingLoss(fs, this.hl); live.a = makeHearingLoss(fs, this.hl); }
      };
      live.rebuild();
      const stopTap = micTap(stream, 1024, x => {
        an.push(x);
        const h = live.ha.process(x), un = live.u.process(x), ai = live.a.process(h);
        let si = 0, sh = 0; for (let i = 0; i < x.length; i++) { si += x[i] * x[i]; sh += h[i] * h[i]; }
        inRms = 0.95 * inRms + 0.05 * si / x.length; haRms = 0.95 * haRms + 0.05 * sh / x.length;
        if (!live.monitor) return null;
        const sel = { normal: x, unaided: un, aided: ai, haout: h }[this.mode], norm = this.mode === 'haout' ? Math.sqrt(inRms / haRms) : 1;
        return norm === 1 ? sel : sel.map(v => v * norm);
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

  // ---------- saved audiograms (only in this browser) ----------
  const audiograms = {
    list: () => store.get('audiograms', []),
    save(name, hl, rule) {
      name = String(name || '').trim().slice(0, 40); if (!name) return null;
      const all = audiograms.list().filter(a => a.name !== name);
      const item = { name, hl: hl.map(v => Math.max(-10, Math.min(120, Math.round(+v || 0)))), rule: rule || 'dsl', saved: Date.now() };
      all.push(item); all.sort((x, y) => x.name.localeCompare(y.name)); store.set('audiograms', all); return item;
    },
    remove(name) { store.set('audiograms', audiograms.list().filter(a => a.name !== name)); },
    get: name => audiograms.list().find(a => a.name === name) || null
  };

  root.HearingEngine = { _audio: audio, audiograms, VERSION, MODES, mic, Emitter, RoomMonitor, LevelMeter, Simulator, calibration, resume, sharpStatus, store,
    dsp: { AUD_F, tnAt, hlAt, makeBands, prescribe, wdrcGain, scoreRoom, RoomAnalyzer, makeHearingAid, makeHearingLoss } };
})(typeof window !== 'undefined' ? window : globalThis);
