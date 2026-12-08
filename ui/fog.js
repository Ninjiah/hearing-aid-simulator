/* Fog view (shared by the Ljudmiljö room screen and the Simulator): speech as a white "snake" line over a fog of
   background noise, with a dashed goal line `goal` dB above the fog. 60 fps canvas fed with 100 ms level blocks.
   makeFog(canvas, {
     source: () => ({ blocks: [{la}], count, target }) | null   // null = stop drawing; target = noise level (dB(A)) or null
     goal: () => 15,                 // dB above the fog that speech should reach
     label: key => text,             // 'vNoise', 'vFogGoal'
     top: () => px                   // free space at the top (for a transparent bar), optional
   }) -> { start(), reset() } */
window.makeFog = function (cv, opt) {
  const fog = { raf: 0, pos: null, last: 0, lvl: null, hy: null, g: null };
  const reset = () => { fog.pos = null; fog.hy = null; fog.lvl = null; fog.g = null; fog.last = 0; };
  function draw(now) {
    fog.raf = 0;
    const src = cv.isConnected ? opt.source() : null;
    if (!src) { fog.pos = null; fog.hy = null; return; }
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) { fog.raf = requestAnimationFrame(draw); return; }
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const B = src.blocks, cnt = src.count, dt = fog.last ? Math.min(100, now - fog.last) : 16; fog.last = now;
    // smooth clock in blocks: runs at real time, gently pulled toward the data, never ahead of it
    if (fog.pos == null) fog.pos = cnt; fog.pos += dt / 100; fog.pos += (cnt - 0.6 - fog.pos) * 0.04; if (fog.pos > cnt) fog.pos = cnt;
    // fog level = background noise (eased); before the first result, a low percentile of recent blocks
    let tgt = src.target; if (tgt == null && B.length > 10) { const s = B.slice(-50).map(b => b.la).sort((a, b) => a - b); tgt = s[Math.floor(s.length * 0.2)]; }
    if (tgt != null) fog.lvl = fog.lvl == null ? tgt : fog.lvl + (tgt - fog.lvl) * 0.04;
    const goal = opt.goal ? opt.goal() : 15; fog.g = fog.g == null ? goal : fog.g + (goal - fog.g) * 0.08;
    // vertical scale follows the room: goal line about a quarter from the top, fog in the lower third
    const lvl = fog.lvl == null ? 45 : fog.lvl, lo = lvl - 12, hi = lvl + Math.max(24, fog.g + 9);
    const top = Math.max(10, (opt.top ? opt.top() : 0) + 10), bot = 4, Y = d => top + (hi - d) / (hi - lo) * (h - top - bot);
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
      if (h - fy > 34) { c.fillStyle = 'rgba(18,24,33,.7)'; c.font = `800 15px ${font}`; c.textAlign = 'center'; c.fillText(`${opt.label('vNoise')} ${Math.round(fog.lvl)} dB(A)`, w / 2, Math.min(h - 12, fy + 30)); }
      const gy = Y(fog.lvl + fog.g);
      c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2; c.setLineDash([7, 6]); c.beginPath(); c.moveTo(0, gy); c.lineTo(w, gy); c.stroke(); c.setLineDash([]);
      c.font = `700 12px ${font}`; const txt = opt.label('vFogGoal'), lw = c.measureText(txt).width + 14;
      c.fillStyle = 'rgba(0,0,0,.38)'; c.beginPath(); c.roundRect ? c.roundRect(w - 10 - lw, gy - 22, lw, 18, 9) : c.rect(w - 10 - lw, gy - 22, lw, 18); c.fill();
      c.fillStyle = '#fff'; c.textAlign = 'right'; c.fillText(txt, w - 17, gy - 9);
    }
    fog.raf = requestAnimationFrame(draw);
  }
  return { start() { if (!fog.raf) fog.raf = requestAnimationFrame(draw); }, reset };
};
