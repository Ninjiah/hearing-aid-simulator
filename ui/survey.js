/* Saved room measurements for audiologists: save sheet on the room screen, list of rooms, room report
   (reference values, before/after, per position, reverberation per octave), CSV export, print, JSON backup.
   Data lives in HearingEngine.rooms (localStorage hs_rooms). Presentation only. */
window.initSurvey = function (o) {
  const { L, room, sim, profileName } = o, t = L.t, E = HearingEngine, LIM = E.LIMITS, OCT = E.OCT_F;
  const $ = id => document.getElementById(id);
  const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n1 = v => v == null ? '–' : L.num(v, 1), n0 = v => v == null ? '–' : L.num(v, 0), n2 = v => v == null ? '–' : L.num(v, 2);
  const sgn = v => v == null ? '–' : (v > 0 ? '+' : '') + L.num(v, 0);
  const loc = () => L.code === 'sv' ? 'sv-SE' : 'en-GB';
  const day = ms => new Date(ms).toLocaleDateString(loc());
  const stamp = ms => new Date(ms).toLocaleString(loc(), { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const fLbl = f => f >= 1000 ? f / 1000 + ' kHz' : f + ' Hz';
  const TYPES = { class: 'tyClass', preschool: 'tyPreschool', other: 'tyOther' };

  // ================= save sheet =================
  const sel = { room: null, newRoom: false, type: 'class', pos: '', stage: 'before', cond: 'active' };
  let snap = null, opener = null;
  const bg = m => m.noiseMeasured ? m.noiseA : m.l90; // background: the Tyst step, else LA90
  const segSet = (id, v) => $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
  for (const [id, k] of [['msType', 'type'], ['msStage', 'stage'], ['msCond', 'cond']]) $(id).querySelectorAll('button').forEach(b => b.onclick = () => { sel[k] = b.dataset.v; segSet(id, sel[k]); });

  function renderSheet() {
    const s = snap;
    $('msSum').innerHTML = !s ? '' : [
      [t('thBg'), s.noiseMeasured || s.l90 != null ? n0(bg(s)) + ' dB(A)' : '–', s.noiseMeasured],
      [t('thSnr'), s.snr == null ? '–' : sgn(s.snr) + ' dB', s.talkMeasured],
      [t('thRt'), s.rt == null ? '–' : n1(s.rt) + ' s', !!s.claps],
      [t('thLeq'), n0(s.leq) + ' dB(A)', true],
      [t('thMax'), n0(s.lmax) + ' dB(A)', true],
      ['', Math.floor(s.seconds / 60) + ':' + String(s.seconds % 60).padStart(2, '0') + ' min', true]
    ].map(([k, v, ok]) => `<span class="${ok ? '' : 'miss'}"><small>${esc(k)}</small><b>${esc(v)}</b></span>`).join('');
    const miss = s ? [!s.noiseMeasured && t('quietBtn'), !s.talkMeasured && t('talkBtn'), !s.claps && t('clapBtn')].filter(Boolean) : [];
    $('msWarn').textContent = [miss.length ? t('msMissing', { x: miss.join(', ') }) : '', s && !s.cal.saved ? t('msUncal') : ''].filter(Boolean).join(' ');
    const all = E.rooms.list();
    if (!sel.room && !sel.newRoom) { if (all.length) sel.room = all[0].id; else sel.newRoom = true; }
    $('msRooms').innerHTML = all.slice(0, 8).map(r => `<button data-id="${esc(r.id)}" aria-current="${!sel.newRoom && sel.room === r.id}">${esc(r.name)}<small>${t(TYPES[r.type] || 'tyOther')}</small></button>`).join('') +
      `<button data-id="" aria-current="${sel.newRoom}">${t('msNewRoom')}</button>`;
    $('msNewBox').classList.toggle('hide', !sel.newRoom); segSet('msType', sel.type); segSet('msStage', sel.stage); segSet('msCond', sel.cond);
    const sugg = [...new Set([1, 2, 3, 4, 5].map(i => t('msPos' + i)).concat(E.rooms.positions()))].slice(0, 9);
    $('msPosChips').innerHTML = sugg.map(p => `<button aria-pressed="${sel.pos === p}">${esc(p)}</button>`).join('');
  }
  $('msRooms').onclick = e => { const b = e.target.closest('button'); if (!b) return; sel.newRoom = !b.dataset.id; sel.room = b.dataset.id || null; renderSheet(); if (sel.newRoom) $('msRoomName').focus(); };
  $('msPosChips').onclick = e => { const b = e.target.closest('button'); if (!b) return; sel.pos = b.textContent; $('msPosIn').value = sel.pos; renderSheet(); };
  $('msPosIn').oninput = () => { sel.pos = $('msPosIn').value.trim(); $('msPosChips').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.textContent === sel.pos)); };

  function openSave(e) {
    opener = e && e.currentTarget;
    snap = room.running ? room.snapshot(sim.hl, sim.rule) : null;
    if (!snap) { o.showNote('msNothing', 5000); return; }
    $('msMsg').textContent = ''; $('msNoteIn').value = ''; $('msRoomName').value = '';
    sel.pos = ''; $('msPosIn').value = ''; sel.cond = snap.noiseMeasured && !snap.talkMeasured && snap.leq - snap.noiseA < 6 ? 'empty' : 'active';
    $('msSheet').classList.remove('hide'); renderSheet(); $('msClose').focus();
  }
  function closeSave() { $('msSheet').classList.add('hide'); if (opener) opener.focus(); }
  $('msClose').onclick = closeSave;
  $('msSheet').addEventListener('click', e => { if (e.target === $('msSheet')) closeSave(); });
  $('msSheet').addEventListener('keydown', e => { if (e.key === 'Escape') closeSave(); });
  $('msSaveBtn').onclick = () => {
    let rid = sel.room;
    if (sel.newRoom) { const nm = $('msRoomName').value.trim(); if (!nm) { $('msMsg').textContent = t('msNeedRoom'); return $('msRoomName').focus(); } rid = E.rooms.create(nm, sel.type).id; }
    const pos = ($('msPosIn').value.trim() || sel.pos).slice(0, 40); if (!pos) { $('msMsg').textContent = t('msNeedPos'); return $('msPosIn').focus(); }
    const s = room.snapshot(sim.hl, sim.rule) || snap; // latest numbers at the moment of saving
    E.rooms.add(rid, Object.assign(s, { pos, stage: sel.stage, cond: sel.cond, note: $('msNoteIn').value.trim().slice(0, 120), profile: profileName(), hl: sim.hl.slice(), hlR: sim.hlR ? sim.hlR.slice() : null }));
    sel.room = rid; sel.newRoom = false; lastSaved = rid;
    closeSave(); o.showNote('msSavedNote', 5000, { r: E.rooms.get(rid).name, p: pos }); renderBtn();
  };
  let lastSaved = null;

  // top-bar button on the room screen: "Spara" while measuring, "Sparade" otherwise (when something is saved)
  function renderBtn() {
    const b = $('msBtn'), can = room.running && !!room.result, any = E.rooms.list().length > 0;
    b.classList.toggle('hide', !can && !any);
    b.querySelector('span').textContent = t(can ? 'msSave' : 'msSaved');
    b.setAttribute('aria-label', t(can ? 'msSaveAria' : 'msListAria'));
    const done = can && room.measured('quiet') && room.measured('talk') && room.claps.length > 0;
    b.classList.toggle('ping', done);
  }
  $('msBtn').onclick = e => { if (room.running && room.result) openSave(e); else location.hash = '#measurements'; };

  // ================= aggregation =================
  const energy = a => { const v = a.filter(x => x != null); return v.length ? 10 * Math.log10(v.reduce((s, x) => s + 10 ** (x / 10), 0) / v.length) : null; };
  const avg = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const minOf = a => { const v = a.filter(x => x != null); return v.length ? Math.min(...v) : null; };
  const maxOf = a => { const v = a.filter(x => x != null); return v.length ? Math.max(...v) : null; };
  const rtMid = m => avg([500, 1000, 2000].map(f => m.rtBands && m.rtBands[f]));
  function agg(items) {
    const rt = {}; OCT.forEach(f => rt[f] = avg(items.map(m => m.rtBands ? m.rtBands[f] : null)));
    const empty = items.filter(m => m.cond === 'empty'), act = items.filter(m => m.cond !== 'empty');
    return {
      n: items.length, rt, rtMid: avg(OCT.filter(f => f >= 500 && f <= 2000).map(f => rt[f])),
      bg: energy((empty.length ? empty : items.filter(m => m.noiseMeasured)).map(bg)),
      act: energy(act.map(m => m.leq)), max: maxOf(items.map(m => m.lmax)),
      snr: minOf(items.map(m => m.snr)), sii: minOf(items.map(m => m.sii))
    };
  }
  // pass/fail against the reference: true ok, false not ok, null unknown
  const okLo = (v, lim) => v == null ? null : v <= lim + 1e-9, okHi = (v, lim) => v == null ? null : v >= lim;
  const cell = (txt, ok) => `<td class="${ok === true ? 'ok' : ok === false ? 'bad' : ''}">${ok === false ? '! ' : ''}${txt}</td>`;

  // ================= list of rooms =================
  function renderList() {
    const all = E.rooms.list();
    $('msRoomList').innerHTML = all.length ? all.map(r => {
      const a = agg(r.items), last = r.items.length ? r.items[r.items.length - 1].at : r.created;
      const rtOk = okLo(maxOf(OCT.map(f => a.rt[f] == null ? null : a.rt[f] - LIM.rt[f] + 0.5)), 0.5);
      const chip = (lbl, v, ok) => `<span class="${ok === true ? 'ok' : ok === false ? 'bad' : ''}">${lbl} <b>${v}</b></span>`;
      return `<a class="msroom card" href="#measurements/${encodeURIComponent(r.id)}"><b>${esc(r.name)}</b><small>${t(TYPES[r.type] || 'tyOther')} · ${r.items.length === 1 ? t('msCount1') : t('msCount', { n: r.items.length })} · ${t('msLast', { d: day(last) })}</small>
        <span class="mschipsro">${chip(t('thRt'), a.rtMid == null ? '–' : n1(a.rtMid) + ' s', rtOk)}${chip(t('thBg'), a.bg == null ? '–' : n0(a.bg) + ' dB(A)', okLo(a.bg, LIM.noise))}${chip(t('thSnr'), a.snr == null ? '–' : sgn(a.snr) + ' dB', okHi(a.snr, LIM.snr))}</span></a>`;
    }).join('') : `<p class="card">${t('msEmpty')}</p>`;
    $('msCsvAll').disabled = $('msBackup').disabled = !all.length;
  }

  // ================= one room: report =================
  let cur = null;
  function renderRoomView() {
    const r = cur = E.rooms.get(curId); if (!r) { location.hash = '#measurements'; return; }
    $('msRH').textContent = r.name;
    $('msRMeta').textContent = `${t(TYPES[r.type] || 'tyOther')} · ${r.items.length === 1 ? t('msCount1') : t('msCount', { n: r.items.length })}` + (r.items.length ? ` · ${day(r.items[0].at)}${r.items.length > 1 && day(r.items[r.items.length - 1].at) !== day(r.items[0].at) ? '–' + day(r.items[r.items.length - 1].at) : ''}` : '');
    document.title = t('msReportH', { r: r.name });
    const before = r.items.filter(m => m.stage !== 'after'), after = r.items.filter(m => m.stage === 'after');
    const cols = after.length && before.length ? [[t('stBefore'), agg(before)], [t('stAfter'), agg(after)]] : [[after.length ? t('stAfter') : t('msAll'), agg(r.items)]];
    const two = cols.length === 2;
    const rows = [
      ...OCT.map(f => [t('mRt', { f: fLbl(f) }), '≤ ' + n1(LIM.rt[f]) + ' s', a => a.rt[f], v => n2(v) + ' s', v => okLo(v, LIM.rt[f]), 2]),
      [t('mBg'), '≤ ' + LIM.noise + ' dB(A)', a => a.bg, v => n0(v) + ' dB(A)', v => okLo(v, LIM.noise), 0],
      [t('mAct'), '', a => a.act, v => n0(v) + ' dB(A)', () => null, 0],
      [t('mMax'), '', a => a.max, v => n0(v) + ' dB(A)', () => null, 0],
      [t('mSnr'), '≥ +' + LIM.snr + ' dB', a => a.snr, v => sgn(v) + ' dB', v => okHi(v, LIM.snr), 0],
      [t('mSii'), '', a => a.sii, v => n0(v) + ' %', () => null, 0]
    ].filter(([, , get]) => cols.some(([, a]) => get(a) != null));
    $('msSumTab').innerHTML = `<thead><tr><th>${t('msMetric')} <small>(${t('msLimit').toLowerCase()})</small></th>${cols.map(c => `<th>${esc(c[0])}</th>`).join('')}${two ? `<th>${t('msDiff')}</th>` : ''}</tr></thead><tbody>` +
      rows.map(([lbl, lim, get, fmt, ok, d]) => {
        const v = cols.map(([, a]) => get(a));
        const diff = two && v[0] != null && v[1] != null ? v[1] - v[0] : null;
        return `<tr><td>${esc(lbl)}${lim ? `<small>${lim}</small>` : ''}</td>${v.map(x => x == null ? '<td>–</td>' : cell(fmt(x), ok(x))).join('')}${two ? `<td class="diff">${diff == null ? '–' : (diff > 0 ? '+' : diff < 0 ? '−' : '±') + L.num(Math.abs(diff), d)}</td>` : ''}</tr>`;
      }).join('') + '</tbody>';
    renderRtChart(cols);
    // per position
    const byPos = {}; r.items.forEach(m => (byPos[m.pos] = byPos[m.pos] || []).push(m));
    // one block per measurement: header (occasion, condition, date) + a grid of values; fits a phone and prints well
    const val = (k, v, ok) => `<span class="${ok === true ? 'ok' : ok === false ? 'bad' : ''}"><small>${esc(k)}</small><b>${ok === false ? '! ' : ''}${v}</b></span>`;
    $('msPosList').innerHTML = Object.keys(byPos).map(p => `<h3>${esc(p)}</h3>` + byPos[p].map(m => `<div class="msitem">
      <div class="mshead"><span><b>${t(m.stage === 'after' ? 'stAfter' : 'stBefore')}</b> · ${t(m.cond === 'empty' ? 'cdEmpty' : 'cdActive')} · ${stamp(m.at)}${m.cal && m.cal.saved ? '' : ' · ' + t('msUncalShort')}</span><button class="msdel noprint" data-del="${esc(m.id)}" aria-label="${esc(t('msDelItem'))}">✕</button></div>
      <div class="mssum">${val(t('thBg'), n0(bg(m)) + ' dB(A)', m.cond === 'empty' ? okLo(bg(m), LIM.noise) : null)}${val(t('thLeq'), n0(m.leq) + ' dB(A)')}${val(t('thMax'), n0(m.lmax) + ' dB(A)')}
        ${val(t('thSnr'), m.snr == null ? '–' : sgn(m.snr) + ' dB', okHi(m.snr, LIM.snr))}${val(t('thRtMid'), rtMid(m) == null ? (m.rt == null ? '–' : n2(m.rt) + ' s') : n2(rtMid(m)) + ' s', okLo(rtMid(m), 0.5))}${val(t('thSii'), m.sii == null ? '–' : m.sii + ' %')}</div>
      ${m.note || m.profile ? `<p class="small">${m.note ? esc(m.note) : ''}${m.note && m.profile ? ' · ' : ''}${m.profile ? esc(t('msProfile') + ': ' + m.profile) : ''}</p>` : ''}</div>`).join('')).join('') || `<p class="small">${t('msEmpty')}</p>`;
  }
  // reverberation time per octave: bars per occasion against the reference line
  function renderRtChart(cols) {
    const have = cols.filter(([, a]) => OCT.some(f => a.rt[f] != null));
    if (!have.length) { $('msRtChart').innerHTML = `<p class="small">${t('msRtNone')}</p>`; return; }
    const W = 560, H = 220, l = 40, b = 28, tp = 10, maxV = Math.max(1, ...have.flatMap(([, a]) => OCT.map(f => a.rt[f] || 0))) * 1.1;
    const y = v => tp + (H - tp - b) * (1 - v / maxV), gw = (W - l - 8) / OCT.length, bw = Math.min(28, (gw - 10) / have.length);
    let s = '';
    for (let v = 0; v <= maxV; v += maxV > 2 ? 0.5 : 0.2) s += `<line x1="${l}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${L.num(v, 1)}</text>`;
    OCT.forEach((f, i) => {
      const x0 = l + i * gw + (gw - bw * have.length) / 2;
      have.forEach(([, a], k) => { const v = a.rt[f]; if (v != null) s += `<rect x="${x0 + k * bw}" y="${y(v)}" width="${bw - 3}" height="${y(0) - y(v)}" class="b${k} ${v > LIM.rt[f] + 1e-9 ? 'over' : ''}"><title>${fLbl(f)}: ${n2(v)} s</title></rect>`; });
      s += `<line x1="${l + i * gw + 4}" x2="${l + (i + 1) * gw - 4}" y1="${y(LIM.rt[f])}" y2="${y(LIM.rt[f])}" class="lim"/>`;
      s += `<text x="${l + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle">${f >= 1000 ? f / 1000 + 'k' : f}</text>`;
    });
    $('msRtChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('msRtH'))}">${s}</svg><div class="legend">${have.map(([n], k) => `<span><i class="b${k}"></i>${esc(n)}</span>`).join('')}<span><i class="lim"></i>${t('msLimit')}</span><span>s · Hz</span></div>`;
  }
  $('msPosList').onclick = e => { const d = e.target.closest('.msdel'); if (!d || !cur) return; if (!confirm(t('msDelItem') + '?')) return; E.rooms.removeItem(cur.id, d.dataset.del); renderRoomView(); };
  $('msPrint').onclick = () => window.print();
  $('msRename').onclick = () => { const nm = prompt(t('msRename'), cur.name); if (nm && nm.trim()) { E.rooms.update(cur.id, { name: nm.trim().slice(0, 60) }); renderRoomView(); } };
  $('msDel').onclick = () => { if (confirm(t('msDelConfirm', { r: cur.name }))) { E.rooms.remove(cur.id); location.hash = '#measurements'; } };

  // ================= export =================
  function csv(rs) {
    const sv = L.code === 'sv', sep = sv ? ';' : ',', num = v => v == null || v === '' ? '' : typeof v === 'number' ? (sv ? String(v).replace('.', ',') : String(v)) : v;
    const q = v => { const s = String(num(v)); return (s.includes(sep) || /["\n]/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = [t('msRoom'), t('msType'), t('thPos'), t('msStage'), t('msCond'), t('thWhen'), 's', t('thBg') + ' dB(A)', 'LAeq', 'LA10', 'LA90', 'LAmax', t('csvSpeech'), t('thSnr') + ' dB', t('thRt') + ' s', ...OCT.map(f => 'T ' + fLbl(f)), 'n ' + t('clapBtn'), 'SII %', t('msProfile'), t('csvCal'), t('csvNote')];
    const rows = [head];
    rs.forEach(r => r.items.forEach(m => rows.push([r.name, t(TYPES[r.type] || 'tyOther'), m.pos, t(m.stage === 'after' ? 'stAfter' : 'stBefore'), t(m.cond === 'empty' ? 'cdEmpty' : 'cdActive'), new Date(m.at).toISOString().slice(0, 16).replace('T', ' '), m.seconds,
      bg(m), m.leq, m.l10, m.l90, m.lmax, m.speechA, m.snr, m.rt, ...OCT.map(f => m.rtBands ? m.rtBands[f] : null), m.claps, m.sii, m.profile, m.cal && m.cal.saved ? m.cal.offset : t('msUncalShort'), m.note])));
    return '﻿' + rows.map(r => r.map(q).join(sep)).join('\r\n');
  }
  function download(name, text, type) {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  const fname = s => s.replace(/[^\wåäöÅÄÖ-]+/g, '_').slice(0, 40);
  const today = () => new Date().toISOString().slice(0, 10);
  $('msCsv').onclick = () => download(`${fname(cur.name)}_${today()}.csv`, csv([cur]), 'text/csv;charset=utf-8');
  $('msCsvAll').onclick = () => download(`matningar_${today()}.csv`, csv(E.rooms.list()), 'text/csv;charset=utf-8');
  $('msBackup').onclick = () => download(`matningar_${today()}.json`, E.rooms.exportJson(), 'application/json');
  $('msImport').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const n = E.rooms.importJson(await f.text()); $('msListMsg').textContent = t('msImported', { n }); } catch (err) { $('msListMsg').textContent = t('msImportBad'); }
    e.target.value = ''; renderList();
  };

  // ================= routing =================
  let curId = null;
  function show(sub) {
    curId = sub ? decodeURIComponent(sub) : null;
    $('msList').classList.toggle('hide', !!curId); $('msRoomView').classList.toggle('hide', !curId);
    if (curId) renderRoomView(); else { document.title = t('title'); $('msListMsg').textContent = ''; renderList(); }
  }
  L.onChange(() => { renderBtn(); if (!$('t-meas').classList.contains('hide')) show(curId && encodeURIComponent(curId)); if (!$('msSheet').classList.contains('hide')) renderSheet(); });
  room.on('update', renderBtn); room.on('state', renderBtn); room.on('measure', renderBtn); room.on('clap', renderBtn);
  renderBtn();
  return { show, renderBtn, openSave };
};
