// node test.js — levels, physics and shadow reader checks.
const assert = require('assert');
const LEVELS = require('./levels.js');
const P = require('./physics.js');
const S = require('./shadow.js');
const A = 16 / 9, GH = 90, GW = Math.round(GH * A);
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ', name); };

const emptyGrid = () => ({ gw: GW, gh: GH, cells: new Uint8Array(GW * GH) });
// paint a filled world-space rectangle into a grid
function paintRect(g, x0, y0, x1, y1) {
  const cw = A / g.gw, ch = 1 / g.gh;
  for (let j = 0; j < g.gh; j++) for (let i = 0; i < g.gw; i++) {
    const x = (i + 0.5) * cw, y = (j + 0.5) * ch;
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) g.cells[j * g.gw + i] = 1;
  }
  return g;
}

// ---------------- levels ----------------
ok('every level: start and goal in open space, goal reachable', () => {
  assert(LEVELS.length === 28, 'expected 28 levels');
  const r = P.CFG.radius, CS = 0.01, gw = Math.ceil(A / CS), gh = Math.ceil(1 / CS);
  for (const L of LEVELS) {
    // walls and bumpers block; movers, spinners, breakables and light gates can be got past
    const blocked = (x, y) => x < r || y < r || x > A - r || y > 1 - r || L.walls.some(w =>
      x > w.x * A - r && x < (w.x + w.w) * A + r && y > w.y - r && y < w.y + w.h + r) ||
      (L.bumpers || []).some(p => Math.hypot(x - p.x * A, y - p.y) < p.r + r);
    const sx = L.start.x * A, sy = L.start.y, goals = L.goals || [L.goal];
    assert(!blocked(sx, sy), L.name + ': start blocked');
    for (const G of goals) assert(!blocked(G.x * A, G.y), L.name + ': goal blocked');
    // portals jump the flood fill to their other end
    const mouths = (L.portals || []).flatMap(p => [[p.a, p.b], [p.b, p.a]]);
    // flood fill from start; movers count as passable (they move out of the way)
    const seen = new Uint8Array(gw * gh), q = [[Math.floor(sx / CS), Math.floor(sy / CS)]];
    const reached = new Set();
    while (q.length) {
      const [i, j] = q.pop();
      if (i < 0 || j < 0 || i >= gw || j >= gh || seen[j * gw + i]) continue;
      seen[j * gw + i] = 1;
      const x = (i + 0.5) * CS, y = (j + 0.5) * CS;
      if (blocked(x, y)) continue;
      goals.forEach((G, k) => { if (Math.hypot(x - G.x * A, y - G.y) < G.r) reached.add(k); });
      for (const [m, o] of mouths) if (Math.hypot(x - m.x * A, y - m.y) < 0.04) q.push([Math.floor(o.x * A / CS), Math.floor(o.y / CS)]);
      q.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    }
    assert(reached.size === goals.length, L.name + ': a target is unreachable');
  }
});

ok('support blocks under switches never cover a start or a target', () => {
  for (const L of LEVELS) {
    const w = P.createWorld(L, A), pts = [w.ball, ...w.goals];
    for (const R of w.walls.filter(R => R.support)) for (const q of pts)
      assert(!(q.x > R.x - 0.04 && q.x < R.x + R.w + 0.04 && q.y > R.y - 0.04 && q.y < R.y + R.h + 0.04), L.name + ': support block on start/target');
  }
});

ok('portals sit in open space (not in a wall, start or target)', () => {
  for (const L of LEVELS) {
    const w = P.createWorld(L, A);
    for (const p of w.portals) {
      for (const R of w.walls) assert(!(p.x > R.x - p.r && p.x < R.x + R.w + p.r && p.y > R.y - p.r && p.y < R.y + R.h + p.r), L.name + ': portal touches a wall');
      for (const q of [w.ball, ...w.goals]) assert(Math.hypot(p.x - q.x, p.y - q.y) > p.r + 0.08, L.name + ': portal on start/target');
    }
  }
});

ok('movers leave a gap the ball fits through at both extremes', () => {
  for (const L of LEVELS) for (const m of L.movers) {
    const top = m.y - m.amp, bottom = m.y + m.amp; // mover top edge range
    // gap = space above the mover at its lowest, or below it at its highest, inside its barrier
    const barrier = L.walls.filter(w => Math.abs(w.x - m.x) < 1e-9);
    const gapTop = Math.min(...barrier.map(w => w.y + w.h).filter(v => v <= top + 1e-9));
    const gapBottom = Math.max(...barrier.map(w => w.y).filter(v => v >= top + m.h - 1e-9));
    assert(bottom - gapTop > 2 * P.CFG.radius * 1.2, L.name + ': no room above mover');
    assert(gapBottom - (top + m.h) > 2 * P.CFG.radius * 1.2, L.name + ': no room below mover');
  }
});

// ---------------- physics ----------------
const open = { name: 't', start: { x: 0.5, y: 0.5 }, goal: { x: 0.95, y: 0.95, r: 0.01 }, walls: [], movers: [] };

ok('shadow sweeping in from the left pushes the ball right', () => {
  const w = P.createWorld(open, A), b = w.ball, x0 = b.x - b.r - 0.05;
  for (let f = 0; f < 10; f++) {
    const edge = x0 + f * 0.012; // shadow edge advancing 0.012 per frame
    P.step(w, 1 / 60, paintRect(emptyGrid(), 0, 0, edge, 1));
  }
  assert(b.vx > 0.2, 'vx=' + b.vx);
  assert(Math.abs(b.vy) < 0.15, 'vy=' + b.vy);
});

ok('faster sweep gives a faster ball', () => {
  const speedAfter = perFrame => {
    const w = P.createWorld(open, A), b = w.ball, x0 = b.x - b.r - 0.04;
    for (let f = 0; f < 8; f++) P.step(w, 1 / 60, paintRect(emptyGrid(), 0, 0, x0 + f * perFrame, 1));
    return Math.hypot(b.vx, b.vy);
  };
  assert(speedAfter(0.025) > speedAfter(0.008) * 1.5);
});

ok('ball swallowed by a shadow pops out to a lit spot', () => {
  const w = P.createWorld(open, A), b = w.ball;
  const g = paintRect(emptyGrid(), b.x - 0.2, b.y - 0.2, b.x + 0.2, b.y + 0.2);
  P.step(w, 1 / 60, g);
  assert.strictEqual(P.overlap(g, A, b.x, b.y, 0.001).count, 0, 'ball centre still in shadow');
});

ok('fast swipe that covers the ball in one camera frame still smacks it forward', () => {
  const w = P.createWorld(open, A), b = w.ball, x0 = b.x;
  P.step(w, 1 / 30, paintRect(emptyGrid(), 0, 0, x0 - b.r - 0.01, 1));
  P.step(w, 1 / 30, paintRect(emptyGrid(), 0, 0, x0 + b.r * 0.95, 1)); // jumped across the ball
  assert(b.vx > 0.5, 'vx=' + b.vx);
});

ok('static shadow: ball rolling into it bounces back', () => {
  const w = P.createWorld(open, A), b = w.ball;
  b.vx = 1;
  const g = paintRect(emptyGrid(), b.x + 0.08, 0, A, 1);
  for (let f = 0; f < 30; f++) P.step(w, 1 / 60, g);
  assert(b.vx < 0, 'vx=' + b.vx);
  assert(b.x < w.ball.x + 0.08 + 1e-9);
});

ok('bounces off walls, never tunnels at max speed', () => {
  const L = { name: 't', start: { x: 0.2, y: 0.5 }, goal: { x: 0.95, y: 0.95, r: 0.01 },
              walls: [{ x: 0.5, y: 0, w: 0.02, h: 1 }], movers: [] };
  const w = P.createWorld(L, A), b = w.ball;
  b.vx = 50; // way over the cap
  for (let f = 0; f < 120; f++) { P.step(w, 1 / 60, null); assert(b.x < 0.5 * A, 'tunnelled to ' + b.x); }
  assert(b.vx <= 0 || b.x < 0.5 * A - b.r);
});

ok('moving wall: ball is never left inside it, and gets carried', () => {
  const L = { name: 't', start: { x: 0.5, y: 0.4 }, goal: { x: 0.95, y: 0.95, r: 0.01 }, walls: [],
              movers: [{ x: 0.45, y: 0.55, w: 0.1, h: 0.1, amp: 0.2, period: 2, phase: Math.PI }] };
  const w = P.createWorld(L, A), b = w.ball;
  let maxUp = 0;
  for (let f = 0; f < 240; f++) {
    P.step(w, 1 / 60, null);
    const m = w.movers[0];
    const inside = b.x > m.x && b.x < m.x + m.w && b.y > m.y && b.y < m.y + m.h;
    assert(!inside, 'ball inside mover at frame ' + f);
    maxUp = Math.max(maxUp, -b.vy);
  }
  assert(maxUp > 0.1, 'mover never pushed the ball');
});

ok('goal detection', () => {
  const L = { name: 't', start: { x: 0.5, y: 0.5 }, goal: { x: 0.5, y: 0.5, r: 0.05 }, walls: [], movers: [] };
  const w = P.createWorld(L, A);
  P.step(w, 1 / 60, null);
  assert(w.won);
});

// ---------------- shadow reader ----------------
const camW = 320, camH = 240;
function frame(fn) { // fn(x, y) -> [r,g,b]
  const f = new Uint8ClampedArray(camW * camH * 4);
  for (let y = 0; y < camH; y++) for (let x = 0; x < camW; x++) {
    const [r, g, b] = fn(x, y), o = (y * camW + x) * 4;
    f[o] = r; f[o + 1] = g; f[o + 2] = b; f[o + 3] = 255;
  }
  return f;
}
// a tilted projection quad in camera space
const corners = [{ x: 60, y: 40 }, { x: 270, y: 55 }, { x: 255, y: 200 }, { x: 50, y: 190 }];
const Hw2c = S.homography([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }], corners);
const Hc2w = S.homography(corners, [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }]);
const wallUV = (x, y) => S.apply(Hc2w, { x, y });
const inWall = p => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
// white reference with vignetting: dimmer toward the wall's left edge
const whiteAt = (x, y) => { const p = wallUV(x, y); return inWall(p) ? 120 + 120 * p.x : 20; };
const WHITE = frame((x, y) => { const v = whiteAt(x, y); return [v, v, v]; });
const BLACK = frame(() => [15, 15, 15]);
// "game" frame: lit wall at 80% of white, slightly tinted
const game = (x, y) => { const v = 15 + (whiteAt(x, y) - 15) * 0.8; return [v, v * 0.95, v * 0.9]; };

ok('homography round-trips', () => {
  const p = S.apply(Hc2w, S.apply(Hw2c, { x: 0.3, y: 0.7 }));
  assert(Math.abs(p.x - 0.3) < 1e-6 && Math.abs(p.y - 0.7) < 1e-6);
});

ok('auto-calibration finds the projected quad corners', () => {
  const found = S.findCorners(WHITE, BLACK, camW, camH);
  assert(found, 'no quad found');
  found.forEach((p, k) => assert(Math.hypot(p.x - corners[k].x, p.y - corners[k].y) < 8, `corner ${k} off: ${JSON.stringify(p)}`));
});

const sampler = S.makeSampler(corners, camW, camH, GW, GH);
const ref = { white: S.cellColors(WHITE, sampler), black: S.cellColors(BLACK, sampler) };
const count = g => g.cells.reduce((s, v) => s + v, 0);
const cellAt = (u, v) => Math.floor(v * GH) * GW + Math.floor(u * GW);

ok('lit game frame (incl. dim vignetted side) reads as no shadow, both modes', () => {
  const f = frame(game);
  assert.strictEqual(count(S.classify(f, sampler, ref, { mode: 'wall' })), 0);
  assert.strictEqual(count(S.classify(f, sampler, ref, { mode: 'projector' })), 0);
});

// a blob in wall coords u 0.2..0.4, v 0.3..0.6 painted with colour fn
const blob = paint => frame((x, y) => {
  const p = wallUV(x, y);
  return p.x > 0.2 && p.x < 0.4 && p.y > 0.3 && p.y < 0.6 ? paint(x, y) : game(x, y);
});

ok('dark shadow lands on the right wall cells (tilted camera)', () => {
  const g = S.classify(blob(() => [18, 18, 18]), sampler, ref, { mode: 'wall' });
  assert(g.cells[cellAt(0.3, 0.45)], 'centre of shadow not blocked');
  assert(!g.cells[cellAt(0.6, 0.45)], 'lit area blocked');
  assert(!g.cells[cellAt(0.3, 0.8)], 'below shadow blocked');
});

ok('projector mode: bright body (closer to the lens) counts, wall mode ignores it', () => {
  const f = blob(() => [255, 240, 230]);
  assert(S.classify(f, sampler, ref, { mode: 'projector' }).cells[cellAt(0.25, 0.45)], 'bright blob missed');
  assert(!S.classify(f, sampler, ref, { mode: 'wall' }).cells[cellAt(0.25, 0.45)]);
});

ok('cleanup drops single-cell specks', () => {
  const g = emptyGrid(); g.cells[cellAt(0.5, 0.5)] = 1;
  assert.strictEqual(count(S.clean(g)), 0);
});

// ---------------- solid colours (projected brightness per cell) ----------------
// paint wall region u0..u1, v0..v1 at projected brightness `lum` (as the camera would see it)
const projected = (lum, u0, u1, v0, v1, extra) => frame((x, y) => {
  const p = wallUV(x, y);
  if (extra) { const e = extra(p); if (e) return e; }
  const l = p.x > u0 && p.x < u1 && p.y > v0 && p.y < v1 ? lum : 0.9;
  const v = 15 + (whiteAt(x, y) - 15) * l; return [v, v, v];
});
const expFor = (lum, u0, u1, v0, v1) => {
  const e = S.makeExpected(GW, GH, 1), m = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const u = (i + 0.5) / GW, v = (j + 0.5) / GH;
    m[j * GW + i] = u > u0 && u < u1 && v > v0 && v < v1 ? lum : 0.9;
  }
  e.push(m); return e;
};

ok('solid dark-ish shapes (red ball, blue wall) are not read as shadow', () => {
  const f = projected(0.4, 0.4, 0.6, 0.3, 0.7), e = expFor(0.4, 0.4, 0.6, 0.3, 0.7);
  assert.strictEqual(count(S.classify(f, sampler, ref, { mode: 'projector', expLo: e.lo, expHi: e.hi })), 0);
  // without telling it what was drawn, the old logic would have called it shadow
  assert(count(S.classify(f, sampler, ref, { mode: 'projector' })) > 0);
});

ok('a real shadow over a solid shape still counts', () => {
  const f = projected(0.4, 0.4, 0.6, 0.3, 0.7, p => (p.x > 0.45 && p.x < 0.55 && p.y > 0.4 && p.y < 0.6 ? [16, 16, 16] : null));
  const e = expFor(0.4, 0.4, 0.6, 0.3, 0.7);
  assert(S.classify(f, sampler, ref, { mode: 'wall', expLo: e.lo, expHi: e.hi }).cells[cellAt(0.5, 0.5)]);
});

ok('camera lag: a shape that just moved away leaves no ghost shadow', () => {
  const e = S.makeExpected(GW, GH, 12), m = new Float32Array(GW * GH);
  const paint = (u0) => { for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const u = (i + 0.5) / GW, v = (j + 0.5) / GH; m[j * GW + i] = u > u0 && u < u0 + 0.05 && v > 0.45 && v < 0.55 ? 0.4 : 0.9; } };
  paint(0.3); e.push(m); paint(0.5); e.push(m);            // game moved the ball from 0.3 to 0.5
  const f = projected(0.4, 0.3, 0.35, 0.45, 0.55);          // camera still shows it at 0.3
  assert.strictEqual(count(S.classify(f, sampler, ref, { mode: 'projector', expLo: e.lo, expHi: e.hi })), 0);
});


// ---------------- tuning switches (each off by default) ----------------
const hand = (cx, cy, s = 0.05) => paintRect(emptyGrid(), cx - s, cy - s, cx + s, cy + s);
const tuned = opts => P.createWorld(open, A, opts);

ok('switch solid: a fast ball cannot fly through a thin arm between camera frames (and does when off)', () => {
  for (const on of [true, false]) {
    const w = tuned({ solid: on, aim: false }), b = w.ball, bar = b.x + 0.15;
    const arm = paintRect(emptyGrid(), bar, 0, bar + 0.02, 1);
    b.vx = 2.2;
    P.step(w, 1 / 60, arm, 1 / 15);                              // one camera picture, then 30 display frames without a new one
    for (let f = 0; f < 30; f++) P.step(w, 1 / 60, null);
    assert(on ? b.x < bar : b.x > bar, `solid ${on}: x=${b.x.toFixed(3)} bar=${bar.toFixed(3)}`);
  }
});

ok('switch aim: hand sweeping right over the ball sends it right, not out the nearest gap (left)', () => {
  for (const on of [true, false]) {
    const w = tuned({ aim: on, solid: false }), b = w.ball, x0 = b.x;
    P.step(w, 1 / 30, hand(x0 - 0.09, b.y), 1 / 30);
    P.step(w, 1 / 30, hand(x0 + 0.02, b.y), 1 / 30);
    assert(on ? b.vx > 0 : b.vx < 0, `aim ${on}: vx=${b.vx}`);
  }
});

ok('switch swipe: hand jumping past the ball between frames hits it (and does nothing when off)', () => {
  for (const on of [true, false]) {
    const w = tuned({ swipe: on }), b = w.ball;
    P.step(w, 1 / 30, hand(b.x - 0.12, b.y), 1 / 30);
    P.step(w, 1 / 30, hand(b.x + 0.12, b.y), 1 / 30);
    assert(on ? b.vx > 0.5 : b.vx === 0, `swipe ${on}: vx=${b.vx}`);
  }
});

ok('switch swipe: a hand moving away never kicks', () => {
  const w = tuned({ swipe: true }), b = w.ball;
  P.step(w, 1 / 30, hand(b.x - 0.1, b.y), 1 / 30);
  P.step(w, 1 / 30, hand(b.x - 0.16, b.y), 1 / 30);
  assert.strictEqual(b.vx, 0);
});

ok('switch flick: hand speed sets ball speed (same overlap depth)', () => {
  const run = (speed, flick) => {
    const w = tuned({ flick }), b = w.ball, touch = b.x - b.r - 0.05 + 0.02;
    P.step(w, 1 / 30, hand(touch - speed / 30, b.y), 1 / 30);
    P.step(w, 1 / 30, hand(touch, b.y), 1 / 30);
    return b.vx;
  };
  assert(run(3, true) > run(0.5, true) * 1.5, 'flick on should separate fast from slow');
});

ok('switch predict: an approaching hand touches the ball one frame earlier', () => {
  const touched = predict => {
    const w = tuned({ predict }), b = w.ball, x = b.x;
    P.step(w, 1 / 30, hand(x - 0.13, b.y), 1 / 30);
    P.step(w, 1 / 30, hand(x - 0.09, b.y), 1 / 30); // edge still 0.01 short of the ball
    return b.vx > 0;
  };
  assert(touched(0.1) && !touched(0));
});

ok('switch steady: shadow edge does not flicker off when it brightens slightly', () => {
  const dim = level => frame((x, y) => { const p = wallUV(x, y);
    return p.x > 0.2 && p.x < 0.4 && p.y > 0.3 && p.y < 0.6 ? game(x, y).map(v => 15 + (v - 15) * level) : game(x, y); });
  const prev = S.classify(dim(0.4), sampler, ref, { mode: 'wall', low: 0.45 }).cells;
  assert(prev[cellAt(0.3, 0.45)], 'not blocked at all');
  const keep = S.classify(dim(0.62), sampler, ref, { mode: 'wall', low: 0.45, steady: true }, Uint8Array.from(prev));
  const drop = S.classify(dim(0.62), sampler, ref, { mode: 'wall', low: 0.45, steady: false }, Uint8Array.from(prev));
  assert(keep.cells[cellAt(0.3, 0.45)] && !drop.cells[cellAt(0.3, 0.45)]);
});

ok('switch autoBright: webcam exposure drift is ignored', () => {
  const f = frame((x, y) => game(x, y).map(v => 15 + (v - 15) * 0.5)); // camera darkened everything
  assert(count(S.classify(f, sampler, ref, { mode: 'projector', autoBright: false })) > 0, 'drift should fool the default');
  assert.strictEqual(count(S.classify(f, sampler, ref, { mode: 'projector', autoBright: true })), 0);
});

ok('switch bodyBright off: bright body no longer counts', () => {
  const f = blob(() => [255, 240, 230]);
  assert(!S.classify(f, sampler, ref, { mode: 'projector', bodyBright: false }).cells[cellAt(0.25, 0.45)]);
});

ok('auto-exposure-inflated black reference is capped, so mid-tone shapes stay lit', () => {
  // the camera brightened the black flash to 60% of white: a 0.7 wall would read (0.7-0.6)/0.4 = 0.25 = shadow
  const white = Float32Array.from([200, 200, 200]), black = Float32Array.from([120, 120, 120]);
  const capped = S.capBlack(white, black), b = capped[0] + capped[1] + capped[2];
  assert((0.7 * 600 - b) / (600 - b) > 0.5);
  assert.deepStrictEqual(Array.from(S.capBlack(white, Float32Array.from([20, 20, 20]))), [20, 20, 20], 'normal black untouched');
});

ok('flashRatio measures how bright a full-screen colour flash looks vs white', () => {
  const r = S.flashRatio(frame((x, y) => { const v = 15 + (whiteAt(x, y) - 15) * 0.36; return [v, v, v]; }), sampler, ref);
  assert(Math.abs(r - 0.36) < 0.03, 'ratio ' + r);
});

// ---------------- new barriers ----------------
const lvl = extra => Object.assign({ name: 't', start: { x: 0.3, y: 0.5 }, goal: { x: 0.95, y: 0.95, r: 0.01 }, walls: [], movers: [] }, extra);
const run = (w, secs, shadow) => { for (let f = 0; f < secs * 60; f++) P.step(w, 1 / 60, shadow || null); };

ok('bumper: ball leaves faster than it arrived (and at least bumperMin)', () => {
  const w = P.createWorld(lvl({ bumpers: [{ x: 0.5, y: 0.5, r: 0.05 }] }), A), b = w.ball;
  b.vx = 0.6;
  let bounced = false;
  for (let f = 0; f < 120 && !bounced; f++) { P.step(w, 1 / 60, null); if (b.vx < 0) bounced = true; }
  assert(bounced, 'never bounced');
  assert(Math.hypot(b.vx, b.vy) >= P.CFG.bumperMin * 0.9, 'too slow: ' + Math.hypot(b.vx, b.vy));
});

ok('spinner: ball is never inside the bar and gets swatted', () => {
  const w = P.createWorld(lvl({ start: { x: 0.5, y: 0.35 }, spinners: [{ x: 0.5, y: 0.5, len: 0.4, speed: 2 }] }), A), b = w.ball;
  let moved = 0;
  for (let f = 0; f < 240; f++) {
    P.step(w, 1 / 60, null);
    const [x1, y1, x2, y2] = P.spinnerEnds(w.spinners[0]), ex = x2 - x1, ey = y2 - y1;
    const t = Math.max(0, Math.min(1, ((b.x - x1) * ex + (b.y - y1) * ey) / (ex * ex + ey * ey)));
    const d = Math.hypot(b.x - (x1 + ex * t), b.y - (y1 + ey * t));
    assert(d > b.r + w.spinners[0].thick / 2 - 0.006, 'ball inside spinner at frame ' + f + ' d=' + d);
    moved = Math.max(moved, Math.hypot(b.vx, b.vy));
  }
  assert(moved > 0.2, 'spinner never hit the ball');
});

ok('breakable: any hit, even full speed, only cracks it (no one-shot smash); reset restores it', () => {
  const mk = () => P.createWorld(lvl({ breakables: [{ x: 0.5, y: 0.2, w: 0.03, h: 0.6 }] }), A);
  const soft = mk(); soft.ball.vx = 0.6; run(soft, 1.5);
  assert(!soft.breakables[0].broken && soft.breakables[0].cracks >= 1 && soft.ball.x < 0.5 * A, 'soft');
  const hard = mk(); hard.ball.vx = 2.2; P.step(hard, 1 / 60, null); run(hard, 0.5);
  assert(!hard.breakables[0].broken && hard.breakables[0].cracks === 1 && hard.ball.x < 0.5 * A, 'hard hit broke it: x=' + hard.ball.x);
  hard.breakables[0].cracks = 2; P.resetBall(hard);
  assert(!hard.breakables[0].broken && hard.breakables[0].cracks === 0, 'reset restores it');
});

ok('light gate: blocks the ball until a shadow covers it, never closes on the ball', () => {
  const L = lvl({ gates: [{ x: 0.5, y: 0, w: 0.03, h: 1 }] });
  const closed = P.createWorld(L, A); closed.ball.vx = 0.8;
  run(closed, 1.5, emptyGrid());
  assert(closed.ball.x < 0.5 * A, 'passed a closed gate');
  const open = P.createWorld(L, A); open.ball.vx = 0.8;
  const cover = paintRect(emptyGrid(), 0.5 * A, 0.6, 0.53 * A, 1); // shadow over the lower 40%+ of the gate
  run(open, 1.5, cover);
  assert(open.ball.x > 0.53 * A, 'did not pass the open gate: x=' + open.ball.x);
  // ball sitting in the doorway: removing the shadow must not close the gate on it
  const mid = P.createWorld(lvl({ start: { x: 0.515, y: 0.2 }, gates: [{ x: 0.5, y: 0, w: 0.03, h: 1 }] }), A);
  P.step(mid, 1 / 60, cover); P.step(mid, 1 / 60, emptyGrid());
  assert(mid.gates[0].open, 'gate closed on the ball');
});

ok('switch door: covering the switch opens it, it stays open ~2 s after, then closes', () => {
  const L = lvl({ gates: [{ x: 0.5, y: 0, w: 0.03, h: 1, sw: { x: 0.2, y: 0.85, r: 0.06 } }] });
  const w = P.createWorld(L, A), sw = w.gates[0].sw;
  const onSwitch = paintRect(emptyGrid(), sw.x - 0.07, sw.y - 0.07, sw.x + 0.07, sw.y + 0.07);
  const onDoor = paintRect(emptyGrid(), 0.5 * A, 0, 0.53 * A, 1);
  P.step(w, 1 / 60, onDoor);
  assert(!w.gates[0].open, 'shadow on the door itself should not open a switch door');
  P.step(w, 1 / 60, onSwitch);
  assert(w.gates[0].open, 'switch covered but door shut');
  run(w, 1.5, emptyGrid());
  assert(w.gates[0].open, 'closed before the 2 s hold ran out');
  run(w, 1, emptyGrid());
  assert(!w.gates[0].open, 'still open after the hold');
});

ok('targets: all must be hit to win; moving target moves', () => {
  const w = P.createWorld(lvl({ goals: [{ x: 0.4, y: 0.5, r: 0.05 }, { x: 0.7, y: 0.5, r: 0.05, dy: 0.2, period: 4 }] }), A);
  w.ball.vx = 1.2;
  const y0 = w.goals[1].y;
  run(w, 0.4);
  assert(w.goals[0].hit && !w.won, 'first target should be hit, level not won yet');
  assert(Math.abs(w.goals[1].y - y0) > 0.05, 'moving target did not move');
  const w2 = P.createWorld(lvl({ goals: [{ x: 0.4, y: 0.5, r: 0.05 }, { x: 0.6, y: 0.5, r: 0.05 }] }), A);
  w2.ball.vx = 1.2; run(w2, 1);
  assert(w2.won, 'both hit should win');
  P.resetBall(w2);
  assert(!w2.goals[0].hit && !w2.won, 'reset restores targets');
});

ok('portal: touch one end, come out the other going the same way (at least portalMin), in/out hits reported', () => {
  const portals = [{ a: { x: 0.45, y: 0.5 }, b: { x: 0.8, y: 0.3 } }];
  const w = P.createWorld(lvl({ start: { x: 0.3, y: 0.5 }, portals }), A);
  w.ball.vx = 0.3;
  const hits = [];
  for (let f = 0; f < 120 && w.ball.y > 0.4; f++) { P.step(w, 1 / 60, null); hits.push(...w.hits); }
  assert(Math.abs(w.ball.y - 0.3) < 0.02 && w.ball.x > 0.8 * A, 'ball did not come out of b: ' + JSON.stringify(w.ball));
  assert(w.ball.vx > 0.45 && Math.abs(w.ball.vy) < 1e-6, 'exit not same way at ~portalMin (drag after exit): ' + w.ball.vx);
  assert.deepStrictEqual(hits.filter(h => h.kind === 'portal').map(h => h.type), ['in', 'out']);
});

ok('hit events: screen edge reports an edge hit with its own note object', () => {
  const w = P.createWorld(lvl({ start: { x: 0.1, y: 0.5 }, walls: [] }), A);
  w.ball.vx = -1.0;
  const hits = [];
  for (let f = 0; f < 30; f++) { P.step(w, 1 / 60, null); hits.push(...w.hits); }
  assert(hits.length >= 1 && hits[0].kind === 'edge' && hits[0].obj === w.edges.l, 'no left edge hit');
  assert(hits[0].nx === 1 && hits[0].speed > 0.5, 'edge normal/speed off');
});

ok('hit events: wall impact reports kind, contact point, normal and speed; a drifting touch is ignored', () => {
  const walls = [{ x: 0.5, y: 0.2, w: 0.04, h: 0.6 }];
  const w = P.createWorld(lvl({ start: { x: 0.3, y: 0.5 }, walls }), A);
  w.ball.vx = 1.0;
  const hits = [];
  for (let f = 0; f < 90; f++) { P.step(w, 1 / 60, null); hits.push(...w.hits); }
  assert(hits.length === 1, 'expected one hit, got ' + hits.length);
  const h = hits[0];
  assert(h.kind === 'wall' && h.obj === w.walls[0], 'wrong kind/obj');
  assert(h.nx === -1 && h.ny === 0, 'normal should face the ball: ' + h.nx + ',' + h.ny);
  assert(Math.abs(h.x - 0.5 * A) < 0.01 && Math.abs(h.y - 0.5) < 0.01, 'contact point off: ' + h.x + ',' + h.y);
  assert(h.speed > 0.5 && h.speed < 1.1, 'speed off: ' + h.speed);
  const slow = P.createWorld(lvl({ start: { x: 0.3, y: 0.5 }, walls }), A);
  slow.ball.x = 0.5 * A - slow.ball.r - 0.0005; slow.ball.vx = 0.03;
  P.step(slow, 1 / 60, null);
  assert(slow.hits.length === 0, 'gentle touch should not report');
});

ok('breakable: soft hits add crack stages, the hit after the limit breaks it', () => {
  const w = P.createWorld(lvl({ start: { x: 0.3, y: 0.5 }, breakables: [{ x: 0.5, y: 0.2, w: 0.04, h: 0.6 }] }), A), R = w.breakables[0];
  for (let i = 1; i <= 4; i++) {
    w.ball.x = 0.5 * A - w.ball.r - 0.02; w.ball.y = 0.5; w.ball.vx = 0.4; w.ball.vy = 0;
    run(w, 0.8);
    assert(i < 4 ? (R.cracks === i && !R.broken) : R.broken, 'hit ' + i + ': cracks ' + R.cracks + ' broken ' + R.broken);
  }
});

ok('light beam: lit keeps the door shut; a shadow or the ball cuts it, door opens and stays open hold s after', () => {
  const L = lvl({ start: { x: 0.2, y: 0.9 }, beams: [{ emitter: { x: 0.3, y: 0.1 }, receiver: { x: 0.3, y: 0.8 }, door: { x: 0.6, y: 0, w: 0.04, h: 0.5 }, hold: 1 }] });
  const w = P.createWorld(L, A), m = w.beams[0], door = m.door;
  assert(w.gates.includes(door) && door.beam, 'beam door should be a gate');
  P.step(w, 1 / 60, emptyGrid(), 1 / 60);
  assert(m.lit && !door.open, 'beam should be lit and door shut');
  const sh = emptyGrid(); paintRect(sh, 0.28 * A, 0.4, 0.32 * A, 0.5);        // a shadow across the beam
  P.step(w, 1 / 60, sh, 1 / 60);
  assert(!m.lit && door.open, 'shadow should cut the beam and open the door');
  assert(Math.abs(m.sy - 0.4) < 0.03, 'beam should stop at the shadow edge, got y ' + m.sy);
  P.step(w, 1 / 60, emptyGrid(), 1 / 60);
  assert(m.lit && door.open, 'door stays open right after the beam is restored');
  run(w, 1.2);
  assert(m.lit && !door.open, 'door closes hold s after the beam is restored');
  // the ball blocks light too
  w.ball.x = 0.3 * A; w.ball.y = 0.5; w.ball.vx = w.ball.vy = 0; P.step(w, 1 / 60, null);
  assert(!m.lit && door.open, 'ball in the path should cut the beam');
  // a shadow BEHIND the receiver does not cut it, and the beam never pushes the ball
  w.ball.x = 0.1; w.ball.y = 0.9; const sh2 = emptyGrid(); paintRect(sh2, 0.28 * A, 0.85, 0.32 * A, 0.95); P.step(w, 1 / 60, sh2, 1 / 60);
  assert(m.lit, 'shadow past the receiver must not cut the beam');
});

ok('light beams: emitter, receiver and door are clear of walls and in the wall', () => {
  for (const L of LEVELS) for (const b of L.beams || []) {
    for (const p of [b.emitter, b.receiver]) {
      assert(p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98, L.name + ': beam end off the wall');
      assert(!L.walls.some(wl => p.x >= wl.x && p.x <= wl.x + wl.w && p.y >= wl.y && p.y <= wl.y + wl.h), L.name + ': beam end inside a wall');
    }
    assert(b.door.x + b.door.w <= 1.0 && b.hold > 0, L.name + ': bad door/hold');
  }
});

ok('idle timer: hint after hintAfter and repeating, reset once, interaction and pause restart it', () => {
  const I = require('./idle.js'), t = I.create({ hintAfter: 30, resetAfter: 300, repeat: 6, hintDur: 3.4 });
  const at = (s, inter = false, paused = false) => t.tick(s, inter, paused);
  assert(!at(0).hint && !at(29.9).hint, 'no hint before 30 s');
  assert(at(30.5).hint && at(30.5).cycle === 0, 'hint at 30 s');
  assert(!at(34).hint, 'hint ends after hintDur');
  assert(at(36.5).hint && at(36.5).cycle === 1, 'hint repeats every 6 s');
  assert(!at(40, true).hint && !at(60).hint && at(70.5).hint, 'interaction clears the hint and restarts the 30 s wait');
  at(100, false, true); assert(!at(129).hint && at(130.5).hint, 'a paused frame (setup/calibration) restarts the wait');
  at(1000, true); let resets = 0;
  for (let s = 1000; s <= 1400; s += 0.5) if (at(s).reset) resets++;
  assert(resets === 1, 'reset fires exactly once, got ' + resets);
  at(1500, true); assert(!at(1799).reset && at(1800).reset, 'reset again 300 s after new interaction');
});

ok('worlds: seven obstacle worlds, each level in exactly one contiguous run, in order', () => {
  const Pr = require('./progress.js').create(LEVELS), ws = Pr.worlds();
  assert.deepStrictEqual(ws.map(w => w.name), ['Walls', 'Moving', 'Bumpers & Spinners', 'Doors & Switches', 'Portals', 'Light Beams', 'Impossible']);
  assert.deepStrictEqual(ws.flatMap(w => w.idx), LEVELS.map((_, i) => i), 'worlds must tile the level list in order');
  for (const w of ws) assert(w.idx.every((i, k) => k === 0 || i === w.idx[k - 1] + 1), w.name + ' not contiguous');
  const has = (L, k) => (L[k] || []).length;
  for (const i of ws.find(w => w.name === 'Light Beams').idx) assert(has(LEVELS[i], 'beams'), 'beam world level without a beam');
  for (const i of ws.find(w => w.name === 'Portals').idx) assert(has(LEVELS[i], 'portals'));
});

ok('open worlds: Impossible levels are playable from a fresh start', () => {
  const Pr = require('./progress.js').create(LEVELS);
  LEVELS.forEach((L, i) => { if (L.world === 'Impossible') assert(Pr.playable(i), L.name + ' should be unlocked'); });
  assert(Pr.next() === 0, 'open levels must not change the first level');
});

ok('progress: next level unlocks on a win, beaten ones stay playable, idle wipe goes back to level 1', () => {
  const Pr = require('./progress.js').create(LEVELS);
  assert(Pr.next() === 0 && Pr.playable(0) && !Pr.playable(1), 'fresh: only level 1');
  Pr.beat(0, 'data:snap0'); assert(Pr.next() === 1 && Pr.playable(0) && Pr.playable(1) && !Pr.playable(2));
  assert(Pr.snap(0) === 'data:snap0' && Pr.isBeaten(0));
  Pr.beat(1); Pr.beat(0); assert(Pr.snap(0) === 'data:snap0', 're-beating without a snapshot keeps the old painting');
  Pr.wipe(); assert(Pr.count() === 0 && Pr.next() === 0 && !Pr.isBeaten(0) && Pr.snap(0) === undefined, 'wipe clears progress and snapshots');
  LEVELS.forEach((_, i) => Pr.beat(i)); assert(Pr.next() === LEVELS.length - 1, 'all beaten: next = last');
});

console.log(`\nall ${n} checks passed`);
