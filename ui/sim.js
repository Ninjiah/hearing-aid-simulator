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
  // per-source volume: offset in dB from the room's default level, 3 dB steps
  const off = {}, VSTEP = 3, VMIN = -12, VMAX = 9;
  const baseLv = id => room.sources.find(s => s.id === id).level;
  const lvOf = id => baseLv(id) + (off[id] || 0);
  const tvId = () => scene.isOn('tvsport') ? 'tvsport' : 'tvnews';
  function nudge(id, d) { // id: a source id ('tv' = the TV channel showing)
    if (id === 'tv') id = tvId();
    const o = Math.max(VMIN, Math.min(VMAX, (off[id] || 0) + d * VSTEP)); off[id] = o;
    scene.setLevel(id, lvOf(id)); render();
  }
  // switch one source; the TV shows one channel at a time, and the wind needs the fan running
  function setSrc(id, on) {
    if (id === 'tvnews' && on) scene.setSource('tvsport', false);
    if (id === 'tvsport' && on) scene.setSource('tvnews', false);
    if (id === 'wind' && on) scene.setSource('fan', true);
    if (id === 'fan' && !on) scene.setSource('wind', false);
    scene.setSource(id, on);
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
      } else setSrc(id, !scene.isOn(id));
    } else { absOn[id] = !absOn[id]; scene.setRT(rtNow()); }
    selected = { kind, id }; render(); ensureRunning();
  }
  svg.querySelectorAll('[data-src],[data-abs]').forEach(el => {
    const kind = el.dataset.src ? 'src' : 'abs', id = el.dataset.src || el.dataset.abs;
    el.addEventListener('click', () => tap(kind, id));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(kind, id); } });
  });
  scene.on('event', e => { const c = e.id === 'dog' ? 'bark' : 'ring'; svg.classList.add(c); clearTimeout(svg['_' + c]); svg['_' + c] = setTimeout(() => svg.classList.remove(c), Math.min(4000, e.dur * 1000)); });

  // ----- one row per sound: on/off switch and its own volume (built once, updated in render) -----
  const ROWS = ['tvnews', 'tvsport', 'radio', 'fan', 'wind', 'vacuum', 'robot', 'dog', 'console', 'traffic', 'phone'];
  function buildRows() {
    $('simSrcs').innerHTML = ROWS.map(id => `<div class="srow" data-row="${id}"><button class="stog" data-tog="${id}" role="switch"><i aria-hidden="true"></i><span></span></button>` +
      `<div class="svol" role="group"><button data-vol="-1">−</button><output></output><button data-vol="1">+</button></div></div>`).join('');
  }
  function chips() {
    if (!$('simSrcs').firstChild) buildRows();
    $('simSrcs').querySelectorAll('.srow').forEach(r => {
      const id = r.dataset.row, on = scene.isOn(id), name = srcName(id), lv = Math.round(lvOf(id));
      r.classList.toggle('on', on);
      const tg = r.querySelector('.stog'); tg.setAttribute('aria-checked', on); tg.querySelector('span').textContent = name;
      r.querySelector('output').textContent = `${lv} dB(A)`;
      r.querySelector('.svol').setAttribute('aria-label', `${t('volAria')}: ${name}`);
      r.querySelector('[data-vol="-1"]').setAttribute('aria-label', `${t('volDown')} ${name}`); r.querySelector('[data-vol="1"]').setAttribute('aria-label', `${t('volUp')} ${name}`);
      r.querySelector('[data-vol="-1"]').disabled = (off[id] || 0) <= VMIN; r.querySelector('[data-vol="1"]').disabled = (off[id] || 0) >= VMAX;
    });
    $('simAbs').innerHTML = room.absorbers.map(a => `<button data-abs="${a.id}" aria-pressed="${absOn[a.id]}">${nm(a.name)}</button>`).join('');
  }
  $('simSrcs').onclick = e => {
    const v = e.target.closest('[data-vol]'), tg = e.target.closest('[data-tog]');
    if (v) { const id = v.closest('.srow').dataset.row; nudge(id, +v.dataset.vol); selected = { kind: 'src', id: id.startsWith('tv') ? 'tv' : id }; render(); }
    else if (tg) { const id = tg.dataset.tog; setSrc(id, !scene.isOn(id)); selected = { kind: 'src', id: id.startsWith('tv') ? 'tv' : id }; render(); ensureRunning(); }
  };
  $('simAbs').onclick = e => { const b = e.target.closest('button'); if (b) tap('abs', b.dataset.abs); };

  // ----- talker and mode controls -----
  $('simVoice').onclick = e => { const b = e.target.closest('button'); if (!b) return; voice = +b.dataset.v; scene.setTalker({ level: VOICE[voice][1] }); render(); };
  $('simFace').onclick = e => { const b = e.target.closest('button'); if (!b) return; scene.setTalker({ facing: b.dataset.f === '1' }); render(); };
  $('simModes').onclick = e => { const b = e.target.closest('button'); if (!b) return; scene.setMode(b.dataset.m); E.store.set('simMode', b.dataset.m); render(); ensureRunning(); };
  $('simPlay').onclick = () => ensureRunning(true);
  $('simPause').onclick = () => scene.stop();

  async function ensureRunning(force) {
    if (scene.running || loading) return;
    if (!force && !started) return; // the first start is always an explicit tap on the play button or a thing in the room
    loading = true; render();
    const h = hearing(); scene.setHearing(h.hl, h.rule, h.hlR);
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
    // the fog shows the better ear; the goal line moves down by what the other ear and binaural hearing add
    goal: () => (scene.mode === 'clean' ? 6 : 15) - (scene.result && scene.result.lift || 0),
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
    const bin = r.snr == null ? '' : t(r.binaural >= 0.5 ? 'simBin' : 'simEar', { e: t(r.ear === 'L' ? 'earWordL' : 'earWordR'), b: L.num(r.binaural, 1) });
    $('simWhy').textContent = [who, snr, bin, r.worst ? t('simWorst', { x: srcName(r.worst) }) : ''].filter(Boolean).join(' · ');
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
    $('simPhonesTag').textContent = t('simStereo');
    $('simRt').textContent = t('simRt', { v: L.num(scene.rt, 2) });
    $('simPlay').textContent = loading ? t('simLoading') : t('simStart');
    $('simPlay').classList.toggle('hide', scene.running); $('simPause').classList.toggle('hide', !scene.running); $('simPause').textContent = t('simPause');
    $('simStage').classList.toggle('idle', !scene.running);
    // selected thing: name + one line on how it affects listening
    if (selected) {
      const { kind, id } = selected, on = kind === 'src' ? isOn(id) : absOn[id];
      const name = kind === 'src' ? srcName(id) : nm(room.absorbers.find(a => a.id === id).name);
      const lv = kind === 'src' && on ? ` · ${Math.round(lvOf(id === 'tv' ? tvId() : id))} dB(A)` : '';
      const az = kind === 'src' ? (room.sources.find(x => x.id === (id === 'tv' ? 'tvnews' : id)) || {}).az : null;
      const dirTxt = az == null ? '' : ` · ${t(Math.abs(az) < 15 ? 'dirFront' : Math.abs(az) > 150 ? 'dirBack' : az < 0 ? 'dirLeft' : 'dirRight')}`;
      $('simSel').innerHTML = `<b>${name}</b> <span class="selst">${t(kind === 'src' ? (on ? 'selOn' : 'selOff') : (on ? 'selHere' : 'selGone'))}${lv}${dirTxt}</span><br><span>${t('ex_' + id)}</span>`;
    } else $('simSel').textContent = t('simHint');
    chips();
  }
  L.onChange(render);
  render();
  return {
    show() { const h = hearing(); scene.setHearing(h.hl, h.rule, h.hlR); render(); if (scene.running) fogView.start(); },
    hide() { scene.stop(); },
    hearingChanged() { const h = hearing(); scene.setHearing(h.hl, h.rule, h.hlR); }
  };
};
