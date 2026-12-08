/* Simulator tab: an interactive room (ui/rooms.js + ui/room-<id>.js illustration) on HearingEngine.RoomScene.
   Tap things in the picture (or the chips) to switch sounds and acoustic items; the Fog view and the verdict follow live.
   initRoomSim({ L, hearing: () => ({hl, rule}) }) -> { show(), hide(), hearingChanged() } */
window.initRoomSim = function ({ L, hearing }) {
  const $ = id => document.getElementById(id), t = L.t;
  const E = HearingEngine, room = ROOMS[0], scene = window.__sc = new E.RoomScene(Object.assign({ rtRef: 0 }, room));
  const nm = o => o[L.code] || o.en;
  const absOn = {}; room.absorbers.forEach(a => absOn[a.id] = a.on);
  const rtNow = () => 0.161 * room.volume / (room.baseArea + room.sofaArea + room.absorbers.reduce((s, a) => s + (absOn[a.id] ? a.area : 0), 0));
  scene.room.rtRef = 0.161 * room.volume / (room.baseArea + room.sofaArea + room.absorbers.reduce((s, a) => s + (a.on ? a.area : 0), 0)); // furnished
  scene.setRT(rtNow());
  // start state: an everyday evening, the TV news is on
  scene.setSource('tvnews', true);
  const VOICE = [['vQuiet', 55], ['vNormal', 60], ['vRaised', 66], ['vShout', 72]];
  let voice = 1, selected = null, loading = false;
  // per-source volume: offset in dB from the room's default level, 3 dB steps (TV news and sport share one)
  const off = {}, VSTEP = 3, VMIN = -12, VMAX = 9;
  const volIds = id => id === 'tv' ? ['tvnews', 'tvsport'] : [id];
  const baseLv = id => room.sources.find(s => s.id === id).level;
  function nudge(id, d) {
    const o = Math.max(VMIN, Math.min(VMAX, (off[id] || 0) + d * VSTEP)); off[id] = o;
    volIds(id).forEach(x => scene.setLevel(x, baseLv(x) + o));
    if (!isOn(id)) tap('src', id); else render();
  }
  scene.setTalker({ level: VOICE[voice][1], facing: true });
  scene.setMode(E.store.get('simMode', 'aided'));

  // ----- picture -----
  const pic = $('roomPic'); pic.innerHTML = ROOM_SVG[room.id];
  const svg = pic.querySelector('svg');
  const srcName = id => id === 'tv' ? t('srcTv') : id === 'reverb' ? t('srcReverb') : nm(room.sources.find(s => s.id === id).name);
  const isOn = id => id === 'tv' ? scene.isOn('tvnews') || scene.isOn('tvsport') : scene.isOn(id);
  function tap(kind, id) {
    if (kind === 'src') {
      if (id === 'tv') { // off -> news -> sports -> off
        const n = scene.isOn('tvnews'), s = scene.isOn('tvsport');
        scene.setSource('tvnews', !n && !s); scene.setSource('tvsport', n);
      } else if (id === 'fan' && scene.isOn('fan')) { scene.setSource('fan', false); scene.setSource('wind', false); }
      else if (id === 'wind') { const on = scene.toggle('wind'); if (on) scene.setSource('fan', true); }
      else scene.toggle(id);
    } else { absOn[id] = !absOn[id]; scene.setRT(rtNow()); }
    selected = { kind, id }; render(); ensureRunning();
  }
  svg.querySelectorAll('[data-src],[data-abs]').forEach(el => {
    const kind = el.dataset.src ? 'src' : 'abs', id = el.dataset.src || el.dataset.abs;
    el.addEventListener('click', () => tap(kind, id));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(kind, id); } });
  });
  scene.on('event', e => { const c = e.id === 'dog' ? 'bark' : 'ring'; svg.classList.add(c); clearTimeout(svg['_' + c]); svg['_' + c] = setTimeout(() => svg.classList.remove(c), Math.min(4000, e.dur * 1000)); });

  // ----- chips (same actions, also the accessible list) -----
  const CHIPS = [['tv'], ['radio'], ['fan'], ['wind'], ['vacuum'], ['robot'], ['dog'], ['console'], ['traffic'], ['phone']];
  function chips() {
    $('simSrcs').innerHTML = CHIPS.map(([id]) => `<button data-src="${id}" aria-pressed="${isOn(id)}">${id === 'tv' ? t('srcTv') + (scene.isOn('tvsport') ? ': ' + t('tvSport') : scene.isOn('tvnews') ? ': ' + t('tvNews') : '') : srcName(id)}</button>`).join('');
    $('simAbs').innerHTML = room.absorbers.map(a => `<button data-abs="${a.id}" aria-pressed="${absOn[a.id]}">${nm(a.name)}</button>`).join('');
  }
  $('simSrcs').onclick = e => { const b = e.target.closest('button'); if (b) tap('src', b.dataset.src); };
  $('simAbs').onclick = e => { const b = e.target.closest('button'); if (b) tap('abs', b.dataset.abs); };

  // ----- talker and mode controls -----
  $('simVoice').onclick = e => { const b = e.target.closest('button'); if (!b) return; voice = +b.dataset.v; scene.setTalker({ level: VOICE[voice][1] }); render(); };
  $('simFace').onclick = e => { const b = e.target.closest('button'); if (!b) return; scene.setTalker({ facing: b.dataset.f === '1' }); render(); };
  $('simModes').onclick = e => { const b = e.target.closest('button'); if (!b) return; scene.setMode(b.dataset.m); E.store.set('simMode', b.dataset.m); render(); ensureRunning(); };
  $('simPlay').onclick = () => ensureRunning(true);
  $('simPause').onclick = () => scene.stop();
  $('simSel').onclick = e => { const b = e.target.closest('[data-vol]'); if (b && selected) nudge(selected.id, +b.dataset.vol); };

  async function ensureRunning(force) {
    if (scene.running || loading) return;
    if (!force && !started) return; // the first start is always an explicit tap on the play button or a thing in the room
    loading = true; render();
    const h = hearing(); scene.setHearing(h.hl, h.rule);
    try { await scene.start(); started = true; } catch (e) { console.error(e); }
    loading = false; render();
  }
  let started = false;
  // tapping a thing before the sound runs also starts it (it is a user gesture)
  svg.addEventListener('click', () => { if (!scene.running) ensureRunning(true); });
  $('simSrcs').addEventListener('click', () => { if (!scene.running) ensureRunning(true); });
  $('simAbs').addEventListener('click', () => { if (!scene.running) ensureRunning(true); });
  scene.on('state', render);

  // ----- fog + verdict -----
  const fogView = makeFog($('simFog'), {
    source: () => scene.running ? { blocks: scene.blocks, count: scene.blockCount, target: scene.result ? scene.result.noiseA : null } : null,
    goal: () => scene.mode === 'clean' ? 6 : 15,
    label: t
  });
  const GICON = { easy: '✓', effort: '!', hard: '!!', vhard: '!!' };
  scene.on('update', r => {
    fogView.start();
    $('simVerdict').classList.remove('hide');
    const ic = $('simVIcon'); ic.textContent = r.grade ? GICON[r.grade] : ''; ic.dataset.l = r.grade || '';
    const hd = r.grade ? t('sg_' + r.grade) : t('vWait'); if ($('simHead').textContent !== hd) $('simHead').textContent = hd; // announced only when it changes
    const who = t(r.hearingAid ? 'whoHa' : 'whoNh');
    const sn = r.snr == null ? null : Math.round(r.snr), snr = sn == null ? '' : t('simSnr', { n: (sn > 0 ? '+' : '') + sn, g: r.goal });
    $('simWhy').textContent = [who, snr, r.worst ? t('simWorst', { x: srcName(r.worst) }) : ''].filter(Boolean).join(' · ');
    $('simFogBox').setAttribute('aria-label', `${t('vNoise')} ${Math.round(r.noiseA)} dB(A). ${snr}`);
  });

  function render() {
    const m = scene.mode;
    room.sources.forEach(s => svg.classList.toggle('on-' + s.id, scene.isOn(s.id)));
    svg.classList.toggle('on-tv', isOn('tv'));
    room.absorbers.forEach(a => svg.classList.toggle('on-' + a.id, absOn[a.id]));
    svg.classList.toggle('ha', m !== 'clean'); svg.classList.toggle('away', !scene.talker.facing);
    svg.classList.toggle('running', scene.running);
    [1, 2, 3, 4].forEach(k => svg.classList.toggle('talk' + k, voice + 1 === k));
    svg.querySelectorAll('[data-src]').forEach(el => { const id = el.dataset.src; el.setAttribute('aria-pressed', isOn(id)); el.setAttribute('aria-label', srcName(id)); });
    svg.querySelectorAll('[data-abs]').forEach(el => { const a = room.absorbers.find(x => x.id === el.dataset.abs); el.setAttribute('aria-pressed', absOn[a.id]); el.setAttribute('aria-label', nm(a.name)); });
    svg.setAttribute('aria-label', t('simPicAria'));
    $('simModes').querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', b.dataset.m === m));
    $('simVoice').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.v === voice));
    $('simFace').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.f === '1') === scene.talker.facing));
    $('simVoiceDb').textContent = `${VOICE[voice][1]} dB(A) ${t('at1m')}`;
    $('simRt').textContent = t('simRt', { v: L.num(scene.rt, 2) });
    $('simPlay').textContent = loading ? t('simLoading') : t('simStart');
    $('simPlay').classList.toggle('hide', scene.running); $('simPause').classList.toggle('hide', !scene.running); $('simPause').textContent = t('simPause');
    $('simStage').classList.toggle('idle', !scene.running);
    // selected thing: name + one line on how it affects listening
    if (selected) {
      const { kind, id } = selected, on = kind === 'src' ? isOn(id) : absOn[id];
      const name = kind === 'src' ? srcName(id) : nm(room.absorbers.find(a => a.id === id).name);
      const lvId = kind === 'src' ? (id === 'tv' ? (scene.isOn('tvsport') ? 'tvsport' : 'tvnews') : id) : null;
      const vol = lvId ? `<span class="selvol" role="group" aria-label="${t('volAria')}"><button data-vol="-1" aria-label="${t('volDown')}">−</button><span>${Math.round(baseLv(lvId) + (off[id] || 0))} dB(A)</span><button data-vol="1" aria-label="${t('volUp')}">+</button></span>` : '';
      $('simSel').innerHTML = `<b>${name}</b> <span class="selst">${t(kind === 'src' ? (on ? 'selOn' : 'selOff') : (on ? 'selHere' : 'selGone'))}</span>${vol}<br><span>${t('ex_' + id)}</span>`;
    } else $('simSel').textContent = t('simHint');
    chips();
  }
  L.onChange(render);
  render();
  return {
    show() { const h = hearing(); scene.setHearing(h.hl, h.rule); render(); if (scene.running) fogView.start(); },
    hide() { scene.stop(); },
    hearingChanged() { const h = hearing(); scene.setHearing(h.hl, h.rule); }
  };
};
