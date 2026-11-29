// Shadow Physics menus (STAFF only: keyboard / mouse), ported from Paintsong and re-skinned for a projected white wall:
// title (ball paints the word, then orbits painting a ring), world select, level grid, settings.
// Nothing here is ever dark: white screens, light-grey text and icons, white cards with soft colour borders.
// The page masks the whole screen from the shadow reader while a view is up (textZone), except the title's
// "hold your shadow here" ring.
(function (root) {
  const TXT = '#9aa3b5', TXT2 = '#b4bccb', LINE = '#dde2ee';
  const WORLD_HUES = [315, 20, 55, 185, 265, 200];
  const ICON = {
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="6" y="11" width="12" height="9" rx="2" fill="currentColor"/><path d="M9 11V8a3 3 0 0 1 6 0v3"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };
  const CSS = `
#ui{position:fixed;inset:0;z-index:50;pointer-events:none;font-family:'Fredoka',system-ui,sans-serif;font-weight:500;color:${TXT}}
#ui svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
#ui button,#ui input{font:inherit;color:inherit}
#ui button{border:0;cursor:pointer;background:none}
.scr{position:absolute;inset:0;background:#fff;pointer-events:auto;display:flex;flex-direction:column;padding:2.5vh 3vw;box-sizing:border-box;overflow:hidden}
.top{display:flex;align-items:center;gap:12px;min-height:7vh;flex:none}
.top h2{flex:1;text-align:center;margin:0;font-size:4vh;font-weight:600}
.rb{width:7vh;height:7vh;border-radius:50%;background:#fff;border:3px solid ${LINE}!important;padding:1.6vh;color:${TXT};flex:none;box-sizing:border-box}
.ttl{align-items:center;justify-content:center;gap:2vh;cursor:pointer}
.orb{width:34vh;height:34vh;flex:none;position:relative}
.logo{position:relative;flex:none}.logo canvas{display:block}
#ui .ttl>canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.tgt{position:relative;width:17vh;height:17vh;flex:none;display:flex;align-items:center;justify-content:center;text-align:center;font-size:2.2vh;line-height:1.15}
.tgt svg{position:absolute;inset:0;overflow:visible}
.tgt .bg{stroke:${LINE};stroke-width:5}.tgt .fg{stroke:#ff7ac8;stroke-width:7;stroke-dasharray:1;stroke-dashoffset:1;transform:rotate(-90deg);transform-origin:50% 50%}
.hint{font-size:2.2vh;color:${TXT2};margin-top:-1vh}
.worlds{flex:1;display:grid;grid-template-columns:repeat(3,1fr);align-content:center;gap:3vh 2vw;padding:2vh 4vw;min-height:0}
.wc{background:#fff;border:4px solid var(--c);border-radius:3vh;padding:1.6vh;box-sizing:border-box;text-align:left;display:flex;flex-direction:column;gap:1vh;min-height:0}
.wc.next{box-shadow:0 0 3vh var(--g);border-width:6px}
.wc .n{display:flex;justify-content:space-between;font-size:3.2vh;font-weight:600}.wc .n span{font-size:2.4vh;color:${TXT2}}
.wc img{width:100%;aspect-ratio:16/9;border-radius:1.4vh;display:block;object-fit:cover;background:#fff;border:2px solid ${LINE}}
.grid{flex:1;display:grid;grid-template-columns:repeat(3,1fr);align-content:center;gap:3vh 2vw;padding:2vh 4vw;min-height:0}
#ui .tile{position:relative;aspect-ratio:16/9;border-radius:2vh;border:4px solid var(--c);background:#fff;overflow:hidden;padding:0;min-height:0}
#ui .tile img{width:100%;height:100%;display:block;object-fit:cover}
#ui .tile .no{position:absolute;left:1.2vh;top:.6vh;font-weight:600;font-size:2.6vh;color:${TXT}}
#ui .tile.next{border-width:6px;box-shadow:0 0 3vh var(--g)}
#ui .tile.next i{position:absolute;left:50%;top:50%;width:14%;aspect-ratio:1;transform:translate(-50%,-50%);border-radius:50%;background:#fff;border:.9vh solid var(--c);box-sizing:border-box}
#ui .tile.lock{background:#f6f7fb;border-color:#eceff6;color:#d3d8e4;cursor:default}#ui .tile.lock .no{color:#d3d8e4}
#ui .tile.lock svg{width:5vh;height:5vh;position:absolute;left:calc(50% - 2.5vh);top:calc(50% - 2.5vh)}
.set{display:flex;flex-direction:column;gap:1.4vh;width:min(100%,640px);margin:1vh auto;overflow:auto}
.set h3{margin:1.4vh 0 0;font-size:2.4vh;letter-spacing:.15em;color:${TXT2};text-transform:uppercase;font-weight:600}
#ui .trow{display:flex;align-items:center;justify-content:space-between;gap:16px;background:#fff;border:3px solid ${LINE};border-radius:2vh;padding:1.1vh 2vw;font-size:2.8vh;width:100%;text-align:left;box-sizing:border-box;text-align:left}
.trow small{display:block;font-size:1.9vh;color:${TXT2}}
.sw{width:7vh;height:4vh;border-radius:2vh;background:#e6e9f2;position:relative;flex:none}
.sw::after{content:"";position:absolute;left:.5vh;top:.5vh;width:3vh;height:3vh;border-radius:50%;background:#fff;box-shadow:0 0 0 2px #d3d8e4;transition:transform .15s}
.on .sw{background:#ff9bd8}.on .sw::after{transform:translateX(3vh);box-shadow:none}
.trow input[type=number]{width:9vh;font-size:2.8vh;border:3px solid ${LINE};border-radius:1.2vh;padding:.4vh 1vh;background:#fff;text-align:center}
.trow input[type=range]{width:30vh;accent-color:#ff9bd8}
.sbtn{font-size:2.6vh;border:3px solid ${LINE}!important;border-radius:2vh;padding:1.3vh 2vw;background:#fff!important;flex:1}
.pal{display:flex;gap:8px;justify-content:center}.pal i{width:3.2vh;height:3.2vh;border-radius:50%}
`;
  let ui, api, view = 'none', prev = 'worlds', stopTitle = () => {}, fillEl = null, tgtEl = null, staff = false;
  const el = (cls, html, tag = 'div') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html || ''; return e; };
  const btn = (cls, icon, fn, label) => { const b = el(cls, icon, 'button'); b.setAttribute('aria-label', label || ''); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
  const wcol = w => { const h = WORLD_HUES[api.progress.worlds().findIndex(x => x.name === w) % WORLD_HUES.length], c = Paint.neon(h);
    return `--c:${Paint.css(c, 0.55)};--g:${Paint.css(c, 0.5)}`; };
  const worldOf = i => api.levels[i].world;

  const silo = {}; // light-grey layout picture for tiles that have no painting yet (staff only, so showing the layout is fine)
  function silhouette(i) {
    if (silo[i]) return silo[i];
    const L = api.levels[i], c = document.createElement('canvas'), s = c.height = 360; c.width = Math.round(s * 16 / 9);
    const x = c.getContext('2d'), A = 16 / 9; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    const rect = (o, col) => { x.fillStyle = col; x.fillRect(o.x * s, o.y * s, Math.max(o.w * s, 2), Math.max(o.h * s, 2)); };
    for (const o of L.walls || []) rect(o, '#e4e8f1');
    for (const o of L.movers || []) rect(o, '#eadfd0');
    for (const o of L.breakables || []) rect(o, '#ebe3d6');
    for (const o of L.gates || []) rect(o, '#f4ecc0');
    for (const o of L.beams || []) rect(o.door, '#f4ecc0');
    x.fillStyle = '#e8dcf6'; for (const o of L.bumpers || []) { x.beginPath(); x.arc(o.x * s, o.y * s, o.r * s, 0, 7); x.fill(); }
    x.strokeStyle = '#e4e8f1'; x.lineWidth = 8; for (const o of L.spinners || []) { x.beginPath(); x.moveTo((o.x - o.len / 2) * s, o.y * s); x.lineTo((o.x + o.len / 2) * s, o.y * s); x.stroke(); }
    x.fillStyle = '#cfe9d4'; for (const G of L.goals || [L.goal]) { x.beginPath(); x.arc(G.x * s, G.y * s, G.r * s, 0, 7); x.fill(); }
    return silo[i] = c.toDataURL();
  }
  const thumb = i => { const p = api.progress.snap(i); return typeof p === 'string' ? p : silhouette(i); };

  function show(v, arg) {
    stopTitle();
    if (v === 'settings' && view === 'none') prev = 'none'; else if (v !== 'settings') prev = v + (arg ? ':' + arg : '');
    view = v; ui.innerHTML = ''; fillEl = tgtEl = null;
    ({ title, worlds: worldsView, levels: levelsView, settings, none: () => {} })[v](arg);
  }
  const back = () => { // Esc: levels -> worlds -> close; settings -> where it came from
    if (view === 'levels') show('worlds'); else if (view === 'settings') { const [v, a] = prev.split(':'); show(v === 'title' ? 'worlds' : v, a || undefined); }
    else if (view === 'worlds') show('none');
  };

  // ---- title: the ball paints the word in Appo Paint, then flies to the ring and orbits, painting it (UON hues)
  function title() {
    const logo = el('logo'), wcv = document.createElement('canvas'), s = el('scr ttl'), cvs = document.createElement('canvas'), orb = el('orb');
    wcv.style.filter = 'drop-shadow(0 0 6px rgba(255,90,200,.25))'; logo.append(wcv);
    s.append(cvs, logo, orb);
    if (api.set.target) {
      tgtEl = el('tgt', `<svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="46" fill="none"/><circle class="fg" cx="50" cy="50" r="46" fill="none" pathLength="1" stroke-linecap="round"/></svg><span>Hold your<br>shadow here</span>`);
      fillEl = tgtEl.querySelector('.fg'); s.append(tgtEl);
    }
    s.append(el('hint', 'or click / press any key'));
    s.onclick = () => api.start();
    ui.append(s);
    const g = cvs.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const LAP = 4, R = 0.3, BALL = 0.11, BLOB = 0.045, DH = 0.45, STEP = 0.04, SWEEP = 2, TRANS = 0.5;
    let wm = null, wmSeq = 0, U = 1, cx = 0, cy = 0, raf = 0, t0 = performance.now(), last = 0, fadeT = 0, ang = -Math.PI / 2, stage = null;
    const at = a => ({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, r: BLOB });
    const layout = () => {
      const w = cvs.width = s.clientWidth, h = cvs.height = s.clientHeight, o = orb.getBoundingClientRect(), sr = s.getBoundingClientRect();
      U = o.width; stage = Paint.stage(w, h, U);
      cx = (o.left - sr.left + o.width / 2) / U; cy = (o.top - sr.top + o.height / 2) / U;
      buildWord();
      if (still) { for (let a = 0; a < 6.3; a += 0.05) stage.trail(at(a), 0.46); paint(1.5, 0); }
    };
    const buildWord = async () => {
      const seq = ++wmSeq, W = Math.round(Math.min(s.clientWidth * 0.5, s.clientHeight * 0.95)), w = await Wordmark.create(W);
      if (seq !== wmSeq || view !== 'title') return;
      wcv.width = w.w; wcv.height = w.h; wcv.style.width = w.w + 'px'; wcv.style.height = w.h + 'px';
      w.t0 = wm || still ? -Infinity : null; // null = start the sweep on the next frame
      if (w.t0 === -Infinity) w.paintTo(Infinity);
      wm = w; wm.g = wcv.getContext('2d'); wm.g.drawImage(w.canvas, 0, 0);
    };
    const sweepPos = wt => {
      const o = wcv.getBoundingClientRect(), sr = s.getBoundingClientRect(), x = wm.w * (0.04 + 0.92 * Math.min(wt / SWEEP, 1));
      return { wx: x, x: o.left - sr.left + x, y: o.top - sr.top + wm.pathY(x) };
    };
    const ballAt = now => {
      if (still) return { x: cx * U, y: cy * U };
      if (wm && wm.t0 !== -Infinity) {
        const wt = now - wm.t0;
        if (wt < SWEEP + TRANS) {
          const p = sweepPos(wt);
          if (wt < SWEEP) return p;
          const f = (wt - SWEEP) / TRANS, e = f * f * (3 - 2 * f);
          return { x: p.x + (cx * U - p.x) * e, y: p.y + (cy * U - R * U - p.y) * e };
        }
      }
      return { x: (cx + Math.cos(ang) * R) * U, y: (cy + Math.sin(ang) * R) * U };
    };
    const paint = (now, dt) => {
      g.clearRect(0, 0, cvs.width, cvs.height); stage.draw(g);
      const bp = ballAt(now); BallFx.draw(g, { x: bp.x / U, y: bp.y / U, r: BALL }, U, dt, 'paintsong', now, '#fff', null);
    };
    const frame = ts => {
      if (view !== 'title') return;
      const now = (ts - t0) / 1000, dt = Math.min(now - last, 0.1); last = now;
      if (!wm) { raf = requestAnimationFrame(frame); return; } // font still decoding
      if (wm.t0 === null) wm.t0 = now;
      if (wm.t0 !== -Infinity && now - wm.t0 < SWEEP + TRANS) { // sweep: paint the word behind the ball, the ring waits
        const wt = now - wm.t0;
        if (wt < SWEEP) { wm.paintTo(sweepPos(wt).wx); wm.g.clearRect(0, 0, wm.w, wm.h); wm.g.drawImage(wm.canvas, 0, 0); }
        else if (!wm.done()) { wm.paintTo(Infinity); wm.g.clearRect(0, 0, wm.w, wm.h); wm.g.drawImage(wm.canvas, 0, 0); }
        ang = -Math.PI / 2; paint(now, dt); raf = requestAnimationFrame(frame); return;
      }
      const da = dt * 2 * Math.PI / LAP;
      for (let k = Math.max(1, Math.ceil(da / STEP)), i = 1; i <= k; i++) stage.trail(at(ang + da * i / k), DH);
      ang += da;
      if (now - fadeT > 0.4) { fadeT = now; stage.fade(0.08); }
      paint(now, dt); raf = requestAnimationFrame(frame);
    };
    const onResize = () => { layout(); if (!still) last = (performance.now() - t0) / 1000; };
    addEventListener('resize', onResize);
    stopTitle = () => { cancelAnimationFrame(raf); removeEventListener('resize', onResize); stopTitle = () => {}; };
    layout(); if (!still) raf = requestAnimationFrame(frame);
  }

  function worldsView() {
    const s = el('scr'), top = el('top'), P = api.progress, nu = P.next();
    top.append(btn('rb', ICON.close, () => show('none'), 'Close'), el('', 'Levels', 'h2'), btn('rb', ICON.gear, () => show('settings'), 'Settings'));
    const grid = el('worlds');
    P.worlds().forEach(w => {
      const done = w.idx.filter(P.isBeaten).length, finale = w.idx[w.idx.length - 1], here = worldOf(nu) === w.name;
      const c = el('wc' + (here ? ' next' : ''), `<div class="n">${w.name}<span>${done}/${w.idx.length}</span></div><img alt="" src="${thumb(P.isBeaten(finale) ? finale : w.idx.find(i => P.playable(i)) ?? w.idx[0])}">`, 'button');
      c.style.cssText = wcol(w.name); c.onclick = () => show('levels', w.name); grid.append(c);
    });
    s.append(top, grid); ui.append(s);
  }
  function levelsView(w) {
    const P = api.progress, ws = P.worlds(), W = ws.find(x => x.name === w) || ws[0], s = el('scr'), top = el('top'), ghost = el('rb', ''); ghost.style.visibility = 'hidden';
    top.append(btn('rb', ICON.back, () => show('worlds'), 'Back'), el('', W.name, 'h2'), ghost);
    const grid = el('grid');
    W.idx.forEach((i, k) => {
      const ok = P.playable(i), done = P.isBeaten(i), t = el('tile ' + (done ? 'done' : ok ? 'next' : 'lock'), '', 'button');
      t.style.cssText = wcol(W.name);
      t.innerHTML = (done ? `<img alt="" src="${thumb(i)}">` : ok ? `<img alt="" src="${silhouette(i)}"><i></i>` : ICON.lock) + `<span class="no">${i + 1}. ${api.levels[i].name}</span>`;
      if (ok) t.onclick = () => api.play(i);
      grid.append(t);
    });
    s.append(top, grid); ui.append(s);
  }

  function settings(arg) {
    if (arg === 'staff') staff = true; else if (arg !== 'keep') staff = false;
    const s = el('scr'), top = el('top'), ghost = el('rb', ''), set = api.set; ghost.style.visibility = 'hidden';
    top.append(btn('rb', ICON.back, back, 'Back'), el('', staff ? 'Settings (staff)' : 'Settings', 'h2'), ghost);
    const list = el('set'), commit = () => { api.save(); api.applySettings(); };
    const toggle = (k, name, help) => {
      const r = el('trow' + (set[k] ? ' on' : ''), `<div>${name}${help ? `<small>${help}</small>` : ''}</div><span class="sw"></span>`, 'button');
      r.setAttribute('role', 'switch'); r.setAttribute('aria-checked', !!set[k]);
      r.onclick = () => { set[k] = set[k] ? 0 : 1; commit(); r.classList.toggle('on', !!set[k]); r.setAttribute('aria-checked', !!set[k]); if (k === 'cb') paintPal(); };
      list.append(r);
    };
    const num = (k, name, min, max) => {
      const r = el('trow', `<div>${name}</div><input type="number" min="${min}" max="${max}" value="${set[k]}">`);
      r.querySelector('input').onchange = e => { const v = +e.target.value; if (v >= min && v <= max) { set[k] = v; commit(); api.idleChanged(); } };
      list.append(r);
    };
    toggle('sound', 'Sound'); toggle('music', 'Music');
    if (!staff) { const b = el('trow', `<div>Staff settings<small>or press Shift+S</small></div>`, 'button'); b.onclick = () => show('settings', 'staff'); list.append(b); }
    else {
      list.append(el('h3', 'Staff'));
      const v = el('trow', `<div>Volume</div><input type="range" min="0" max="1" step="0.05" value="${set.volume}">`);
      v.querySelector('input').oninput = e => { set.volume = +e.target.value; commit(); }; list.append(v);
      toggle('cb', 'Colour-blind mode', 'blue / orange / yellow paint + a mark on each painted thing');
      toggle('target', 'Hold-your-shadow start ring', 'on the title screen; click or any key always works');
      toggle('paint', 'Paint the floor', 'the ball leaves a trail (K)');
      num('idleHint', 'Hint hand after (seconds)', 5, 600); num('idleReset', 'Reset to level 1 after (minutes)', 1, 60);
      const row = el('trow', ''); row.style.background = 'none'; row.style.border = '0'; row.style.padding = '0';
      row.append(btn('sbtn', 'Camera setup (D)', () => { show('none'); api.openCamera(); }), btn('sbtn', 'Tuning (T)', () => { show('none'); api.openTune(); }));
      list.append(row);
      const pal = el('trow', ''); pal.style.flexDirection = 'column'; pal.style.gap = '.8vh'; list.append(pal);
      var paintPal = () => { const hs = set.cb ? [215, 30, 52, -1, 200] : [315, 0, 40, 185, 265];
        pal.innerHTML = `<small>${set.cb ? 'COLOUR-BLIND PAINT' : 'NORMAL PAINT'}</small><div class="pal">${hs.map(x => `<i style="background:${Paint.css(Paint.neon(x))}"></i>`).join('')}</div>`; };
      paintPal();
    }
    s.append(top, list); ui.append(s);
  }

  function init(a) {
    api = a; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    ui = document.createElement('div'); ui.id = 'ui'; document.body.append(ui);
  }
  root.Menus = { init, show, back, view: () => view, active: () => view !== 'none',
    setFill(f) { if (fillEl) fillEl.style.strokeDashoffset = String(1 - Math.min(1, Math.max(0, f))); },
    targetRect: () => tgtEl ? tgtEl.getBoundingClientRect() : null };
})(this);
