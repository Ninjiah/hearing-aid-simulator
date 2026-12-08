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
const YMIN = -10, YMAX = 120;
let viz = null;
// draggable audiogram editor; used in Lyssningsexempel (with the live sound overlay) and in the Simulator
function makeAg(ag, opt = {}) {
  let geo = null, drag = -1;
  const lx = f => { const a = Math.log(200), b = Math.log(10000); return geo.l + (Math.log(f) - a) / (b - a) * (geo.w - geo.l - geo.r); };
  const ly = d => geo.t + (d - YMIN) / (YMAX - YMIN) * (geo.h - geo.t - geo.b);
  function draw() {
    const W = ag.clientWidth, H = ag.clientHeight; if (!W) return;
    const narrow = W < 520, [hlL, hlR] = sim.ears, two = !!sim.hlR, edit = ear.linked ? 'B' : ear.sel; // B = both ears move together
    geo = { w: W, h: H, l: narrow ? 34 : 46, r: 12, t: 26, b: 12 };
    let s = '';
    for (let d = 0; d <= 120; d += narrow ? 20 : 10) s += `<line x1="${geo.l}" x2="${W - geo.r}" y1="${ly(d)}" y2="${ly(d)}" stroke="var(--line)"/><text x="${geo.l - 6}" y="${ly(d) + 4}" text-anchor="end" font-size="12" fill="var(--mute)">${d}</text>`;
    for (const [f, tx] of [[250, '250'], [500, '500'], [1000, '1k'], [2000, '2k'], [4000, '4k'], [8000, '8k']]) s += `<line x1="${lx(f)}" x2="${lx(f)}" y1="${geo.t}" y2="${H - geo.b}" stroke="var(--line)"/><text x="${lx(f)}" y="16" text-anchor="middle" font-size="12" fill="var(--mute)">${tx}${f === 250 && !narrow ? ' Hz' : ''}</text>`;
    s += `<rect x="${geo.l}" y="${ly(-10)}" width="${W - geo.l - geo.r}" height="${ly(20) - ly(-10)}" fill="var(--mute)" opacity=".12"/>`;
    s += `<text x="${W - geo.r - 6}" y="${ly(18)}" text-anchor="end" font-size="12" fill="var(--mute)">${t('agNormal')}</text>`;
    if (!narrow) s += `<text x="${geo.l + 6}" y="${H - geo.b - 8}" font-size="12" fill="var(--mute)">${t('agAxis')}</text>`;
    s += opt.viz ? '<g class="vz"></g>' : '';
    // audiogram convention: right ear red circles, left ear blue crosses; one red curve when both ears are the same
    const r = narrow ? 10 : 9, line = (hl, col, dash) => `<polyline points="${AUD_F.map((f, i) => `${lx(f)},${ly(hl[i])}`).join(' ')}" fill="none" stroke="${col}" stroke-width="2.5"${dash ? ' stroke-dasharray="6 5"' : ''}/>`;
    const handle = (hl, e, col, active) => AUD_F.map((f, i) => {
      const x = lx(f), y = ly(hl[i]), lab = `${e === 'L' ? t('earL') : e === 'R' ? t('earR') : t('earBoth')}, ${f} Hz`;
      const mark = e === 'L' ? `<path d="M${x - 6} ${y - 6}l12 12M${x + 6} ${y - 6}l-12 12" stroke="${col}" stroke-width="3" stroke-linecap="round"/>` : `<circle cx="${x}" cy="${y}" r="${r - 2}" fill="var(--bg)" stroke="${col}" stroke-width="3"/>`;
      return active ? `<g data-i="${i}" style="cursor:ns-resize" tabindex="0" role="slider" aria-label="${lab}" aria-valuenow="${hl[i]}" aria-valuemin="-10" aria-valuemax="120"><circle cx="${x}" cy="${y}" r="${r + 4}" fill="transparent"/>${mark}</g>` : `<g opacity=".55">${mark}</g>`;
    }).join('');
    if (!two) s += line(hlL, 'var(--red)') + handle(hlL, ear.linked ? 'B' : ear.sel, ear.linked || ear.sel === 'R' ? 'var(--red)' : 'var(--blue)', true);
    else {
      const order = edit === 'L' ? ['R', 'L'] : ['L', 'R']; // the ear being edited on top
      for (const e of order) { const hl = e === 'L' ? hlL : hlR, col = e === 'L' ? 'var(--blue)' : 'var(--red)'; s += line(hl, col, e === 'L') + handle(hl, e, col, edit === 'B' || edit === e); }
    }
    ag.innerHTML = s;
  }
  new ResizeObserver(draw).observe(ag);
  ag.addEventListener('pointerdown', e => { const c = e.target.closest('[data-i]'); if (!c) return; drag = +c.dataset.i; ag.setPointerCapture(e.pointerId); e.preventDefault(); });
  ag.addEventListener('pointermove', e => { if (drag < 0) return; const r = ag.getBoundingClientRect(); setHl(drag, YMIN + (e.clientY - r.top - geo.t) / (geo.h - geo.t - geo.b) * (YMAX - YMIN)); });
  ag.addEventListener('pointerup', () => drag = -1); ag.addEventListener('pointercancel', () => drag = -1);
  ag.addEventListener('keydown', e => { const c = e.target.closest('[data-i]'); if (!c) return; const i = +c.dataset.i, v = editHl()[i]; if (e.key === 'ArrowDown') { setHl(i, v + 5); e.preventDefault(); } if (e.key === 'ArrowUp') { setHl(i, v - 5); e.preventDefault(); } const n = ag.querySelector(`[data-i="${i}"]`); if (n) n.focus(); });
  // ear choice under the chart: "same in both ears" or edit the right / left ear on its own
  const bar = document.createElement('div'); bar.className = 'earbar';
  bar.innerHTML = `<label class="earlink"><input type="checkbox"><span></span></label><div class="seg earseg" role="radiogroup"><button data-ear="R" role="radio"></button><button data-ear="L" role="radio"></button></div>`;
  ag.parentNode.after(bar);
  bar.querySelector('input').onchange = e => { ear.linked = e.target.checked; if (ear.linked && sim.hlR) { const src = ear.sel === 'L' ? sim.hl : sim.hlR; sim.setAudiogram(src.slice(), null); setProfile(null); hearingChanged(); } drawAg(); };
  bar.querySelector('.earseg').onclick = e => { const b = e.target.closest('button'); if (!b) return; ear.sel = b.dataset.ear; drawAg(); };
  function drawBar() {
    bar.querySelector('input').checked = ear.linked; bar.querySelector('.earlink span').textContent = t('earSame');
    bar.querySelector('.earseg').classList.toggle('hide', ear.linked); bar.querySelector('.earseg').setAttribute('aria-label', t('earPick'));
    bar.querySelectorAll('.earseg button').forEach(b => { b.innerHTML = (b.dataset.ear === 'R' ? '<i class="eR" aria-hidden="true">○</i> ' : '<i class="eL" aria-hidden="true">✕</i> ') + t(b.dataset.ear === 'R' ? 'earR' : 'earL'); b.setAttribute('aria-checked', b.dataset.ear === ear.sel); b.setAttribute('aria-pressed', b.dataset.ear === ear.sel); });
  }
  return { draw() { draw(); drawBar(); }, lx, ly, svg: ag, geo: () => geo };
}
// which ear the charts edit: linked = both together (default while the ears are the same)
const ear = { linked: !sim.hlR, sel: 'R' };
const editHl = () => ear.linked || ear.sel === 'L' ? sim.hl : (sim.hlR || sim.hl);
function hearingChanged() { if (typeof roomSim !== 'undefined') roomSim.hearingChanged(); if (room.listening) room.setListen(true, { audiogram: sim.hl, audiogramR: sim.hlR, rule: sim.rule, mode: room.listenMode }); }
const agMain = makeAg($('ag'), { viz: true }), agRoom = makeAg($('agRoom'));
function drawAg() { agMain.draw(); agRoom.draw(); }
function setHl(i, v) {
  const [L, R] = sim.ears.map(a => a.slice()), d = Math.max(-10, Math.min(120, Math.round(v / 5) * 5));
  if (ear.linked) L[i] = R[i] = d; else (ear.sel === 'L' ? L : R)[i] = d;
  sim.setAudiogram(L, R); setProfile(null); drawAg(); hearingChanged();
}
const esc = x => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
L.onChange(drawAg);
// hearing aid setting (child / adult prescription)
const renderRule = () => $('rule').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.rule === sim.rule));
$('rule').querySelectorAll('button').forEach(b => b.onclick = () => { sim.setRule(b.dataset.rule); renderRule(); roomSim.hearingChanged(); });
renderRule();

function drawViz(cur) {
  const g = agMain.svg.querySelector('.vz'), { lx, ly } = agMain; if (!g || !agMain.geo()) return;
  if (!cur) { g.innerHTML = ''; return; }
  let pts = [], dots = '';
  cur.layout.bands.forEach((b, j) => {
    if (b.fc < 200 || b.fc > 9000) return;
    const f = Math.min(b.fc, 8000), hlv = cur.levels[j] - tnAt(f) - 10 * Math.log10(Math.max(1, (b.hi - b.lo) / (24.7 * (4.37 * f / 1000 + 1))));
    const d = Math.max(YMIN, Math.min(YMAX, hlv)), heard = d >= hlAt(sim.hl, f);
    pts.push(`${lx(f)},${ly(d)}`); dots += `<circle cx="${lx(f)}" cy="${ly(d)}" r="5" fill="var(--amber)" opacity="${heard ? 1 : .3}"/>`;
  });
  g.innerHTML = `<polyline points="${pts.join(' ')}" fill="none" stroke="var(--amber)" stroke-width="2" opacity=".8"/>` + dots;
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
let note = null, noteT = null, mleft = 0, noteVars = null;
const noteOr = def => room.measuring && mleft ? t(room.measuring + 'Now', { n: mleft }) : note ? t(note, Object.assign({ p: profileName() }, noteVars)) : def;
function showNote(key, ms = 6000, vars = null) { note = key; noteVars = vars; clearTimeout(noteT); renderRoom(); if (ms) noteT = setTimeout(() => { note = null; renderRoom(); }, ms); }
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
// ----- C: fog animation (ui/fog.js), fed straight from the analyzer's 100 ms blocks -----
const fog = { target: null };
const fogView = makeFog($('fogCv'), {
  source: () => room.running && room.analyzer ? { blocks: room.analyzer.blocks, count: room.analyzer.blockCount, target: fog.target } : null,
  label: t,
  top: () => { // the graph extends behind the transparent top bar
    const navB = document.querySelector('.topbar').getBoundingClientRect().bottom - $('fogCv').getBoundingClientRect().top;
    const md = document.querySelector('#viz .micdot'); if (md) md.style.top = Math.max(8, navB + 8) + 'px';
    return navB;
  }
});
function fogStart() { fogView.start(); }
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
    head.textContent = t(on ? 'listening' : 'idleHead'); sub.textContent = on ? noteOr(t('listeningSub')) : note ? t(note, noteVars || undefined) : t('idleSub'); verdict(null); setBg(null); renderViz(on, null);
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
  const on = room.setListen(!room.listening, { audiogram: sim.hl, audiogramR: sim.hlR, rule: sim.rule });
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
  showNote(r.ok ? 'clapN' : r.why === 'notRunning' ? null : r.why, r.ok ? 7000 : 5000, r.ok ? { n: r.n } : null);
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
// WHO degree from the better ear's pure-tone average (0.5-4 kHz)
function degree(hl, hlR) { const d = h => { const i = f => h[AUD_F.indexOf(f)], pta = (i(500) + i(1000) + i(2000) + i(4000)) / 4; return [20, 35, 50, 65, 80, 95].filter(x => pta >= x).length; }; return hlR ? Math.min(d(hl), d(hlR)) : d(hl); }
const sameAs = (p, hl, hlR) => p.join() === hl.join() && !hlR;
function profileName() {
  const id = E.store.get('profile', 'p:0');
  if (id && id.startsWith('s:') && E.audiograms.get(id.slice(2))) return id.slice(2);
  if (id && id.startsWith('p:') && PRESETS[+id.slice(2)] && sameAs(PRESETS[+id.slice(2)], sim.hl, sim.hlR)) return t('ps' + id.slice(2));
  return t('profCustom');
}
// every chip shows the same name as the list in the sheet; the degree is a smaller second part
function renderProfile() {
  const n = profileName(), id = E.store.get('profile', 'p:0'), dg = t('dg' + degree(sim.hl, sim.hlR)) + (sim.hlR ? ', ' + t('earDiff') : '');
  document.querySelectorAll('.pchip').forEach(c => { c.querySelector('.plbl').innerHTML = `${esc(n)} <small>· ${esc(dg)}</small>`; c.setAttribute('aria-label', t('profChipAria', { p: n + ', ' + dg })); });
  if ($('prof').classList.contains('hide')) return;
  const saved = E.audiograms.list();
  $('profSavedH').classList.toggle('hide', !saved.length);
  $('profSaved').innerHTML = saved.map(a => `<div class="prow"><button data-id="s:${esc(a.name)}" aria-current="${id === 's:' + a.name}">${esc(a.name)}<small>${t('dg' + degree(a.hl, a.hlR))}${a.hlR ? ', ' + t('earDiff') : ''}</small></button><button class="pdel" data-del="${esc(a.name)}" aria-label="${esc(t('agDel'))} ${esc(a.name)}">✕</button></div>`).join('');
  $('profPresets').innerHTML = PRESETS.map((p, i) => `<button data-id="p:${i}" aria-current="${id === 'p:' + i && sameAs(p, sim.hl, sim.hlR)}">${t('ps' + i)}<small>${t('dg' + degree(p))}</small></button>`).join('');
}
function useProfile(id) {
  if (id.startsWith('s:')) { const a = E.audiograms.get(id.slice(2)); if (!a) return; sim.setAudiogram(a.hl, a.hlR || null); if (a.rule) { sim.setRule(a.rule); renderRule(); } }
  else sim.setAudiogram(PRESETS[+id.slice(2)], null);
  ear.linked = !sim.hlR;
  setProfile(id); drawAg(); hearingChanged(); // live listening hears the new profile right away
}
let profOpener = null;
function openProf(e) {
  profOpener = e && e.currentTarget;
  $('prof').classList.remove('hide'); $('profNew').open = false; $('profMsg').textContent = '';
  $('profTwo').checked = !!sim.hlR; $('profGrid').innerHTML = $('profGridL').innerHTML = ''; profGrids();
  renderProfile(); $('profClose').focus();
}
// one grid (both ears), or right ear (first, as on an audiogram form) and left ear
function profGrids() {
  const two = $('profTwo').checked, cells = (hl, e) => AUD_F.map((f, i) => `<label>${f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz'}<input type="number" inputmode="numeric" min="-10" max="120" step="5" data-i="${i}" value="${hl[i]}" aria-label="${e ? t(e) + ', ' : ''}${f} Hz dB HL"></label>`).join('');
  const keep = g => { const v = [...$(g).querySelectorAll('input')].map(x => +x.value); return v.length === 8 ? v : null; };
  const cur = keep('profGrid'), curL = keep('profGridL');
  $('profGrid').innerHTML = cells(cur || (two ? sim.hlR || sim.hl : sim.hl), two ? 'earR' : null);
  $('profGridL').innerHTML = two ? cells(curL || cur || sim.hl, 'earL') : '';
  $('profGridLH').classList.toggle('hide', !two); $('profGridRH').classList.toggle('hide', !two);
}
$('profTwo').onchange = profGrids;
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
  const read = g => [...$(g).querySelectorAll('input')].map(inp => Math.max(-10, Math.min(120, Math.round(+inp.value || 0))));
  const two = $('profTwo').checked, hl = two ? read('profGridL') : read('profGrid'), hlR = two ? read('profGrid') : null;
  const it = E.audiograms.save(name, hl, sim.rule, hlR); useProfile('s:' + it.name); closeProf(); if (document.body.classList.contains('envmode')) showNote('profUsing', 4000);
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
const VIEWS = { measurements: 't-meas', environment: 't-env', simulator: 't-room', examples: 't-sim', settings: 't-set', calibrate: 't-cal' };
const survey = initSurvey({ L, room, sim, profileName, showNote });
const roomSim = initRoomSim({ L, hearing: () => ({ hl: sim.hl, hlR: sim.hlR, rule: sim.rule }) });
function view() { const h = location.hash.slice(1).split('/')[0]; return h === 'simulate' ? 'examples' : VIEWS[h] ? h : 'environment'; }
function showTab() {
  const v = view();
  document.documentElement.style.setProperty('--navh', document.querySelector('.topbar').offsetHeight + 'px');
  renderProfile();
  for (const k in VIEWS) $(VIEWS[k]).classList.toggle('hide', k !== v);
  const cur = v === 'calibrate' ? 'settings' : v === 'measurements' ? 'environment' : v;
  [['environment', 'tab-env'], ['simulator', 'tab-room'], ['examples', 'tab-sim'], ['settings', 'tab-set']].forEach(([k, id]) => k === cur ? $(id).setAttribute('aria-current', 'page') : $(id).removeAttribute('aria-current'));
  if (v !== 'calibrate') {
    if (meter.running) meter.stop();
    if (calOrig != null && E.calibration.get() !== calOrig) E.calibration.set(calOrig); // left without saving: undo nudges
    calOrig = null;
  }
  if (v === 'simulator') roomSim.show(); else roomSim.hide();
  const env = v === 'environment';
  document.body.classList.toggle('envmode', env);
  if (env) { sim.stop(); renderRoom(); return; }
  setBg(null); room.stop();
  if (v === 'examples') drawAg(); else sim.stop();
  if (v === 'simulator') { window.scrollTo(0, 0); return; }
  if (v === 'settings') setCalStatus();
  if (v === 'measurements') survey.show(location.hash.slice(1).split('/')[1] || null);
  else if (document.title !== t('title')) document.title = t('title');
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
