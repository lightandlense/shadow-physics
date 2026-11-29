// Permanent paint (K toggles): the ball leaves splotches on the floor wherever it goes and they
// never fade, so a level ends up painted along every path the ball took.
// Colour harmony after UON Visuals (Russell's pick): full-saturation neon flowing continuously
// along the spectrum, weighted the way his work is (measured from 16 of his thumbnails: ~1/3 hot
// magenta/pink, then red-orange-yellow, violet, cyan accents, almost no green), white-hot glints.
// Every colour is kept light (luma >= MIN_LUMA): anything dark on the wall reads as shadow.
(function (root) {
  // the hue path the trail flows along (degrees); more stops = more time spent in that family
  const HUES_NORMAL = [315, 330, 345, 0, 20, 40, 55, 185, 200, 265, 285, 300];
  // colour-blind set (Paintsong's CVD palette): blue / orange / yellow / pale grey (-1, white would vanish on the white wall) / light blue, stepped
  const HUES_CB = [215, 30, 52, -1, 200, 30, 215, 52];
  let HUES = HUES_NORMAL, cb = false;
  const SPACING = 0.035;   // wall heights travelled between splats
  const HUE_STEPS = 6;     // splats to blend from one hue stop to the next
  const MIN_LUMA = 0.5;

  const hsl = (h, l) => { // full-saturation HSL -> [r, g, b] 0..255
    const k = n => (n + h / 30) % 12, a = Math.min(l, 1 - l);
    return [0, 8, 4].map(n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)))));
  };
  const luma = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  function neon(h) { // brightest-looking colour at hue h that still clears MIN_LUMA
    if (h < 0) return [196, 203, 220]; // CB 'white': light blue-grey, still light (luma 0.8)
    let l = 0.5, c = hsl(h, l);
    while (luma(c) < MIN_LUMA && l < 0.9) c = hsl(h, (l += 0.02));
    return c;
  }
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const coreHue = h => h < 0 ? h : (h + 25) % 360;
  function hueAt(n) { // n-th splat -> hue, blending smoothly between stops (stepped in colour-blind mode)
    if (cb) return HUES[Math.floor(n / HUE_STEPS) % HUES.length];
    const t = n / HUE_STEPS, i = Math.floor(t) % HUES.length, f = t - Math.floor(t);
    let h0 = HUES[i], h1 = HUES[(i + 1) % HUES.length];
    if (h1 - h0 > 180) h0 += 360; else if (h0 - h1 > 180) h1 += 360;
    return (h0 + (h1 - h0) * f) % 360;
  }

  const LAG = 3;           // paint lands this many ball radii behind the ball, so it leads its trail
  let c = null, x = null, n = 0;
  let path = [], total = 0, painted = 0; // ball path {x, y, L = distance along it}, how far paint has got
  const rnd = (a, b) => a + Math.random() * (b - a);

  function reset() { if (x) x.clearRect(0, 0, c.width, c.height); path = []; total = painted = 0; n = 0; }

  // one splotch at (px, py) pixels: a lumpy blob (overlapping lobes) plus flung droplets, shaded from
  // a neighbouring hue at the centre to its own at the edge (UON's iridescent gradients), white glint
  function splat(px, py, r, h, speed, dirX, dirY) {
    const edge = neon(h), core = neon(coreHue(h));
    const grad = x.createRadialGradient(px, py, 0, px, py, r * 1.6);
    grad.addColorStop(0, css(core)); grad.addColorStop(1, css(edge));
    x.fillStyle = grad;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    const lobes = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < lobes; i++) {
      const a = rnd(0, 6.283), d = r * rnd(0.4, 0.8);
      x.beginPath(); x.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, r * rnd(0.35, 0.65), 0, Math.PI * 2); x.fill();
    }
    if (Math.random() < 0.3) { // white-hot glint
      x.fillStyle = 'rgba(255,255,255,0.85)';
      x.beginPath(); x.arc(px + rnd(-0.3, 0.3) * r, py + rnd(-0.3, 0.3) * r, r * 0.18, 0, Math.PI * 2); x.fill();
      x.fillStyle = css(edge);
    }
    const drops = 2 + Math.floor(speed * 6);
    for (let i = 0; i < drops; i++) { // droplets fly mostly forward, more and further when fast
      const a = Math.atan2(dirY, dirX) + rnd(-1.2, 1.2), d = r * rnd(1.3, 2.2 + speed * 2);
      x.beginPath(); x.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, r * rnd(0.08, 0.22), 0, Math.PI * 2); x.fill();
    }
  }

  // call once per frame with the ball (world units) and pixels-per-height s; W/H = canvas size
  function update(b, s, W, H) {
    if (!c) { c = document.createElement('canvas'); x = c.getContext('2d'); }
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; path = []; }
    const prev = path[path.length - 1];
    if (!prev) { path = [{ x: b.x, y: b.y, L: 0 }]; total = painted = 0; return; }
    const d = Math.hypot(b.x - prev.x, b.y - prev.y);
    if (d > 0.3) { path = [{ x: b.x, y: b.y, L: 0 }]; total = painted = 0; return; } // jumped (portal, reset): no line across
    if (d > 1e-4) path.push({ x: b.x, y: b.y, L: (total += d) });
    const speed = Math.hypot(b.vx, b.vy);
    while (painted + SPACING <= total - LAG * b.r) { // paint up to LAG behind the ball
      painted += SPACING;
      while (path.length > 2 && path[1].L < painted) path.shift();
      const p0 = path[0], p1 = path[1], f = (painted - p0.L) / Math.max(p1.L - p0.L, 1e-9);
      splat((p0.x + (p1.x - p0.x) * f) * s, (p0.y + (p1.y - p0.y) * f) * s, b.r * s * rnd(0.9, 1.3), hueAt(n++), speed, p1.x - p0.x, p1.y - p0.y);
    }
  }

  function draw(g) { if (c) g.drawImage(c, 0, 0); }

  // ---- paint on objects (Paintsong's splat): whenever the ball hits something it leaves UON paint
  // on it, clipped to the object's shape. Each object carries its own small canvas (made on first
  // hit), so paint slides with movers, turns with spinners and goes away with a smashed block.
  // Colours are neon() so never dark. Cleared by resetObjects() (level load, R).
  const own = new Map();   // object -> { c, x, kind, S }
  let hitN = 0, flashes = []; // flashes: whole-object outline for FLASH_LIFE s after a hit
  const FLASH_LIFE = 0.3;
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; // ~N(0, 0.5)
  const sizeOf = (o, kind) => kind === 'spinner' ? [o.len + o.thick, o.thick] : kind === 'bumper' ? [o.r * 2, o.r * 2] : [o.w, o.h];

  function entryFor(o, kind, S) {
    let e = own.get(o);
    if (!e) {
      const [w, h] = sizeOf(o, kind), c = document.createElement('canvas');
      c.width = Math.ceil(w * S) + 2; c.height = Math.ceil(h * S) + 2;
      own.set(o, e = { c, x: c.getContext('2d'), kind, S });
    }
    return e;
  }
  // the object's outline as a path in world pixels (the canvas transform is already set up)
  function shapePath(x, o, kind, S) {
    x.beginPath();
    if (kind === 'bumper') x.arc(o.x * S, o.y * S, o.r * S, 0, Math.PI * 2);
    else if (kind === 'wall' || kind === 'breakable') { // white rounded bar, inside its black outline
      const i = 0.0025 * S; x.roundRect(o.x * S + i, o.y * S + i, o.w * S - 2 * i, o.h * S - 2 * i, Math.min(o.w, o.h) * S / 2);
    } else if (kind === 'spinner') {
      x.save(); x.translate(o.x * S, o.y * S); x.rotate(o.a);
      x.roundRect(-o.len * S / 2 - o.thick * S / 2, -o.thick * S / 2, (o.len + o.thick) * S, o.thick * S, o.thick * S / 2); x.restore();
    } else x.rect(o.x * S, o.y * S, o.w * S, o.h * S);
  }
  function blob(x, px, py, r, edge, core) { // lumpy blob shaded core -> edge
    const g = x.createRadialGradient(px, py, 0, px, py, r * 1.6);
    g.addColorStop(0, css(core)); g.addColorStop(1, css(edge));
    x.fillStyle = g;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    for (let i = 0, n = 4 + (Math.random() * 3 | 0); i < n; i++) {
      const a = rnd(0, 6.283), d = r * rnd(0.4, 0.8);
      x.beginPath(); x.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, r * rnd(0.35, 0.65), 0, Math.PI * 2); x.fill();
    }
  }

  // h = a physics hit { kind, obj, x, y, nx, ny, speed }; S = pixels per wall height
  function splatHit(h, S) {
    const o = h.obj, kind = h.kind === 'portal' ? 'bumper' : h.kind; // portal: round, paints like a bumper
    if (kind === 'breakable' && o.broken) return;
    const e = entryFor(o, kind, S), x = e.x;
    const hue = h.hue ?? hueAt(hitN += 3), edge = neon(hue), core = neon(coreHue(hue));
    // draw in world pixels: map the object's frame onto its canvas
    x.save();
    if (kind === 'spinner') { x.translate(e.c.width / 2, e.c.height / 2); x.rotate(-o.a); x.translate(-o.x * S, -o.y * S); }
    else if (kind === 'bumper') x.translate(-(o.x - o.r) * S + 1, -(o.y - o.r) * S + 1);
    else x.translate(-o.x * S + 1, -o.y * S + 1);
    shapePath(x, o, kind, S); x.clip();
    const sp = Math.min(h.speed / 2.2, 1);              // 0..1 impact strength
    const px = h.x * S, py = h.y * S, tx = -h.ny, ty = h.nx; // tangent along the hit face
    x.shadowColor = css(edge, 0.9); x.shadowBlur = 0.012 * S;
    // strip along the face: longer on harder hits (an arc for round things)
    const len = (0.05 + 0.16 * sp) * S, br = 0.016 * S;
    for (let d = -len / 2; d <= len / 2; d += br * 0.7) {
      let bx, by;
      if (kind !== 'bumper') { bx = px + tx * d - h.nx * br * 0.4; by = py + ty * d - h.ny * br * 0.4; }
      else { const a = Math.atan2(h.y - o.y, h.x - o.x) + d / (o.r * S); bx = (o.x + Math.cos(a) * o.r) * S; by = (o.y + Math.sin(a) * o.r) * S; }
      blob(x, bx + gauss() * br * 0.3, by + gauss() * br * 0.3, br * rnd(0.7, 1.1) * (1 - Math.abs(d) / len * 0.6), edge, core);
    }
    for (let i = 0, n = 5 + (sp * 6 | 0); i < n; i++) // chunky impact blobs
      blob(x, px + gauss() * 0.02 * S, py + gauss() * 0.02 * S, rnd(0.012, 0.024) * S * (0.7 + sp * 0.5), edge, core);
    x.shadowBlur = 0;
    for (let i = 0, n = 40 + (sp * 120 | 0); i < n; i++) { // droplets flung along the face and into the object
      const along = gauss() * (0.06 + 0.1 * sp) * S, into = Math.abs(gauss()) * 0.05 * S;
      x.fillStyle = css(Math.random() < 0.4 ? core : edge, rnd(0.7, 1));
      x.beginPath(); x.arc(px + tx * along - h.nx * into, py + ty * along - h.ny * into, rnd(0.6, 2.4) * S / 540, 0, Math.PI * 2); x.fill();
    }
    for (let i = 0; i < 3; i++) { // white-hot glints
      x.fillStyle = 'rgba(255,255,255,0.9)';
      x.beginPath(); x.arc(px + gauss() * 0.015 * S, py + gauss() * 0.015 * S, rnd(1, 2.2) * S / 540, 0, Math.PI * 2); x.fill();
    }
    x.restore();
    flashes.push({ o, kind, S, t: performance.now() / 1000, c: edge });
  }

  // draw every painted object's paint at its current position (call after the objects are drawn)
  function drawObjects(g, S, now) {
    for (const [o, e] of own) {
      if (o.broken || o.open) continue; // smashed block / open door: its paint goes with it
      if (e.kind === 'spinner') { g.save(); g.translate(o.x * S, o.y * S); g.rotate(o.a); g.drawImage(e.c, -e.c.width / 2, -e.c.height / 2); g.restore(); }
      else if (e.kind === 'bumper') g.drawImage(e.c, (o.x - o.r) * S - 1, (o.y - o.r) * S - 1);
      else g.drawImage(e.c, o.x * S - 1, o.y * S - 1);
    }
    drawFlashes(g, now);
  }
  function drawFlashes(g, now) {
    flashes = flashes.filter(f => now - f.t < FLASH_LIFE && !f.o.broken);
    for (const f of flashes) {
      g.strokeStyle = css(f.c, 0.7 * (1 - (now - f.t) / FLASH_LIFE)); g.lineWidth = 0.004 * f.S;
      shapePath(g, f.o, f.kind, f.S); g.stroke();
    }
  }
  function resetObjects() { own.clear(); flashes = []; hitN = 0; }

  // ---- title stage (Paintsong's title): its own canvas, the ball's trail is stamped as it moves and slowly faded
  const blobTo = (ctx, px, py, r, edge, core) => blob(ctx, px, py, r, edge, core);
  function stage(W, H, S) { // S = pixels per paint unit
    const sc = document.createElement('canvas'); sc.width = W; sc.height = H;
    const sx = sc.getContext('2d'); let hueN = 0, last = null;
    return {
      trail(b, dh) { // b = { x, y, r } in paint units
        if (last && Math.hypot(b.x - last.x, b.y - last.y) < 0.012) return;
        last = { x: b.x, y: b.y }; hueN += dh;
        const hue = hueAt(hueN), edge = neon(hue), core = neon(coreHue(hue)), r = b.r * S * rnd(0.85, 1.15), px = b.x * S, py = b.y * S;
        blob(sx, px, py, r, edge, core);
        sx.fillStyle = css(edge);
        for (let i = 0, n = 2 + (Math.random() * 3 | 0); i < n; i++) {
          const a = rnd(0, 6.283), d = r * rnd(1.2, 2.2);
          sx.beginPath(); sx.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, r * rnd(0.08, 0.2), 0, Math.PI * 2); sx.fill();
        }
        if (Math.random() < 0.25) { sx.fillStyle = 'rgba(255,255,255,0.85)'; sx.beginPath(); sx.arc(px, py, r * 0.15, 0, Math.PI * 2); sx.fill(); }
      },
      fade(a) { sx.save(); sx.globalCompositeOperation = 'destination-out'; sx.fillStyle = 'rgba(0,0,0,' + a + ')'; sx.fillRect(0, 0, W, H); sx.restore(); },
      draw(g) { g.drawImage(sc, 0, 0); },
    };
  }

  // thumbnail of the finished painting for the level tiles: white ground, floor paint, then paint on objects
  function snapshot(w, S, W, H) {
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    const fx = full.getContext('2d'); fx.fillStyle = '#fff'; fx.fillRect(0, 0, W, H);
    if (c) fx.drawImage(c, 0, 0);
    drawObjects(fx, S, 1e9); // 1e9: no outline flashes in the picture
    const t = document.createElement('canvas'); t.width = w; t.height = Math.round(w * H / W);
    const tx = t.getContext('2d'); tx.imageSmoothingQuality = 'high'; tx.drawImage(full, 0, 0, t.width, t.height);
    return t.toDataURL('image/jpeg', 0.7);
  }

  // colour-blind type marks on painted objects (light grey, so never dark): ring = bumper, plus = spinner,
  // dash = wall, up-down arrows = mover, zigzag = rock wall (portals get the bumper ring). Returns the boxes drawn (for the shadow-reader mask).
  function drawMarks(g, S) {
    const boxes = []; g.strokeStyle = g.fillStyle = '#b4bccb'; g.lineWidth = Math.max(2, 0.004 * S); g.lineCap = 'round';
    for (const [o, e] of own) {
      if (o.broken || o.open) continue;
      const k = e.kind, bump = k === 'bumper', spin = k === 'spinner';
      const cx = (bump || spin ? o.x : o.x + o.w / 2) * S, cy = (bump || spin ? o.y : o.y + o.h / 2) * S, u = 0.022 * S;
      g.beginPath();
      if (k === 'bumper') g.arc(cx, cy, Math.min(o.r * S * 0.55, u * 1.6), 0, Math.PI * 2);
      else if (k === 'spinner') { g.moveTo(cx - u, cy); g.lineTo(cx + u, cy); g.moveTo(cx, cy - u); g.lineTo(cx, cy + u); }
      else if (k === 'wall') { g.moveTo(cx - u, cy); g.lineTo(cx + u, cy); }
      else if (k === 'mover') { g.moveTo(cx, cy - u); g.lineTo(cx - u * 0.6, cy - u * 0.3); g.moveTo(cx, cy - u); g.lineTo(cx + u * 0.6, cy - u * 0.3);
        g.moveTo(cx, cy + u); g.lineTo(cx - u * 0.6, cy + u * 0.3); g.moveTo(cx, cy + u); g.lineTo(cx + u * 0.6, cy + u * 0.3); g.moveTo(cx, cy - u); g.lineTo(cx, cy + u); }
      else if (k === 'breakable') { g.moveTo(cx - u, cy + u * 0.5); g.lineTo(cx - u * 0.3, cy - u * 0.5); g.lineTo(cx + u * 0.3, cy + u * 0.5); g.lineTo(cx + u, cy - u * 0.5); }
      else { g.arc(cx, cy, u * 0.5, 0, Math.PI * 2); g.fill(); }
      g.stroke(); boxes.push({ x: cx - u * 1.8, y: cy - u * 1.8, w: u * 3.6, h: u * 3.6 });
    }
    return boxes;
  }

  const api = { HUES, neon, css, coreHue, hueAt, blobTo, stage, snapshot, drawMarks, update, draw, reset, splatHit, drawObjects, resetObjects,
    setCB(v) { cb = !!v; HUES = cb ? HUES_CB : HUES_NORMAL; api.HUES = HUES; hitN = 0; } };
  root.Paint = api;
})(this);
