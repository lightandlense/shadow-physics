// Ball looks (B cycles them). Visual only: the ball's size and physics never change.
// Sparkles are the Mystify map's: four-point stars (curved sides) twinkling in three staggered
// groups, plus little sparks that drift off and fade. Everything is light-coloured on purpose:
// anything dark on the wall reads as shadow.
(function (root) {
  const GOLD = '#f2bd2e', AMBER = '#f59e3b', WHITE = '#ffffff'; // white only on top of the ball (invisible on the cream wall)
  const STYLES = [
    { id: 'paintsong', name: 'Paintsong: white ball, gold ring, twinkling sparkles' },
    { id: 'plain', name: 'Plain' },
    { id: 'neon-pulse', name: 'Neon pulse: ball cycles the paint colours, white-hot centre' },
    { id: 'mystify-glow', name: 'Mystify sparkles (white ball)' },
    { id: 'mystify', name: 'Mystify: twinkling star ring + drifting sparks' },
    { id: 'comet', name: 'Comet: sparkle trail, more when it moves faster' },
    { id: 'sparkler', name: 'Sparkler: sparks crackling out in every direction' },
    { id: 'fairy', name: 'Fairy dust: motes floating up' },
  ];

  const parts = []; // { x, y, vx, vy, age, life, size, star, rot, col } in world units (wall heights)
  let lastX = null, lastY = null, emitAcc = 0;

  function star(g, x, y, r, rot) { // Mystify's sparkle: 4 points joined by inward curves
    g.save(); g.translate(x, y); g.rotate(rot || 0);
    g.beginPath(); g.moveTo(0, -r);
    g.quadraticCurveTo(0, 0, r, 0); g.quadraticCurveTo(0, 0, 0, r);
    g.quadraticCurveTo(0, 0, -r, 0); g.quadraticCurveTo(0, 0, 0, -r);
    g.fill(); g.restore();
  }
  function sparkle(g, x, y, s, a, col) { // Paintsong's 4-point sparkle
    g.fillStyle = col.replace('A', a.toFixed(2));
    g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * .22, y - s * .22); g.lineTo(x + s, y); g.lineTo(x + s * .22, y + s * .22);
    g.lineTo(x, y + s); g.lineTo(x - s * .22, y + s * .22); g.lineTo(x - s, y); g.lineTo(x - s * .22, y - s * .22); g.fill();
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const emit = (p) => { if (parts.length < 400) parts.push(Object.assign({ age: 0, rot: rnd(0, 1.5), col: Math.random() < 0.75 ? GOLD : AMBER }, p)); };

  function spawn(style, b, dt, speed) {
    const R = b.r;
    if (style === 'mystify') { // sparks off the edge, outward and a little upward
      emitAcc += dt * 34;
      while (emitAcc > 1) { emitAcc--; const a = rnd(0, 6.283), v = rnd(0.06, 0.16);
        emit({ x: b.x + Math.cos(a) * R * 1.3, y: b.y + Math.sin(a) * R * 1.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.03, life: rnd(0.6, 1.2), size: R * rnd(0.18, 0.32), star: Math.random() < 0.35 }); }
    } else if (style === 'comet') { // stars left behind, rate grows with speed
      emitAcc += dt * (20 + speed * 120);
      while (emitAcc > 1) { emitAcc--; const a = rnd(0, 6.283), d = rnd(0, R);
        emit({ x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d, vx: -b.vx * 0.15 + rnd(-0.03, 0.03), vy: -b.vy * 0.15 + rnd(-0.03, 0.03), life: rnd(0.6, 1.4), size: R * rnd(0.35, 0.7), star: true }); }
    } else if (style === 'sparkler') { // fast short sparks, all directions, constant crackle
      emitAcc += dt * 140;
      while (emitAcc > 1) { emitAcc--; const a = rnd(0, 6.283), v = rnd(0.3, 0.75);
        emit({ x: b.x + Math.cos(a) * R * 0.9, y: b.y + Math.sin(a) * R * 0.9, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.15, 0.35), size: R * rnd(0.12, 0.2), star: Math.random() < 0.15, streak: true }); }
    } else if (style === 'fairy') { // slow motes rising and wandering
      emitAcc += dt * 24;
      while (emitAcc > 1) { emitAcc--; const a = rnd(0, 6.283), d = rnd(R * 0.5, R * 1.6);
        emit({ x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d, vx: rnd(-0.02, 0.02), vy: rnd(-0.07, -0.03), life: rnd(1.2, 2.2), size: R * rnd(0.16, 0.3), star: Math.random() < 0.5, wobble: rnd(0, 6.283) }); }
    }
  }

  // draw the ball in the given style; s = pixels per wall height, t = seconds
  // style = an id from STYLES ('mystify-glow' = the Mystify sparkles on a white ball)
  function draw(g, b, s, dt, styleId, t, ballCol, haloCol) {
    const pulse = styleId === 'neon-pulse', combo = pulse || styleId === 'mystify-glow', style = combo ? 'mystify' : styleId;
    const speed = lastX === null ? 0 : Math.hypot(b.x - lastX, b.y - lastY) / Math.max(dt, 1e-3);
    if (lastX !== null && Math.hypot(b.x - lastX, b.y - lastY) > 0.2) parts.length = 0; // ball reset or piped: drop the old trail
    lastX = b.x; lastY = b.y;
    if (style !== 'plain') spawn(style, b, dt, speed);

    if (haloCol) { // clear bubble: wipes paint right around the ball so it never gets lost in it
      const hg = g.createRadialGradient(b.x * s, b.y * s, b.r * s, b.x * s, b.y * s, b.r * s * 2.3);
      hg.addColorStop(0, haloCol); hg.addColorStop(0.6, haloCol); hg.addColorStop(1, haloCol.replace(/[\d.]+\)$/, '0)'));
      g.fillStyle = hg; g.beginPath(); g.arc(b.x * s, b.y * s, b.r * s * 2.3, 0, Math.PI * 2); g.fill();
    }
    if (styleId === 'paintsong') { // Paintsong's ball: white disc, gold ring, 4 twinkling sparkles drifting round it
      const x = b.x * s, y = b.y * s, r = b.r * s;
      parts.length = 0;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffc440'; g.lineWidth = r * 0.28; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
      const ol = Math.max(1.5, 0.003 * s); // thin black outline just outside the gold ring
      g.strokeStyle = '#000'; g.lineWidth = ol; g.beginPath(); g.arc(x, y, r * 1.14 + ol / 2, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < 4; i++) {
        const a = t * 0.6 + i * 1.57 + Math.sin(t * 0.9 + i) * 0.4, d = r * (1.75 + 0.25 * Math.sin(t * 1.3 + i * 2));
        const tw = Math.max(0, Math.sin(t * 2.2 + i * 1.9));
        // rainbow: each sparkle its own UON hue, all slowly cycling (neon() keeps every colour bright)
        const hue = (root.Paint.HUES[(i * 3 + Math.floor(t * 0.5)) % root.Paint.HUES.length] + t * 25) % 360, c = root.Paint.neon(hue);
        sparkle(g, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.4 + 0.45 * tw), 0.35 + 0.65 * tw, `rgba(${c[0]},${c[1]},${c[2]},A)`);
      }
      return;
    }
    // particles (behind the ball)
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age > p.life || style === 'plain') { parts.splice(i, 1); continue; }
      if (p.wobble !== undefined) p.vx += Math.sin(t * 3 + p.wobble) * 0.02 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const k = p.age / p.life, fade = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      g.globalAlpha = Math.max(0, fade);
      g.fillStyle = p.col;
      if (p.streak) { // sparkler: short bright line along its motion
        g.strokeStyle = p.col; g.lineWidth = Math.max(1, p.size * s * 0.8); g.lineCap = 'round';
        g.beginPath(); g.moveTo(p.x * s, p.y * s); g.lineTo((p.x - p.vx * 0.06) * s, (p.y - p.vy * 0.06) * s); g.stroke();
      } else if (p.star) star(g, p.x * s, p.y * s, p.size * s * (1 - k * 0.5), p.rot + p.age);
      else { g.beginPath(); g.arc(p.x * s, p.y * s, p.size * s * (1 - k * 0.6), 0, Math.PI * 2); g.fill(); }
    }
    g.globalAlpha = 1;

    const cx = b.x * s, cy = b.y * s, r = b.r * s;
    // no glow: the ball is just the ball (Russell 2026-10-06). The soft fairy halo and the gold rim
    // behind the sparkler / neon-pulse ball are gone; sparks and stars stay.
    if (pulse && root.Paint) { // flows through the paint's hue path (~0.7 s per stop), white-hot centre
      const H = root.Paint.HUES, u = (t / 0.7) % H.length, i = Math.floor(u), f = u - i;
      let h0 = H[i], h1 = H[(i + 1) % H.length];
      if (h1 - h0 > 180) h0 += 360; else if (h0 - h1 > 180) h1 += 360;
      const [cr, cg, cb] = root.Paint.neon((h0 + (h1 - h0) * f) % 360);
      const bg = g.createRadialGradient(cx - r * 0.25, cy - r * 0.25, 0, cx, cy, r);
      bg.addColorStop(0, WHITE); bg.addColorStop(0.35, WHITE); bg.addColorStop(1, `rgb(${cr},${cg},${cb})`);
      g.fillStyle = bg;
    } else g.fillStyle = ballCol;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();

    if (style === 'mystify') { // ring of twinkling stars in three phase groups (Mystify's pulse)
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + t * 0.4;
        const ph = (Math.sin(t * 3.2 + (i % 3) * 2.094) + 1) / 2;
        g.globalAlpha = 0.1 + 0.9 * ph; g.fillStyle = GOLD;
        star(g, cx + Math.cos(a) * r * 1.55, cy + Math.sin(a) * r * 1.55, r * [0.62, 0.36, 0.5, 0.3][i % 4]);
      }
      g.globalAlpha = 1;
    }
    if (style === 'comet' || style === 'fairy') { // a single bright glint on the ball
      g.fillStyle = WHITE; g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 5);
      star(g, cx - r * 0.35, cy - r * 0.35, r * 0.45, t * 0.8); g.globalAlpha = 1;
    }
  }

  const api = { STYLES, draw };
  if (typeof module !== 'undefined') module.exports = api; else root.BallFx = api;
})(this);
