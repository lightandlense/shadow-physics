// First-appearance demo: a wordless ~2.5 s animation every time the level that introduces a mechanic
// loads (museum use: every visitor is new, so nothing is remembered). Generic: Demo.play(kind, opts);
// kinds today: 'switch' (opts.target, opts.gate) and 'beam' (opts.beam, opts.gate). The hand is a
// soft light-grey silhouette, never dark, so the camera cannot mistake it for a shadow; the caller masks
// its box out of the shadow reader (zone callback) while it plays.
(function (root) {
  const DUR = 2.5, DELAY = 0.6; // s
  let cur = null;
  const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);

  function play(kind, opts, now) { stop(); cur = { kind, opts, t0: now + DELAY * 1000 }; }
  function stop() {
    if (cur && cur.opts.gate) { cur.opts.gate.demoCover = 0; cur.opts.gate.demoGlow = false; }
    if (cur && cur.opts.beam) cur.opts.beam.demoStop = null;
    cur = null;
  }
  const active = () => !!cur;

  // hand pointing up, palm centre at (0,0), drawn in units of s
  function hand(g, s) {
    const f = (x, y, w, h) => { g.beginPath(); g.roundRect(x * s, y * s, w * s, h * s, w * s / 2); g.fill(); };
    f(-0.036, -0.03, 0.072, 0.085);                       // palm
    f(-0.036, -0.092, 0.015, 0.075); f(-0.0175, -0.108, 0.015, 0.09); f(0.0015, -0.103, 0.015, 0.088); f(0.02, -0.088, 0.015, 0.07); // fingers
    g.save(); g.rotate(-0.9); f(-0.075, 0.0, 0.016, 0.065); g.restore(); // thumb
  }

  // returns nothing; sets the gate's demo state and draws the hand. zone(x, y, w, h) masks it from the shadow reader.
  function draw(g, s, now, zone) {
    if (!cur) return;
    const t = (now - cur.t0) / 1000, o = cur.opts, T = o.target;
    if (t < 0) return;
    if (t > DUR) { stop(); return; }
    if (cur.kind === 'beam') { beamScript(g, s, t, o, zone); return; }
    if (cur.kind === 'switch') {
      const slide = ease(t / 0.8), fade = 1 - ease((t - 2.1) / 0.4);
      const x = T.x + (1 - slide) * -0.3, y = T.y + 0.02 + (1 - slide) * 0.18;
      if (o.gate) { o.gate.demoCover = ease((t - 0.8) / 0.8); o.gate.demoGlow = t > 1.5 && t < 2.3; }
      g.save(); g.globalAlpha = 0.5 * fade; g.fillStyle = '#c4c4c4'; g.translate(x * s, y * s); hand(g, s); g.restore();
      zone((x - 0.12) * s, (y - 0.13) * s, 0.2 * s, 0.25 * s);
    }
  }
  // (beam) the hand slides in from above onto the beam, the beam stops at it, the door glows, the hand fades
  function beamScript(g, s, t, o, zone) {
    const m = o.beam, px = m.ex + (m.rx - m.ex) * 0.55, py = m.ey + (m.ry - m.ey) * 0.55;
    const slide = ease(t / 0.8), fade = 1 - ease((t - 2.1) / 0.4), x = px, y = py + 0.045 + (1 - slide) * -0.35;
    m.demoStop = t > 0.5 && t < 2.3 ? { x: px, y: py } : null;
    if (o.gate) o.gate.demoGlow = t > 1.1 && t < 2.3;
    g.save(); g.globalAlpha = 0.5 * fade; g.fillStyle = '#c4c4c4'; g.translate(x * s, y * s); hand(g, s); g.restore();
    zone((x - 0.12) * s, (y - 0.13) * s, 0.2 * s, 0.25 * s);
  }
  // idle hint: the hand glides to (ax, ay), then pushes on along `ang` (direction the ball should go) and fades.
  // u = 0..1 through the hint; the hand points along ang. Masked from the shadow reader like the demos.
  function glide(g, s, u, ax, ay, ang, zone) {
    const dx = Math.cos(ang), dy = Math.sin(ang), back = 0.3, push = 0.16;
    const a = ease(u / 0.45), b = ease((u - 0.45) / 0.35), fade = ease(u / 0.1) * (1 - ease((u - 0.82) / 0.18));
    const d = -back * (1 - a) + push * b, x = ax + dx * d, y = ay + dy * d;
    g.save(); g.globalAlpha = 0.5 * fade; g.fillStyle = '#c4c4c4'; g.translate(x * s, y * s); g.rotate(ang + Math.PI / 2); hand(g, s); g.restore();
    zone((x - 0.15) * s, (y - 0.15) * s, 0.3 * s, 0.3 * s);
  }
  root.Demo = { play, stop, draw, active, glide };
})(this);
