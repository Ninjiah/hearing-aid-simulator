/* Main interface: three tabs (Ljudmiljö room screen, Lyssningsexempel, Inställningar) + calibration page.
   Only presentation lives here; all audio work is in engine/engine.js (HearingEngine). */
{
const $ = id => document.getElementById(id);
const E = HearingEngine, { AUD_F, tnAt, hlAt } = E.dsp;
const L = Lang(), t = L.t, num = L.num;
const sim = new E.Simulator(), room = new E.RoomMonitor();

document.querySelectorAll('.lang button').forEach(b => b.onclick = () => L.set(b.dataset.lang));
L.onChange(() => { document.title = t('title'); document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === L.code)); });

const PRESETS = [[40, 45, 50, 55, 60, 65, 70, 70], [15, 20, 25, 35, 40, 45, 50, 55], [45, 50, 60, 70, 75, 80, 85, 85], [70, 75, 80, 80, 85, 85, 90, 90], [10, 10, 15, 40, 60, 70, 75, 75], [20, 35, 50, 55, 50, 40, 30, 25], [5, 5, 5, 5, 5, 5, 5, 5]];

// ================= LISTENING EXAMPLES TAB =================
// ----- audiogram (the child's hearing): drag the rings, blue shows the sound right now -----
const ag = $('ag'), YMIN = -10, YMAX = 120;
let geo = null, drag = -1, viz = null;
const lx = f => { const a = Math.log(200), b = Math.log(10000); return geo.l + (Math.log(f) - a) / (b - a) * (geo.w - geo.l - geo.r); };
const ly = d => geo.t + (d - YMIN) / (YMAX - YMIN) * (geo.h - geo.t - geo.b);
function drawAg() {
  const W = ag.clientWidth, H = ag.clientHeight; if (!W) return;
  const narrow = W < 520, hl = sim.hl;
  geo = { w: W, h: H, l: narrow ? 34 : 46, r: 12, t: 26, b: 12 };
  let s = '';
  for (let d = 0; d <= 120; d += narrow ? 20 : 10) s += `<line x1="${geo.l}" x2="${W - geo.r}" y1="${ly(d)}" y2="${ly(d)}" stroke="var(--line)"/><text x="${geo.l - 6}" y="${ly(d) + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${d}</text>`;
  for (const [f, tx] of [[250, '250'], [500, '500'], [1000, '1k'], [2000, '2k'], [4000, '4k'], [8000, '8k']]) s += `<line x1="${lx(f)}" x2="${lx(f)}" y1="${geo.t}" y2="${H - geo.b}" stroke="var(--line)"/><text x="${lx(f)}" y="16" text-anchor="middle" font-size="12" fill="var(--mute)">${tx}${f === 250 && !narrow ? ' Hz' : ''}</text>`;
  s += `<rect x="${geo.l}" y="${ly(-10)}" width="${W - geo.l - geo.r}" height="${ly(20) - ly(-10)}" fill="var(--mute)" opacity=".12"/>`;
  s += `<text x="${W - geo.r - 6}" y="${ly(18)}" text-anchor="end" font-size="12" fill="var(--mute)">${t('agNormal')}</text>`;
  if (!narrow) s += `<text x="${geo.l + 6}" y="${H - geo.b - 8}" font-size="12" fill="var(--mute)">${t('agAxis')}</text>`;
  s += `<g id="vz"></g><polyline points="${AUD_F.map((f, i) => `${lx(f)},${ly(hl[i])}`).join(' ')}" fill="none" stroke="var(--red)" stroke-width="2.5"/>`;
  AUD_F.forEach((f, i) => s += `<circle data-i="${i}" cx="${lx(f)}" cy="${ly(hl[i])}" r="${narrow ? 10 : 9}" fill="var(--bg)" stroke="var(--red)" stroke-width="3" style="cursor:ns-resize" tabindex="0" role="slider" aria-label="${f} Hz" aria-valuenow="${hl[i]}" aria-valuemin="-10" aria-valuemax="120"/>`);
  ag.innerHTML = s;
  ag.innerHTML = s;
}
const agRO = new ResizeObserver(drawAg); agRO.observe(ag);
function setHl(i, v) { const hl = sim.hl.slice(); hl[i] = Math.max(-10, Math.min(120, Math.round(v / 5) * 5)); sim.setAudiogram(hl); setProfile(null); drawAg(); }
ag.addEventListener('pointerdown', e => { const c = e.target.closest('circle'); if (!c) return; drag = +c.dataset.i; ag.setPointerCapture(e.pointerId); e.preventDefault(); });
ag.addEventListener('pointermove', e => { if (drag < 0) return; const r = ag.getBoundingClientRect(); setHl(drag, YMIN + (e.clientY - r.top - geo.t) / (geo.h - geo.t - geo.b) * (YMAX - YMIN)); });
ag.addEventListener('pointerup', () => drag = -1); ag.addEventListener('pointercancel', () => drag = -1);
ag.addEventListener('keydown', e => { const c = e.target.closest('circle'); if (!c) return; const i = +c.dataset.i; if (e.key === 'ArrowDown') { setHl(i, sim.hl[i] + 5); e.preventDefault(); } if (e.key === 'ArrowUp') { setHl(i, sim.hl[i] - 5); e.preventDefault(); } ag.querySelector(`circle[data-i="${i}"]`).focus(); });
const esc = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
L.onChange(drawAg);
// hearing aid setting (child / adult prescription)
const renderRule = () => $('rule').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.rule === sim.rule));
$('rule').querySelectorAll('button').forEach(b => b.onclick = () => { sim.setRule(b.dataset.rule); renderRule(); });
renderRule();

function drawViz(cur) {
  const g = ag.querySelector('#vz'); if (!g || !geo) return;
  if (!cur) { g.innerHTML = ''; return; }
  let pts = [], dots = '';
  cur.layout.bands.forEach((b, j) => {
    if (b.fc < 200 || b.fc > 9000) return;
    const f = Math.min(b.fc, 8000), hlv = cur.levels[j] - tnAt(f) - 10 * Math.log10(Math.max(1, (b.hi - b.lo) / (24.7 * (4.37 * f / 1000 + 1))));
    const d = Math.max(YMIN, Math.min(YMAX, hlv)), heard = d >= hlAt(sim.hl, f);
    pts.push(`${lx(f)},${ly(d)}`); dots += `<circle cx="${lx(f)}" cy="${ly(d)}" r="5" fill="var(--blue)" opacity="${heard ? 1 : .3}"/>`;
  });
  g.innerHTML = `<polyline points="${pts.join(' ')}" fill="none" stroke="var(--blue)" stroke-width="2" opacity=".8"/>` + dots;
}
function loopViz() {
  cancelAnimationFrame(viz);
  const tick = () => { const cur = sim.currentLevels(); drawViz(cur); if (cur) viz = requestAnimationFrame(tick); };
  tick();
}

// ----- status line (engine sends keys; text is chosen here) -----
const srcLabel = s => !s ? '' : s.kind === 'scene' ? (SCENES[s.id].name[L.code] || SCENES[s.id].name.en) : s.kind === 'file' ? s.name + (s.truncated ? t('first60') : '') : '';
let lastStatus = null;
function showStatus(st) { lastStatus = st; if (!st) return; const v = Object.assign({}, st.vars); if (v.source) v.l = srcLabel(v.source); $('status').textContent = t(st.key, v); }
sim.on('status', showStatus); L.onChange(() => showStatus(lastStatus));

// ----- listen panel -----
let srcTab = 'scene';
const setPlayLabel = () => $('play').textContent = t(sim.playing ? 'stop' : 'play');
sim.on('playing', e => { setPlayLabel(); if (e.playing) loopViz(); }); L.onChange(setPlayLabel);
$('play').onclick = () => { if (sim.playing) sim.stop(); else if (sim.clip) sim.play(); else showStatus({ key: 'stChoose' }); };
$('vol').oninput = () => sim.setVolume(+$('vol').value);
document.querySelectorAll('.modes button').forEach(b => b.onclick = () => { sim.setMode(b.dataset.mode); document.querySelectorAll('.modes button').forEach(x => x.classList.toggle('on', x === b)); });
document.querySelectorAll('#t-sim .seg button').forEach(b => b.onclick = () => {
  srcTab = b.dataset.src;
  document.querySelectorAll('#t-sim .seg button').forEach(x => x.classList.toggle('on', x === b));
  for (const k of ['scene', 'file']) $('p-' + k).classList.toggle('hide', k !== srcTab);
});
let selScene = null;
function fillScenes() {
  $('p-scene').innerHTML = SCENES.map((s, i) => `<button data-i="${i}" class="${selScene === i ? 'on' : ''}"><b>${s.name[L.code] || s.name.en}</b><br><span class="small">${s.desc[L.code] || s.desc.en}</span></button>`).join('');
  $('p-scene').querySelectorAll('button').forEach(b => b.onclick = async () => {
    selScene = +b.dataset.i; $('p-scene').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    await E.resume(); await sim.loadScene(SCENES[selScene], selScene); sim.play();
  });
}
L.onChange(fillScenes);
$('file').onchange = e => { const f = e.target.files[0]; if (f) { selScene = null; sim.loadFile(f, +$('flevel').value); } };
$('flevel').onchange = () => { const f = $('file').files[0]; if (f) sim.loadFile(f, +$('flevel').value); };
let lastFit = null;
function fitTable(rows) {
  lastFit = rows;
  $('fitTab').innerHTML = `<thead><tr><th>${t('thBand')}</th><th>${t('thLoss')}</th><th>${t('thSoft')}</th><th>${t('thAvg')}</th><th>${t('thLoud')}</th><th>${t('thCr')}</th><th>${t('thMpo')}</th></tr></thead><tbody>` +
    rows.map(r => `<tr><td>${r.fc >= 1000 ? num(r.fc / 1000, 1) + ' kHz' : Math.round(r.fc) + ' Hz'}</td><td>${r.loss}</td><td>${r.soft}</td><td>${r.avg}</td><td>${r.loud}</td><td>${num(r.cr, 1)}:1</td><td>${r.mpo}</td></tr>`).join('') + '</tbody>';
}
sim.on('fitting', e => fitTable(e.rows)); L.onChange(() => fitTable(lastFit || sim.fitting()));

// ================= ROOM TAB =================
// note: a short message shown in place of the tip for a few seconds (clap result, headphones, row explanation)
let note = null, noteT = null, mleft = 0;
const noteOr = def => room.measuring && mleft ? t(room.measuring + 'Now', { n: mleft }) : note ? t(note, { p: profileName() }) : def;
function showNote(key, ms = 6000) { note = key; clearTimeout(noteT); renderRoom(); if (ms) noteT = setTimeout(() => { note = null; renderRoom(); }, ms); }
const DOTS = { good: '#fff', ok: '#ffd27a', bad: '#ff9aa8' };
function setFact(id, v, val, forced) {
  const el = $(id), lvl = v == null ? null : v >= 80 ? 'good' : v >= 50 ? 'ok' : 'bad';
  const st = forced || (lvl == null ? 'stNone' : { good: 'stGood', ok: 'stOk', bad: 'stBad' }[lvl]);
  const d = el.querySelector('.dot'); d.style.background = lvl ? DOTS[lvl] : ''; d.style.color = lvl ? '#121821' : '';
  el.querySelector('.st').textContent = t(st); el.querySelector('.vl').textContent = val;
}
const SHARP_ST = { none: 'stNoneSharp', once: 'stOnce', sometimes: 'stSometimes', recurring: 'stRecurring' };
function setBg(cls) { document.body.classList.remove('good', 'ok', 'bad'); if (cls && document.body.classList.contains('envmode')) document.body.classList.add(cls); }
const VCOL = { good: '#fff', ok: '#ffd27a', bad: '#ff9aa8' };
const vlvl = x => x == null ? null : x >= 80 ? 'good' : x >= 50 ? 'ok' : 'bad';
// ----- fog view: background and speech rows + the canvas animation -----
function renderViz(show, r) {
  const el = $('viz'); el.classList.toggle('hide', !show); if (!show && !r) return;
  const p = r ? r.parts : {}, nz = r ? r.values.noiseA : null, snr = r ? r.values.snr : null;
  setFact('fNoise', r ? p.noise : null, nz == null ? '' : `${Math.round(nz)} dB(A)`);
  const fs = $('fSnr'), ok = snr != null && snr >= 15, lv = vlvl(p.snr);
  fs.querySelector('.dot').style.background = lv ? VCOL[lv] : ''; fs.querySelector('.dot').style.color = lv ? '#121821' : '';
  fs.querySelector('.st').innerHTML = snr == null ? `<span class="sw">${t(r ? 'vWait' : 'stNone')}</span>` :
    `${snr > 0 ? '+' : ''}${Math.round(snr)} dB<svg class="arr ${ok ? 'up' : 'down'}" viewBox="0 0 16 16" aria-hidden="true"><path d="${ok ? 'M8 2l6 8H10v4H6v-4H2z' : 'M8 14l6-8H10V2H6v4H2z'}"/></svg><span class="of">/ 15</span>`;
  fs.querySelector('.vl').textContent = '';
  fs.setAttribute('aria-label', snr == null ? t('vSpeech') : t('vStick', { n: Math.round(snr) }));
  fog.target = nz; if (show) fogStart();
  el.setAttribute('aria-label', `${t('vNoise')} ${nz == null ? '–' : Math.round(nz)} dB(A), ${t('vSpeech')} ${snr == null ? '–' : Math.round(snr)} dB`);
}
// ----- C: fog animation on a canvas, 60 fps, fed straight from the analyzer's 100 ms blocks -----
const fog = { raf: 0, pos: null, last: 0, lvl: null, hy: null, target: null };
function fogStart() { if (!fog.raf) fog.raf = requestAnimationFrame(fogDraw); }
function fogDraw(now) {
  fog.raf = 0;
  const cv = $('fogCv'), an = room.analyzer;
  if (!cv || !cv.isConnected || !room.running || !an) { fog.pos = null; fog.hy = null; return; }
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) { fog.raf = requestAnimationFrame(fogDraw); return; }
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
  const B = an.blocks, cnt = an.blockCount, dt = fog.last ? Math.min(100, now - fog.last) : 16; fog.last = now;
  // smooth clock in blocks: runs at real time, gently pulled toward the data, never ahead of it
  if (fog.pos == null) fog.pos = cnt; fog.pos += dt / 100; fog.pos += (cnt - 0.6 - fog.pos) * 0.04; if (fog.pos > cnt) fog.pos = cnt;
  // fog level = background noise (eased); before the first result, a low percentile of recent blocks
  let tgt = fog.target; if (tgt == null && B.length > 10) { const s = B.slice(-50).map(b => b.la).sort((a, b) => a - b); tgt = s[Math.floor(s.length * 0.2)]; }
  if (tgt != null) fog.lvl = fog.lvl == null ? tgt : fog.lvl + (tgt - fog.lvl) * 0.04;
  // vertical scale follows the room: goal line (noise + 15) about a quarter from the top, fog in the lower third
  const lvl = fog.lvl == null ? 45 : fog.lvl, lo = lvl - 12, hi = lvl + 24;
  const navB = document.querySelector('.topbar').getBoundingClientRect().bottom - cv.getBoundingClientRect().top;
  const top = Math.max(10, navB + 10), bot = 4, Y = d => top + (hi - d) / (hi - lo) * (h - top - bot);
  const md = document.querySelector('#viz .micdot'); if (md) md.style.top = Math.max(8, navB + 8) + 'px';
  // speech "snake": one point per 100 ms block, pen fixed 2/3 from the left, history scrolls left
  const head = w * 2 / 3, ppb = Math.max(2.5, head / 90), n = Math.ceil(head / ppb) + 2;
  const pts = [];
  for (let g = Math.floor(fog.pos) - n; g < cnt; g++) {
    const li = B.length - 1 - (cnt - 1 - g); if (li < 1 || li >= B.length) continue;
    const at = k => B[Math.max(0, Math.min(B.length - 1, li + k))].la, v = (at(-2) + 2 * at(-1) + 3 * at(0) + 2 * at(1) + at(2)) / 9; // smoothing
    const x = head - (fog.pos - g) * ppb; if (x > head) continue; pts.push([x, Y(v)]);
  }
  if (pts.length > 1) {
    fog.hy = fog.hy == null ? pts[pts.length - 1][1] : fog.hy + (pts[pts.length - 1][1] - fog.hy) * 0.3; pts.push([head, fog.hy]);
    c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length - 1; k++) { const mx = (pts[k][0] + pts[k + 1][0]) / 2, my = (pts[k][1] + pts[k + 1][1]) / 2; c.quadraticCurveTo(pts[k][0], pts[k][1], mx, my); }
    c.lineTo(head, fog.hy);
    c.strokeStyle = '#fff'; c.lineWidth = 4; c.lineJoin = 'round'; c.lineCap = 'round'; c.shadowColor = 'rgba(255,255,255,.55)'; c.shadowBlur = 10; c.stroke(); c.shadowBlur = 0;
    c.beginPath(); c.arc(head, fog.hy, 6, 0, 2 * Math.PI); c.fillStyle = '#fff'; c.fill();
  }
  if (fog.lvl != null) {
    const fy = Y(fog.lvl), wave = (x, a, p) => fy + a * Math.sin(x / 38 + now / 700 + p) + a * 0.6 * Math.sin(x / 15 - now / 430 + p);
    for (const [a, p, al] of [[5, 2, 0.28], [4, 0, 0.7]]) {
      c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, wave(x, a, p) - (al < 0.5 ? 6 : 0)); c.lineTo(w, h); c.closePath();
      c.fillStyle = `rgba(255,255,255,${al})`; c.fill();
    }
    const font = getComputedStyle(document.body).fontFamily;
    if (h - fy > 34) { c.fillStyle = 'rgba(18,24,33,.7)'; c.font = `800 15px ${font}`; c.textAlign = 'center'; c.fillText(`${t('vNoise')} ${Math.round(fog.lvl)} dB(A)`, w / 2, Math.min(h - 12, fy + 30)); }
    const gy = Y(fog.lvl + 15);
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2; c.setLineDash([7, 6]); c.beginPath(); c.moveTo(0, gy); c.lineTo(w, gy); c.stroke(); c.setLineDash([]);
    c.font = `700 12px ${font}`; const lw = c.measureText(t('vFogGoal')).width + 14;
    c.fillStyle = 'rgba(0,0,0,.38)'; c.beginPath(); c.roundRect ? c.roundRect(w - 10 - lw, gy - 22, lw, 18, 9) : c.rect(w - 10 - lw, gy - 22, lw, 18); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'right'; c.fillText(t('vFogGoal'), w - 17, gy - 9);
  }
  fog.raf = requestAnimationFrame(fogDraw);
}
$('viz').onclick = () => showNote('exC', 9000);
$('viz').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('viz').click(); } };

// verdict: icon + headline, so the result never depends on colour alone
const VICON = { good: '✓', ok: '!', bad: '!!' };
function renderRoom() {
  const on = room.running, r = room.result;
  $('eStart').textContent = t(on ? 'stop' : 'start'); $('eStart').classList.toggle('stop', on);
  $('rPulse').classList.toggle('on', on);
  const live = on && !['blocked', 'muted', 'stalled'].includes(room.state);
  document.body.classList.toggle('live', live); $('eListen').setAttribute('aria-pressed', room.listening);
  $('lMode').classList.toggle('hide', !room.listening); $('lMode').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === room.listenMode));
  $('rFacts').classList.toggle('hide', !on && !r); $('mSteps').classList.toggle('hide', !live);
  // measure steps: Tyst → Prata → Klappa; the next one not yet measured blinks, measured ones get a tick
  const mi = room.measuring, done = { eQuiet: room.measured('quiet'), eTalk: room.measured('talk'), eClap: !!r && r.values.rtSource === 'clap' };
  const next = on && !mi ? ['eQuiet', 'eTalk', 'eClap'].find(id => !done[id]) : null;
  ['eQuiet', 'eTalk', 'eClap'].forEach((id, k) => {
    const b = $(id); b.classList.toggle('ping', id === next); b.classList.toggle('done', !!done[id]);
    b.disabled = !on || (!!mi && id !== 'e' + mi[0].toUpperCase() + mi.slice(1));
    b.querySelector('i').textContent = done[id] && !(mi && id === 'e' + mi[0].toUpperCase() + mi.slice(1)) ? '✓' : k + 1;
  });
  $('eQuiet').querySelector('span').textContent = mi === 'quiet' && mleft ? mleft + ' s' : t('quietBtn');
  $('eTalk').querySelector('span').textContent = mi === 'talk' && mleft ? mleft + ' s' : t('talkBtn');
  const head = $('rHead'), sub = $('rSub'), icon = $('rIcon');
  const verdict = lvl => { icon.classList.toggle('hide', !lvl); if (lvl) { icon.textContent = VICON[lvl]; icon.dataset.l = lvl; } };
  if (room.state === 'blocked' || room.state === 'muted' || room.state === 'stalled') {
    const k = { blocked: ['micBlocked', 'micBlockedSub'], muted: ['muted', 'mutedSub'], stalled: ['stalledH', 'stalledSub'] }[room.state];
    head.textContent = t(k[0]); sub.textContent = t(k[1]); verdict(null); renderViz(false); return setBg(null);
  }
  if (!r) {
    head.textContent = t(on ? 'listening' : 'idleHead'); sub.textContent = on ? noteOr(t('listeningSub')) : note ? t(note) : t('idleSub'); verdict(null); setBg(null); renderViz(on, null);
    ['fSharp', 'fRt'].forEach(id => setFact(id, null, '', '')); return;
  }
  const lvl = r.score >= 80 ? 'good' : r.score >= 60 ? 'ok' : 'bad';
  setBg(lvl); verdict(lvl);
  head.textContent = t({ good: 'hGood', noise: 'hNoise', snr: 'hSnr', rt: 'hRt', sharp: 'hSharp', wait: 'hWait' }[r.headline]);
  sub.textContent = noteOr(t('s_' + (r.headline === 'good' ? 'allGood' : r.tips[0])));
  const v = r.values, p = r.parts, sh = r.sharp;
  renderViz(on, r);
  setFact('fSharp', sh.status === 'recurring' ? 20 : sh.status === 'sometimes' ? 60 : 100, sh.total ? t('countN', { n: sh.total }) : '', SHARP_ST[sh.status]);
  setFact('fRt', v.rt == null ? null : p.rt, v.rt == null ? '' : `${num(v.rt, 1)} s${v.rtSource === 'blind' ? '?' : ''}`);
}
room.on('state', () => { if (!room.running) { note = null; clearTimeout(noteT); } renderRoom(); });
room.on('update', () => { if (note !== 'clapNow') renderRoom(); }); L.onChange(renderRoom);
room.on('sharp', () => { const el = $('fSharp'); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 700); });
let afterIntro = null;
async function startRoom() {
  if (!(await room.start())) return false;
  if (E.mic.bluetoothInput) showNote('micBt', 8000);
  return true;
}
// first Start (or first Live lyssna) shows the intro, then runs
function withIntro(f) { if (!E.store.get('introSeen', false)) { afterIntro = f; openIntro(); } else f(); }
$('eStart').onclick = () => { if (room.running) return room.stop(); withIntro(startRoom); };
room.on('measure', e => {
  if (e.done) { mleft = 0; showNote(e.ok ? e.phase + 'Ok' : null, e.ok ? 4000 : 0); renderRoom(); return; }
  mleft = e.left; note = null; renderRoom();
});
for (const [id, ph] of [['eQuiet', 'quiet'], ['eTalk', 'talk']]) $(id).onclick = e => { e.stopPropagation(); if (room.measuring === ph) return; room.measure(ph); };
function toggleListen() {
  const on = room.setListen(!room.listening, { audiogram: sim.hl, rule: sim.rule });
  const bt = E.mic.bluetoothPresent || E.mic.bluetoothInput;
  showNote(on ? (bt ? 'listenOnBt' : 'listenOn') : 'listenOff', bt ? 8000 : 5000);
}
// Live lyssna works from the idle screen too: it starts the measurement first
$('eListen').onclick = () => { if (room.running) return toggleListen(); withIntro(async () => { if (await startRoom()) toggleListen(); }); };
room.on('listen', renderRoom);
$('lMode').querySelectorAll('button').forEach(b => b.onclick = () => { const m = room.setListenMode(b.dataset.m); showNote(m === 'aid' ? 'lmAidOn' : 'lmChildOn', 6000); });
$('eClap').onclick = async e => {
  e.stopPropagation();
  $('eClap').disabled = true; showNote('clapNow', 0);
  const r = await room.clap();
  showNote(r.ok ? 'clapOk' : r.why === 'notRunning' ? null : r.why, 5000);
};
// tap a row: one-sentence explanation
const EX = { fNoise: 'ex_noise', fSnr: 'ex_snr', fSharp: 'ex_sharp', fRt: 'ex_rt' };
for (const id in EX) { const el = $(id); el.onclick = () => showNote(EX[id], 7000); el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showNote(EX[id], 7000); } }; }

// first-time intro (three cards), "?" reopens it
const cards = $('icards'), nCards = 3;
const cardIdx = () => Math.round(cards.scrollLeft / Math.max(1, cards.clientWidth));
function introUi() { const i = cardIdx(); $('idots').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i)); $('iNext').textContent = t(i >= nCards - 1 ? 'introDone' : 'introNext'); }
function openIntro() { $('intro').classList.remove('hide'); cards.scrollLeft = 0; introUi(); $('iNext').focus(); }
function closeIntro() { $('intro').classList.add('hide'); E.store.set('introSeen', true); const f = afterIntro; afterIntro = null; if (f) f(); }
cards.addEventListener('scroll', () => requestAnimationFrame(introUi));
$('iNext').onclick = () => { const i = cardIdx(); if (i >= nCards - 1) closeIntro(); else cards.scrollTo({ left: (i + 1) * cards.clientWidth, behavior: 'smooth' }); };
$('iSkip').onclick = closeIntro;
$('helpBtn').onclick = openIntro;
$('intro').addEventListener('keydown', e => { if (e.key === 'Escape') closeIntro(); if (e.key === 'ArrowRight') $('iNext').click(); if (e.key === 'ArrowLeft') cards.scrollTo({ left: Math.max(0, cardIdx() - 1) * cards.clientWidth, behavior: 'smooth' }); });
L.onChange(introUi);

// ================= HEARING PROFILE (shared by both tabs) =================
// stored as 'profile': 's:<saved name>' | 'p:<preset index>' | null (own/edited audiogram); the audiogram itself is sim.hl
function setProfile(id) { E.store.set('profile', id); renderProfile(); }
function degree(hl) { const i = f => hl[AUD_F.indexOf(f)], pta = (i(500) + i(1000) + i(2000) + i(4000)) / 4; return [20, 35, 50, 65, 80, 95].filter(x => pta >= x).length; }
function profileName() {
  const id = E.store.get('profile', 'p:0');
  if (id && id.startsWith('s:') && E.audiograms.get(id.slice(2))) return id.slice(2);
  if (id && id.startsWith('p:') && PRESETS[+id.slice(2)] && PRESETS[+id.slice(2)].join() === sim.hl.join()) return t('ps' + id.slice(2));
  return t('profCustom');
}
// every chip shows the same name as the list in the sheet; the degree is a smaller second part
function renderProfile() {
  const n = profileName(), id = E.store.get('profile', 'p:0'), dg = t('dg' + degree(sim.hl));
  document.querySelectorAll('.pchip').forEach(c => { c.querySelector('.plbl').innerHTML = `${esc(n)} <small>· ${esc(dg)}</small>`; c.setAttribute('aria-label', t('profChipAria', { p: n + ', ' + dg })); });
  if ($('prof').classList.contains('hide')) return;
  const saved = E.audiograms.list();
  $('profSavedH').classList.toggle('hide', !saved.length);
  $('profSaved').innerHTML = saved.map(a => `<div class="prow"><button data-id="s:${esc(a.name)}" aria-current="${id === 's:' + a.name}">${esc(a.name)}<small>${t('dg' + degree(a.hl))}</small></button><button class="pdel" data-del="${esc(a.name)}" aria-label="${esc(t('agDel'))} ${esc(a.name)}">✕</button></div>`).join('');
  $('profPresets').innerHTML = PRESETS.map((p, i) => `<button data-id="p:${i}" aria-current="${id === 'p:' + i && p.join() === sim.hl.join()}">${t('ps' + i)}<small>${t('dg' + degree(p))}</small></button>`).join('');
}
function useProfile(id) {
  if (id.startsWith('s:')) { const a = E.audiograms.get(id.slice(2)); if (!a) return; sim.setAudiogram(a.hl); if (a.rule) { sim.setRule(a.rule); renderRule(); } }
  else sim.setAudiogram(PRESETS[+id.slice(2)]);
  setProfile(id); drawAg();
  if (room.listening) room.setListen(true, { audiogram: sim.hl, rule: sim.rule, mode: room.listenMode }); // hear the new profile right away
}
let profOpener = null;
function openProf(e) {
  profOpener = e && e.currentTarget;
  $('prof').classList.remove('hide'); $('profNew').open = false; $('profMsg').textContent = '';
  $('profGrid').innerHTML = AUD_F.map((f, i) => `<label>${f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz'}<input type="number" inputmode="numeric" min="-10" max="120" step="5" data-i="${i}" value="${sim.hl[i]}" aria-label="${f} Hz dB HL"></label>`).join('');
  renderProfile(); $('profClose').focus();
}
function closeProf() { $('prof').classList.add('hide'); if (profOpener) profOpener.focus(); }
document.querySelectorAll('.pchip').forEach(c => c.onclick = openProf); $('profClose').onclick = closeProf;
$('prof').addEventListener('click', e => {
  if (e.target === $('prof')) return closeProf();
  const d = e.target.closest('.pdel'); if (d) { const n = d.dataset.del; E.audiograms.remove(n); if (E.store.get('profile') === 's:' + n) setProfile(null); renderProfile(); $('profMsg').textContent = t('agDeleted', { n }); return; }
  const b = e.target.closest('.plist button'); if (b) { useProfile(b.dataset.id); closeProf(); if (document.body.classList.contains('envmode')) showNote('profUsing', 4000); }
});
$('prof').addEventListener('keydown', e => { if (e.key === 'Escape') closeProf(); });
$('profSaveBtn').onclick = () => {
  const name = $('profName').value.trim(); if (!name) { $('profMsg').textContent = t('agNeedName'); $('profName').focus(); return; }
  const hl = [...$('profGrid').querySelectorAll('input')].map(inp => Math.max(-10, Math.min(120, Math.round(+inp.value || 0))));
  const it = E.audiograms.save(name, hl, sim.rule); useProfile('s:' + it.name); closeProf(); if (document.body.classList.contains('envmode')) showNote('profUsing', 4000);
};
L.onChange(renderProfile);

// ================= CALIBRATION PAGE =================
const meter = new E.LevelMeter({ avgSec: 2 });
let calOrig = null, calMsg = null;
function calRender() {
  const at = E.calibration.savedAt, off = E.calibration.offset, sgn = v => (v > 0 ? '+' : '') + num(v, 1);
  const st = $('cStatus'); st.className = 'calstatus ' + (at ? 'ok' : 'no');
  st.textContent = at ? t('calYes', { d: new Date(at).toLocaleDateString(L.code === 'sv' ? 'sv-SE' : 'en-GB'), v: sgn(off) }) : t('calNo');
  $('cStart').textContent = t(meter.running ? 'calStop' : 'calStart');
  const la = meter.running ? meter.level() : null;
  $('cLevel').textContent = la == null ? '–' : num(la, 1);
  $('cInfo').textContent = calMsg ? t(calMsg) : meter.running && la != null && la < 50 ? t('calQuiet') : t('calOffsetNow', { v: sgn(off) });
}
function calNudge(d) { if (!meter.running) { calMsg = 'calNeedRun'; return calRender(); } calMsg = null; E.calibration.set(Math.round((E.calibration.get() + d) * 10) / 10); meter.analyzer.blocks.length = 0; calRender(); }
$('cMinus').onclick = () => calNudge(-0.5); $('cPlus').onclick = () => calNudge(0.5);
$('cStart').onclick = async () => { calMsg = null; if (meter.running) meter.stop(); else if (!(await meter.start())) calMsg = 'calBlocked'; calRender(); };
$('cMatch').onclick = () => {
  const v = +String($('cRef').value).replace(',', '.'), la = meter.running ? meter.level(3) : null;
  if (!v || la == null) { calMsg = 'calNeedRun'; return calRender(); }
  calNudge(v - la);
};
$('cSave').onclick = () => { E.calibration.markSaved(); calOrig = E.calibration.get(); calMsg = 'calSavedMsg'; calRender(); setCalStatus(); };
$('cReset').onclick = () => { E.calibration.reset(); calOrig = E.calibration.get(); if (meter.analyzer) meter.analyzer.blocks.length = 0; calMsg = 'calResetMsg'; calRender(); setCalStatus(); };
meter.on('level', calRender); L.onChange(calRender);
function setCalStatus() {
  const at = E.calibration.savedAt, off = E.calibration.offset, st = $('sCal');
  st.className = 'calstatus ' + (at ? 'ok' : 'no');
  st.textContent = at ? t('calYes', { d: new Date(at).toLocaleDateString(L.code === 'sv' ? 'sv-SE' : 'en-GB'), v: (off > 0 ? '+' : '') + num(off, 1) }) : t('calNo');
}
L.onChange(setCalStatus);

// ================= TABS =================
// #environment (default), #examples (old #simulate), #settings, #calibrate (opened from settings)
const VIEWS = { environment: 't-env', examples: 't-sim', settings: 't-set', calibrate: 't-cal' };
function view() { const h = location.hash.slice(1); return h === 'simulate' ? 'examples' : VIEWS[h] ? h : 'environment'; }
function showTab() {
  const v = view();
  document.documentElement.style.setProperty('--navh', document.querySelector('.topbar').offsetHeight + 'px');
  renderProfile();
  for (const k in VIEWS) $(VIEWS[k]).classList.toggle('hide', k !== v);
  const cur = v === 'calibrate' ? 'settings' : v;
  [['environment', 'tab-env'], ['examples', 'tab-sim'], ['settings', 'tab-set']].forEach(([k, id]) => k === cur ? $(id).setAttribute('aria-current', 'page') : $(id).removeAttribute('aria-current'));
  if (v !== 'calibrate') {
    if (meter.running) meter.stop();
    if (calOrig != null && E.calibration.get() !== calOrig) E.calibration.set(calOrig); // left without saving: undo nudges
    calOrig = null;
  }
  const env = v === 'environment';
  document.body.classList.toggle('envmode', env);
  if (env) { sim.stop(); renderRoom(); return; }
  setBg(null); room.stop();
  if (v === 'examples') drawAg(); else sim.stop();
  if (v === 'settings') setCalStatus();
  if (v === 'calibrate') { if (calOrig == null) calOrig = E.calibration.get(); calMsg = null; calRender(); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', showTab);
window.addEventListener('resize', () => document.documentElement.style.setProperty('--navh', document.querySelector('.topbar').offsetHeight + 'px'));
fitTable(sim.fitting());
L.apply();
showTab();
if ('serviceWorker' in navigator && !window.NO_SW && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
}
