// Shadow Physics: pure physics, no DOM. World units: y in wall heights (0..1), x in the same
// unit (0..A where A = wall aspect), so the ball stays round on any wall.
// shadow = { gw, gh, cells: Uint8Array(gw*gh) } with 1 = blocked light, covering the whole wall.
(function (root) {
  const CFG = {
    radius: 0.03,        // ball radius, wall heights
    dragHalfLife: 0.7,   // s for speed to halve
    maxSpeed: 2.2,       // wall heights per second
    restitution: 0.8,
    pushGain: 1.0,       // how much shadow-edge speed carries into the ball (setup slider)
    // tuning switches (all off = the version from the first wall test)
    swipe: false,        // hand passing over the ball between camera frames counts as a hit
    flick: false,        // ball takes the hand's speed, not just the push depth
    predict: 0,          // s to look ahead along the shadow's motion (hides camera lag)
    window: 0.2,         // radius around the ball used to measure shadow motion, wall heights
    flickMin: 0.6,       // shadow speed (heights/s) that counts as a swipe-through hit
    solid: true,         // shadow stays solid between camera frames (checked every substep): stops the ball flying through
    aim: true,           // deep or swallowed ball leaves the way the hand is moving, not via the nearest gap
    aimMin: 0.3,         // shadow speed (heights/s) above which `aim` trusts the hand's direction
    gateCover: 0.4,      // share of a light gate (or its switch) that must be in shadow for it to open
    gateHold: 2.0,       // s a door stays open after the shadow leaves its switch
    portalR: 0.045, portalCool: 0.25, portalMin: 0.5, // portal radius, re-entry cooldown s, slowest exit speed
    bumperBoost: 1.3,    // bumpers send the ball off this much faster than it arrived
    bumperMin: 0.9,      // ...and at least this fast (wall heights/s)
    crackLimit: 3,       // soft hits a breakable takes (each adds a crack stage); the next one breaks it
    hitMin: 0.12,        // slowest impact (wall heights/s) that is reported in world.hits
    substep: 1 / 120,
  };

  function moverPos(m, t) {
    const w = (2 * Math.PI) / m.period;
    return { y: m.y0 + m.amp * Math.sin(w * t + m.phase), vy: m.amp * w * Math.cos(w * t + m.phase) };
  }

  function createWorld(level, aspect, cfg) {
    const A = aspect, c = Object.assign({}, CFG, cfg);
    const rect = r => ({ x: r.x * A, y: r.y, w: r.w * A, h: r.h });
    const world = {
      A, cfg: c, t: 0, won: false, level,
      edges: { l: { note: 0 }, r: { note: 2 }, t: { note: 4 }, b: { note: 1 } }, // screen edges as hit objects (note + sound cooldown)
      hits: [], // impacts since the last step(): { kind, obj, x, y, nx, ny, speed } (contact point, outward normal, approach speed)
      ball: { x: level.start.x * A, y: level.start.y, vx: 0, vy: 0, r: c.radius },
      // targets: hit every one to win. Optional drift: dx/dy (fractions of the wall) over period s
      goals: (level.goals || [level.goal]).map(g => ({ x0: g.x * A, y0: g.y, x: g.x * A, y: g.y, r: g.r,
        dx: (g.dx || 0) * A, dy: g.dy || 0, period: g.period || 0, phase: g.phase || 0, hit: false, hitT: -1 })),
      walls: level.walls.map(rect),
      movers: level.movers.map(m => Object.assign(rect(m), { y0: m.y, amp: m.amp, period: m.period, phase: m.phase || 0, vy: 0 })),
      // spinner: bar (capsule) of length len and thickness thick (wall heights) turning at speed rad/s
      spinners: (level.spinners || []).map(s => ({ x: s.x * A, y: s.y, len: s.len, thick: s.thick || 0.03,
                                                    speed: s.speed, a0: s.angle || 0, a: s.angle || 0 })),
      // bumper: round peg (radius in wall heights) that throws the ball back harder than it hit
      bumpers: (level.bumpers || []).map(p => ({ x: p.x * A, y: p.y, r: p.r || 0.05, hitT: -1 })),
      // breakable: wall that cracks on every real hit and breaks after crackLimit cracks
      breakables: (level.breakables || []).map(r => Object.assign(rect(r), { broken: false, cracks: 0 })),
      // light gate (door): opens while a shadow covers its switch (sw) or, with no switch, the door
      // itself; stays open gateHold s after the shadow leaves
      gates: (level.gates || []).map(r => Object.assign(rect(r), { open: false, covered: false, holdUntil: -1,
        sw: r.sw ? { x: r.sw.x * A, y: r.sw.y, r: r.sw.r || 0.06 } : null })),
      // light beam: lamp (emitter) shoots a beam at a receiver; while it arrives the door (a gate flagged
      // beam) stays shut. A shadow cell or the ball in the way cuts it and the door opens (hold s after it is restored)
      beams: [],
      portals: [], // pairs, filled below: { x, y, r, pair, other, cool }
    };
    (level.portals || []).forEach((p, i) => {
      const [a, b] = [p.a, p.b].map(e => ({ x: e.x * A, y: e.y, r: p.r || c.portalR, pair: i, cool: -1 }));
      a.other = b; b.other = a; world.portals.push(a, b);
    });
    for (const b of level.beams || []) {
      const door = Object.assign(rect(b.door), { open: false, covered: false, holdUntil: -1, sw: null, beam: true });
      world.gates.push(door);
      world.beams.push({ ex: b.emitter.x * A, ey: b.emitter.y, rx: b.receiver.x * A, ry: b.receiver.y, r: b.r || 0.045,
                         hold: b.hold ?? 2.0, door, lit: true, sx: b.receiver.x * A, sy: b.receiver.y });
    }
    // nothing floats: a wall block under every switch (solid, drawn as wall)
    for (const g of world.gates) if (g.sw) world.walls.push(switchBase(g.sw));
    return world;
  }

  const BASE = 0.03; // thickness of those support blocks, wall heights
  function switchBase(sw) { return { x: sw.x - sw.r * 1.1, y: sw.y + sw.r * 0.35, w: sw.r * 2.2, h: BASE, support: true }; }

  // portal pair (Paintsong): ball touching one comes out of the other, same direction and speed
  // (at least portalMin). Reported as hits of kind 'portal' (type in / out) for paint and sound.
  function updatePortals(world) {
    const b = world.ball, c = world.cfg, sp = Math.hypot(b.vx, b.vy);
    if (sp < 1e-6) return;
    for (const p of world.portals) {
      if (world.t < p.cool || Math.hypot(b.x - p.x, b.y - p.y) >= p.r) continue;
      const o = p.other, ux = b.vx / sp, uy = b.vy / sp, out = Math.max(sp, c.portalMin);
      world.hits.push({ kind: 'portal', type: 'in', obj: p, x: p.x, y: p.y, nx: -ux, ny: -uy, speed: sp });
      b.x = o.x + ux * (o.r + b.r + 0.005); b.y = o.y + uy * (o.r + b.r + 0.005);
      b.vx = ux * out; b.vy = uy * out;
      p.cool = o.cool = world.t + c.portalCool;
      world.hits.push({ kind: 'portal', type: 'out', obj: o, x: o.x, y: o.y, nx: ux, ny: uy, speed: sp });
      return;
    }
  }

  function resetBall(world) {
    const b = world.ball;
    b.x = world.level.start.x * world.A; b.y = world.level.start.y; b.vx = b.vy = 0;
    world.won = false;
    world.breakables.forEach(k => { k.broken = false; k.cracks = 0; });
    world.goals.forEach(g => { g.hit = false; g.hitT = -1; });
  }

  // --- light gates: covered = >= gateCover of the switch (or the door) is in shadow ------
  // runs once per new shadow frame
  function updateGates(world, shadow) {
    const { gw, gh, cells } = shadow, cw = world.A / gw, ch = 1 / gh;
    for (const g of world.gates) {
      if (g.beam) continue; // beam doors follow their beam (updateBeams)
      let n = 0, dark = 0;
      if (g.sw) { const o = overlap(shadow, world.A, g.sw.x, g.sw.y, g.sw.r); n = o.total; dark = o.count; }
      else for (let j = Math.floor(g.y / ch); j <= Math.min(gh - 1, Math.floor((g.y + g.h) / ch)); j++)
        for (let i = Math.floor(g.x / cw); i <= Math.min(gw - 1, Math.floor((g.x + g.w) / cw)); i++) { n++; dark += cells[j * gw + i]; }
      g.cover = n ? dark / n : 0;
      g.covered = n > 0 && g.cover >= world.cfg.gateCover;
      if (g.covered) g.holdUntil = world.t + world.cfg.gateHold;
    }
  }
  // --- light beams ----------------------------------------------------------------
  // March from the emitter to the receiver in half-cell steps; the first blocked shadow cell, or the ball,
  // stops the light. lit = it arrived. Runs every frame against the latest shadow (world.lastShadow).
  function updateBeams(world) {
    const sh = world.lastShadow, b = world.ball;
    for (const m of world.beams) {
      const dx = m.rx - m.ex, dy = m.ry - m.ey, len = Math.hypot(dx, dy), step = 1 / 90 / 2, n = Math.ceil(len / step);
      let stop = null;
      for (let i = 1; i <= n && !stop; i++) {
        const t = i / n, x = m.ex + dx * t, y = m.ey + dy * t;
        if (Math.hypot(x - b.x, y - b.y) < b.r) stop = { x, y };
        else if (sh) {
          const ci = Math.min(sh.gw - 1, Math.max(0, Math.floor(x / (world.A / sh.gw)))), cj = Math.min(sh.gh - 1, Math.max(0, Math.floor(y * sh.gh)));
          if (sh.cells[cj * sh.gw + ci]) stop = { x, y };
        }
      }
      m.lit = !stop; m.sx = stop ? stop.x : m.rx; m.sy = stop ? stop.y : m.ry;
      m.door.covered = !m.lit; // cut = like a covered switch: door open, and held open for `hold` s after
      if (!m.lit) m.door.holdUntil = world.t + m.hold;
    }
  }
  // every frame: open while covered, during the hold, and never close on top of the ball
  function settleGates(world) {
    const b = world.ball;
    for (const g of world.gates) {
      const ballIn = b.x + b.r > g.x && b.x - b.r < g.x + g.w && b.y + b.r > g.y && b.y - b.r < g.y + g.h;
      g.open = g.covered || world.t < g.holdUntil || (g.open && ballIn);
    }
  }

  // --- shadow -----------------------------------------------------------------------
  // blocked cells whose centres fall inside the circle; returns {count, total, cx, cy}
  function overlap(shadow, A, x, y, r) {
    const { gw, gh, cells } = shadow, cw = A / gw, ch = 1 / gh;
    const i0 = Math.max(0, Math.floor((x - r) / cw)), i1 = Math.min(gw - 1, Math.floor((x + r) / cw));
    const j0 = Math.max(0, Math.floor((y - r) / ch)), j1 = Math.min(gh - 1, Math.floor((y + r) / ch));
    let count = 0, total = 0, sx = 0, sy = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = (i + 0.5) * cw, py = (j + 0.5) * ch;
      if ((px - x) ** 2 + (py - y) ** 2 > r * r) continue;
      total++;
      if (cells[j * gw + i]) { count++; sx += px; sy += py; }
    }
    return { count, total, cx: count ? sx / count : x, cy: count ? sy / count : y };
  }

  // nearest lit cell centre to (x, y), searched in growing rings
  function nearestLit(shadow, A, x, y) {
    const { gw, gh, cells } = shadow, cw = A / gw, ch = 1 / gh;
    const ci = Math.min(gw - 1, Math.max(0, Math.floor(x / cw))), cj = Math.min(gh - 1, Math.max(0, Math.floor(y / ch)));
    for (let d = 1; d < Math.max(gw, gh); d++) {
      let best = null, bestD = Infinity;
      for (let j = cj - d; j <= cj + d; j++) for (let i = ci - d; i <= ci + d; i++) {
        if (i < 0 || j < 0 || i >= gw || j >= gh || cells[j * gw + i]) continue;
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== d) continue; // ring only
        const dd = (i - ci) ** 2 + (j - cj) ** 2;
        if (dd < bestD) { bestD = dd; best = { x: (i + 0.5) * cw, y: (j + 0.5) * ch }; }
      }
      if (best) return best;
    }
    return null;
  }

  // centroid of shadow cells within R of (x, y)
  function localCentroid(cells, gw, gh, A, x, y, R) {
    const cw = A / gw, ch = 1 / gh;
    const i0 = Math.max(0, Math.floor((x - R) / cw)), i1 = Math.min(gw - 1, Math.floor((x + R) / cw));
    const j0 = Math.max(0, Math.floor((y - R) / ch)), j1 = Math.min(gh - 1, Math.floor((y + R) / ch));
    let n = 0, sx = 0, sy = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (!cells[j * gw + i]) continue;
      const px = (i + 0.5) * cw, py = (j + 0.5) * ch;
      if ((px - x) ** 2 + (py - y) ** 2 > R * R) continue;
      n++; sx += px; sy += py;
    }
    return { n, x: n ? sx / n : 0, y: n ? sy / n : 0 };
  }

  // How fast the shadow near the ball is moving: centroid shift of the local shadow since the
  // previous camera frame. Ignored when the amount of shadow changes a lot (a hand entering or
  // leaving the window drags the centroid without real motion).
  function shadowVelocity(world, shadow, dt) {
    const b = world.ball, R = world.cfg.window, prev = world.prevCells;
    if (!prev) return null;
    const cur = localCentroid(shadow.cells, shadow.gw, shadow.gh, world.A, b.x, b.y, R);
    const old = localCentroid(prev, shadow.gw, shadow.gh, world.A, b.x, b.y, R);
    if (cur.n < 6 || old.n < 6) return null;
    if (Math.abs(cur.n - old.n) > 0.6 * Math.max(cur.n, old.n)) return null;
    return { vx: (cur.x - old.x) / dt, vy: (cur.y - old.y) / dt, cur, old };
  }

  // Shadow vs ball, once per new camera frame. With every tuning option off this is exactly the
  // version from the first wall test; each option (cfg.swipe / flick / predict) is a separate switch.
  function shadowPush(world, shadow, dt) {
    const b = world.ball, A = world.A, c = world.cfg;
    const sv = c.swipe || c.flick || c.predict > 0 || c.aim ? shadowVelocity(world, shadow, dt) : null;
    const svSp = sv ? Math.hypot(sv.vx, sv.vy) : 0, aimOn = c.aim && svSp > c.aimMin;
    world.shadowV = sv ? { vx: sv.vx, vy: sv.vy } : null; // collideShadow treats the shadow as a wall moving this fast
    world.prevCells = Uint8Array.from(shadow.cells);
    // prediction: where will the shadow be up to `predict` s from now? Moving the shadow forward is
    // the same as moving the ball back along the shadow's motion; take the first point of contact.
    let ox = 0, oy = 0;
    if (sv && c.predict > 0) {
      for (let k = 1; k <= 8; k++) {
        const t = (c.predict * k) / 8;
        if (overlap(shadow, A, b.x - sv.vx * t, b.y - sv.vy * t, b.r).count) { ox = -sv.vx * t; oy = -sv.vy * t; break; }
      }
    }
    const bx = b.x + ox, by = b.y + oy;
    const o = overlap(shadow, A, bx, by, b.r);

    if (!o.count) {
      if (!c.swipe || !sv) return;
      // swipe-through: hand on one side of the ball last frame, past it now
      const sp = Math.hypot(sv.vx, sv.vy);
      if (sp < c.flickMin) return;
      const ux = sv.vx / sp, uy = sv.vy / sp;
      const before = (b.x - sv.old.x) * ux + (b.y - sv.old.y) * uy;
      const after = (b.x - sv.cur.x) * ux + (b.y - sv.cur.y) * uy;
      const off = Math.abs(-(b.x - sv.old.x) * uy + (b.y - sv.old.y) * ux);
      if (before > 0 && after < 0 && off < b.r + 0.06) {
        b.vx = sv.vx * c.pushGain; b.vy = sv.vy * c.pushGain;
        capSpeed(b, c.maxSpeed);
      }
      return;
    }

    if (o.count >= o.total * 0.9) {
      // swallowed (a fast swipe covers the ball between camera frames): pop out at the
      // nearest lit spot, moving that way as fast as it had to jump
      if (aimOn) { // march along the hand's motion to the first clear spot: the ball goes where the hand pushes
        const ux = sv.vx / svSp, uy = sv.vy / svSp, stepLen = 1 / shadow.gh / 2;
        for (let s = stepLen; s < 0.5; s += stepLen)
          if (overlap(shadow, A, bx + ux * s, by + uy * s, b.r).count <= 2) {
            b.x += ux * s; b.y += uy * s;
            const v = Math.max(svSp, s / Math.max(dt, 1e-3)) * c.pushGain; b.vx = ux * v; b.vy = uy * v;
            capSpeed(b, c.maxSpeed); return;
          }
      }
      const p = nearestLit(shadow, A, bx, by);
      if (!p) { b.vx = b.vy = 0; return; }
      const jx = p.x - bx, jy = p.y - by, k = c.pushGain / Math.max(dt, 1e-3);
      b.x = p.x - ox; b.y = p.y - oy;
      if (c.flick && sv && Math.hypot(sv.vx, sv.vy) > Math.hypot(jx, jy) / dt) { b.vx = sv.vx * c.pushGain; b.vy = sv.vy * c.pushGain; }
      else { b.vx = jx * k; b.vy = jy * k; }
      capSpeed(b, c.maxSpeed);
      return;
    }
    let dx = bx - o.cx, dy = by - o.cy, len = Math.hypot(dx, dy);
    if (len < 1e-9) { dx = 0; dy = -1; len = 1; }
    dx /= len; dy /= len;
    // the covered patch can point the wrong way (thin arm across the ball, or the ball half swallowed
    // after camera lag): when the hand is clearly moving, deep or contrary pushes follow the hand
    if (aimOn && (o.count > o.total * 0.5 || dx * sv.vx + dy * sv.vy < 0)) { dx = sv.vx / svSp; dy = sv.vy / svSp; }
    // smallest shift along the push direction that clears the shadow (cell-sized steps)
    const stepLen = 1 / shadow.gh / 2;
    let s = 0;
    while (s < b.r * 2.5 && overlap(shadow, A, bx + dx * s, by + dy * s, b.r).count) s += stepLen;
    b.x += dx * s; b.y += dy * s;
    // moving into the shadow: bounce off it like a wall
    const vn = b.vx * dx + b.vy * dy;
    if (vn < 0) { b.vx -= (1 + c.restitution) * vn * dx; b.vy -= (1 + c.restitution) * vn * dy; }
    const edge = s / Math.max(dt, 1e-3);
    if (c.flick) { // hit speed = how fast the shadow moves that way, or at least the push depth
      const moving = sv ? Math.max(0, sv.vx * dx + sv.vy * dy) : 0;
      const target = Math.max(edge, moving) * c.pushGain, along = b.vx * dx + b.vy * dy;
      if (along < target) { b.vx += (target - along) * dx; b.vy += (target - along) * dy; }
    } else { // original: inherit the shadow edge's speed (it just advanced s in dt)
      b.vx += dx * edge * c.pushGain; b.vy += dy * edge * c.pushGain;
    }
    capSpeed(b, c.maxSpeed);
  }

  // --- walls ------------------------------------------------------------------------
  function capSpeed(b, max) {
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > max) { b.vx *= max / sp; b.vy *= max / sp; }
  }

  // ball vs rectangle: outward normal (nx, ny) and how far to move the ball out, or null
  function rectContact(b, R) {
    const cx = Math.max(R.x, Math.min(b.x, R.x + R.w)), cy = Math.max(R.y, Math.min(b.y, R.y + R.h));
    const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy);
    if (d >= b.r) return null;
    if (d < 1e-9) { // centre inside: leave by the nearest side
      const opts = [[b.x - R.x, -1, 0], [R.x + R.w - b.x, 1, 0], [b.y - R.y, 0, -1], [R.y + R.h - b.y, 0, 1]];
      opts.sort((a, z) => a[0] - z[0]);
      return { nx: opts[0][1], ny: opts[0][2], push: opts[0][0] + b.r };
    }
    return { nx: dx / d, ny: dy / d, push: b.r - d };
  }

  // move the ball out along n and reflect its velocity relative to a surface moving at (svx, svy)
  function resolve(b, k, svx, svy, e) {
    b.x += k.nx * k.push; b.y += k.ny * k.push;
    const rvx = b.vx - svx, rvy = b.vy - svy, vn = rvx * k.nx + rvy * k.ny;
    if (vn < 0) { b.vx = rvx - (1 + e) * vn * k.nx + svx; b.vy = rvy - (1 + e) * vn * k.ny + svy; return -vn; }
    return 0;
  }

  // report an impact (contact point = ball edge facing the surface); too-gentle ones are ignored
  function hit(world, kind, obj, k, speed) {
    if (!(speed >= world.cfg.hitMin)) return;
    const b = world.ball;
    world.hits.push({ kind, obj, x: b.x - k.nx * b.r, y: b.y - k.ny * b.r, nx: k.nx, ny: k.ny, speed });
  }

  function collideRect(world, kind, R, wallVy) {
    const b = world.ball, k = rectContact(b, R);
    if (!k) return;
    hit(world, kind, R, k, resolve(b, k, 0, wallVy, world.cfg.restitution));
  }

  // spinner: a rotating capsule; the contact point moves at omega x r
  function spinnerEnds(s) {
    const hx = Math.cos(s.a) * s.len / 2, hy = Math.sin(s.a) * s.len / 2;
    return [s.x - hx, s.y - hy, s.x + hx, s.y + hy];
  }
  function collideSpinner(world, s) {
    const b = world.ball;
    const [x1, y1, x2, y2] = spinnerEnds(s), ex = x2 - x1, ey = y2 - y1;
    const t = Math.max(0, Math.min(1, ((b.x - x1) * ex + (b.y - y1) * ey) / (ex * ex + ey * ey)));
    const px = x1 + ex * t, py = y1 + ey * t;
    let dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy);
    const reach = b.r + s.thick / 2;
    if (d >= reach) return;
    if (d < 1e-9) { dx = -ey; dy = ex; d = Math.hypot(dx, dy); }
    const k = { nx: dx / d, ny: dy / d, push: reach - Math.min(d, reach) };
    hit(world, 'spinner', s, k, resolve(b, k, -s.speed * (py - s.y), s.speed * (px - s.x), world.cfg.restitution));
  }

  // bumper: bounce off and leave faster than you came in
  function collideBumper(world, p) {
    const b = world.ball, c = world.cfg, t = world.t;
    const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy), reach = b.r + p.r;
    if (d >= reach || d < 1e-9) return;
    const nx = dx / d, ny = dy / d;
    b.x = p.x + nx * reach; b.y = p.y + ny * reach;
    const vn = b.vx * nx + b.vy * ny;
    if (vn >= 0) return;
    const sp = Math.hypot(b.vx, b.vy);
    hit(world, 'bumper', p, { nx, ny }, -vn);
    b.vx -= 2 * vn * nx; b.vy -= 2 * vn * ny;
    const out = Math.min(c.maxSpeed, Math.max(sp * c.bumperBoost, c.bumperMin));
    const k = out / Math.max(Math.hypot(b.vx, b.vy), 1e-9);
    b.vx *= k; b.vy *= k;
    p.hitT = t;
  }

  // breakable: every real hit cracks it, the hit after crackLimit breaks it (ball goes on, a bit slower).
  // No one-shot smash, however hard (Russell 2026-10-07: blasting through defeats the point)
  function collideBreakable(world, R) {
    const b = world.ball, c = world.cfg, t = world.t;
    if (R.broken) return;
    const k = rectContact(b, R);
    if (!k) return;
    const impact = -(b.vx * k.nx + b.vy * k.ny);
    if (impact > 0.15 && t - (R.crackT ?? -1) > 0.3) {
      if (R.cracks >= c.crackLimit) { R.broken = true; hit(world, 'breakable', R, k, impact); b.vx *= 0.75; b.vy *= 0.75; return; }
      R.cracks++; R.crackT = t;
    }
    hit(world, 'breakable', R, k, resolve(b, k, 0, 0, c.restitution));
  }

  // between camera frames the last shadow is a solid obstacle: bounce off it like a wall moving at the
  // shadow's speed. Only when the ball is closing in on it: a hand running ahead of the ball it just
  // hit is left alone (the camera picture is stale, the real hand is already further on)
  function collideShadow(world) {
    const b = world.ball, c = world.cfg, sh = world.lastShadow;
    if (!c.solid || !sh) return;
    const o = overlap(sh, world.A, b.x, b.y, b.r);
    if (!o.count || o.count >= o.total * 0.9) return; // swallowed: shadowPush deals with it on the next frame
    let dx = b.x - o.cx, dy = b.y - o.cy; const len = Math.hypot(dx, dy);
    if (len < 1e-9) return;
    dx /= len; dy /= len;
    const sv = world.shadowV || { vx: 0, vy: 0 };
    const vn = (b.vx - sv.vx) * dx + (b.vy - sv.vy) * dy;
    if (vn >= 0) return;
    const stepLen = 1 / sh.gh / 4;
    let s = 0;
    while (s < b.r && overlap(sh, world.A, b.x + dx * s, b.y + dy * s, b.r).count) s += stepLen;
    b.x += dx * s; b.y += dy * s;
    b.vx -= (1 + c.restitution) * vn * dx; b.vy -= (1 + c.restitution) * vn * dy;
    capSpeed(b, c.maxSpeed);
  }

  function substep(world, h) {
    const b = world.ball, c = world.cfg;
    world.t += h;
    for (const m of world.movers) { const p = moverPos(m, world.t); m.y = p.y; m.vy = p.vy; }
    for (const sp of world.spinners) sp.a = sp.a0 + sp.speed * world.t;
    const drag = Math.pow(0.5, h / c.dragHalfLife);
    b.vx *= drag; b.vy *= drag;
    b.x += b.vx * h; b.y += b.vy * h;
    collideShadow(world);
    updatePortals(world);
    for (const R of world.walls) collideRect(world, 'wall', R, 0);
    for (const m of world.movers) collideRect(world, 'mover', m, m.vy);
    for (const g of world.gates) if (!g.open) collideRect(world, 'gate', g, 0);
    for (const k of world.breakables) collideBreakable(world, k);
    for (const sp of world.spinners) collideSpinner(world, sp);
    for (const p of world.bumpers) collideBumper(world, p);
    // screen edges bounce too, and report a hit (kind 'edge') so they get a note
    const E = world.edges, edgeHit = (o, nx, ny, v) => hit(world, 'edge', o, { nx, ny }, v);
    if (b.x < b.r) { b.x = b.r; edgeHit(E.l, 1, 0, Math.max(0, -b.vx)); b.vx = Math.abs(b.vx) * c.restitution; }
    if (b.x > world.A - b.r) { b.x = world.A - b.r; edgeHit(E.r, -1, 0, Math.max(0, b.vx)); b.vx = -Math.abs(b.vx) * c.restitution; }
    if (b.y < b.r) { b.y = b.r; edgeHit(E.t, 0, 1, Math.max(0, -b.vy)); b.vy = Math.abs(b.vy) * c.restitution; }
    if (b.y > 1 - b.r) { b.y = 1 - b.r; edgeHit(E.b, 0, -1, Math.max(0, b.vy)); b.vy = -Math.abs(b.vy) * c.restitution; }
    capSpeed(b, c.maxSpeed);
  }

  // one display frame: shadow push (only pass a shadow when it is new; shadowDt = time since the
  // previous shadow, since a camera updates slower than the display), then fixed substeps
  function step(world, dt, shadow, shadowDt) {
    dt = Math.min(dt, 0.1);
    world.hits = [];
    if (shadow) world.lastShadow = shadow;
    updateBeams(world);
    if (shadow) { updateGates(world, shadow); shadowPush(world, shadow, Math.min(shadowDt || dt, 0.1)); }
    settleGates(world);
    const n = Math.max(1, Math.ceil(dt / world.cfg.substep));
    for (let i = 0; i < n; i++) substep(world, dt / n);
    const b = world.ball;
    for (const g of world.goals) {
      if (g.period) { const s = Math.sin((2 * Math.PI * world.t) / g.period + g.phase); g.x = g.x0 + g.dx * s; g.y = g.y0 + g.dy * s; }
      if (!g.hit && Math.hypot(b.x - g.x, b.y - g.y) < g.r) { g.hit = true; g.hitT = world.t; }
    }
    if (!world.won && world.goals.every(g => g.hit)) world.won = true;
    return world;
  }

  const api = { CFG, switchBase, createWorld, resetBall, step, moverPos, overlap, nearestLit, spinnerEnds };
  if (typeof module !== 'undefined') module.exports = api; else root.Physics = api;
})(this);
