// Shadow Physics: camera frame -> shadow grid in wall space. Pure, no DOM.
// Frames are RGBA byte arrays (ImageData.data) of size camW x camH.
// Calibration: corners = camera pixel positions of the wall's TL, TR, BR, BL.
(function (root) {
  // ---- homography (4 point pairs, DLT with h33 = 1) ----
  function homography(src, dst) {
    const M = [], v = [];
    for (let k = 0; k < 4; k++) {
      const { x, y } = src[k], X = dst[k].x, Y = dst[k].y;
      M.push([x, y, 1, 0, 0, 0, -X * x, -X * y]); v.push(X);
      M.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]); v.push(Y);
    }
    // Gaussian elimination with partial pivoting
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]]; [v[c], v[p]] = [v[p], v[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = M[r][c] / M[c][c];
        for (let k = c; k < 8; k++) M[r][k] -= f * M[c][k];
        v[r] -= f * v[c];
      }
    }
    return v.map((val, i) => val / M[i][i]).concat(1);
  }
  function apply(H, p) {
    const w = H[6] * p.x + H[7] * p.y + H[8];
    return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
  }
  const WALL = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

  // ---- sampler: for each wall cell, the camera pixel at its centre (-1 if off-camera) ----
  function makeSampler(corners, camW, camH, gw, gh) {
    const H = homography(WALL, corners), idx = new Int32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const p = apply(H, { x: (i + 0.5) / gw, y: (j + 0.5) / gh });
      const px = Math.round(p.x), py = Math.round(p.y);
      idx[j * gw + i] = px >= 1 && py >= 1 && px < camW - 1 && py < camH - 1 ? py * camW + px : -1;
    }
    return { gw, gh, camW, idx };
  }

  // mean RGB of the 3x3 patch around camera pixel k (noise smoothing)
  function patch(frame, camW, k, out) {
    let r = 0, g = 0, b = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const o = (k + dy * camW + dx) * 4;
      r += frame[o]; g += frame[o + 1]; b += frame[o + 2];
    }
    out[0] = r / 9; out[1] = g / 9; out[2] = b / 9;
    return out;
  }

  // per-cell RGB reference from a calibration frame (white or black)
  function cellColors(frame, sampler) {
    const { gw, gh, camW, idx } = sampler, out = new Float32Array(gw * gh * 3), px = [0, 0, 0];
    for (let c = 0; c < gw * gh; c++) {
      if (idx[c] < 0) continue;
      patch(frame, camW, idx[c], px);
      out[c * 3] = px[0]; out[c * 3 + 1] = px[1]; out[c * 3 + 2] = px[2];
    }
    return out;
  }

  // A black reference brighter than `maxFrac` of the white one is the webcam brightening the dark
  // calibration frame (auto-exposure), not real room light; cap it, or mid-tone shapes read as shadow.
  function capBlack(white, black, maxFrac = 0.3) {
    const out = Float32Array.from(black);
    for (let c = 0; c < out.length; c += 3) {
      const w = white[c] + white[c + 1] + white[c + 2], b = out[c] + out[c + 1] + out[c + 2];
      if (b > w * maxFrac && b > 0) { const k = (w * maxFrac) / b; out[c] *= k; out[c + 1] *= k; out[c + 2] *= k; }
    }
    return out;
  }

  // Typical brightness of a full-screen colour flash, as a fraction of the white reference
  // (median over the wall). Projectors are far from linear: a DLP with a white segment shows
  // pure white much brighter than any colour, so each game colour is measured, not guessed.
  function flashRatio(frame, sampler, ref) {
    const { camW, idx } = sampler, px = [0, 0, 0], vals = [];
    for (let c = 0; c < idx.length; c += 3) {
      if (idx[c] < 0) continue;
      const b = ref.black[c * 3] + ref.black[c * 3 + 1] + ref.black[c * 3 + 2];
      const span = ref.white[c * 3] + ref.white[c * 3 + 1] + ref.white[c * 3 + 2] - b;
      if (span < 15) continue;
      patch(frame, camW, idx[c], px);
      vals.push((px[0] + px[1] + px[2] - b) / span);
    }
    if (!vals.length) return null;
    vals.sort((a, z) => a - z);
    return vals[vals.length >> 1];
  }

  // ---- classify one frame ----
  // mode 'wall':      blocked = darker than low x reference
  // mode 'projector': blocked = darker than low, or brighter than high
  //                   (the camera sits at the projector, so the body itself stands in for the shadow)
  // Thresholds are relative to what the game projected on that cell: expLo / expHi are per-cell
  // projected brightness (0..1 of full white), the min / max over the last few frames so camera
  // lag never makes the game's own moving shapes look like shadow. Omit them for a plain white wall.
  // Tuning switches (opts): steady = hysteresis, a blocked cell must clear the threshold by a
  // margin to unblock (pass the previous result as `out`); autoBright = judge brightness against
  // the frame's typical lit wall (median), cancelling webcam auto-exposure; bodyBright = in
  // projector mode, also count a body brighter than `high` (on by default, as first tested).
  const HYST = 0.08;
  let rel = null;
  function classify(frame, sampler, ref, opts, out) {
    const { gw, gh, camW, idx } = sampler, n = gw * gh;
    const cells = out || new Uint8Array(n), px = [0, 0, 0];
    const { mode = 'projector', low = 0.45, high = 1.35, expLo = null, expHi = null,
            steady = false, autoBright = false, bodyBright = true } = opts;
    if (!rel || rel.length !== n) rel = new Float32Array(n);
    const sample = [];
    for (let c = 0; c < n; c++) {
      rel[c] = NaN;
      if (idx[c] < 0) continue;
      const b = ref.black[c * 3] + ref.black[c * 3 + 1] + ref.black[c * 3 + 2];
      const span = ref.white[c * 3] + ref.white[c * 3 + 1] + ref.white[c * 3 + 2] - b;
      if (span < 15) continue; // projector barely reaches this cell: can't judge
      patch(frame, camW, idx[c], px);
      rel[c] = (px[0] + px[1] + px[2] - b) / span; // brightness as a fraction of full white
      if (autoBright && (c & 7) === 0) sample.push(rel[c] / Math.max(0.05, expLo ? expLo[c] : 1));
    }
    let norm = 1;
    if (autoBright && sample.length) {
      sample.sort((a, z) => a - z);
      const med = sample[sample.length >> 1];
      if (med > 0.25 && med < 2) norm = 1 / med; // only when most of the wall is lit
    }
    for (let c = 0; c < n; c++) {
      const was = steady && cells[c];
      cells[c] = 0;
      if (Number.isNaN(rel[c])) continue;
      const r = rel[c] * norm;
      let blocked = r < (low + (was ? HYST : 0)) * (expLo ? expLo[c] : 1);
      if (!blocked && mode === 'projector' && bodyBright) blocked = r > (high - (was ? HYST : 0)) * (expHi ? expHi[c] : 1);
      cells[c] = blocked ? 1 : 0;
    }
    return clean({ gw, gh, cells });
  }

  // ---- what the game projected, per cell, tolerant of camera lag and calibration error ----
  // push(lum) each display frame with the projected brightness per cell (0..1). lo / hi are the
  // min / max over the last `frames` frames and the 3x3 neighbourhood.
  function makeExpected(gw, gh, frames = 12) {
    const n = gw * gh, hist = [], lo = new Float32Array(n).fill(1), hi = new Float32Array(n).fill(1);
    const tLo = new Float32Array(n), tHi = new Float32Array(n);
    function push(lum) {
      hist.push(Float32Array.from(lum));
      if (hist.length > frames) hist.shift();
      tLo.fill(Infinity); tHi.fill(-Infinity);
      for (const f of hist) for (let c = 0; c < n; c++) { if (f[c] < tLo[c]) tLo[c] = f[c]; if (f[c] > tHi[c]) tHi[c] = f[c]; }
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        let mn = Infinity, mx = -Infinity;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = i + dx, y = j + dy;
          if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const k = y * gw + x;
          if (tLo[k] < mn) mn = tLo[k];
          if (tHi[k] > mx) mx = tHi[k];
        }
        lo[j * gw + i] = mn; hi[j * gw + i] = mx;
      }
    }
    return { push, lo, hi };
  }

  // drop specks smaller than minCells, fill pinholes (free cell with >= 6 of 8 blocked neighbours)
  function clean(grid, minCells = 6) {
    const { gw, gh, cells } = grid, seen = new Uint8Array(gw * gh), stack = [], comp = [];
    for (let s = 0; s < cells.length; s++) {
      if (!cells[s] || seen[s]) continue;
      comp.length = 0; stack.push(s); seen[s] = 1;
      while (stack.length) {
        const c = stack.pop(); comp.push(c);
        const i = c % gw, j = (c - i) / gw;
        if (i > 0 && cells[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
        if (i < gw - 1 && cells[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
        if (j > 0 && cells[c - gw] && !seen[c - gw]) { seen[c - gw] = 1; stack.push(c - gw); }
        if (j < gh - 1 && cells[c + gw] && !seen[c + gw]) { seen[c + gw] = 1; stack.push(c + gw); }
      }
      if (comp.length < minCells) for (const c of comp) cells[c] = 0;
    }
    const fill = [];
    for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) {
      const c = j * gw + i;
      if (cells[c]) continue;
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && cells[c + dy * gw + dx]) k++;
      if (k >= 6) fill.push(c);
    }
    for (const c of fill) cells[c] = 1;
    return grid;
  }

  // ---- auto-calibration: find the projected quad from a white frame and a black frame ----
  function findCorners(white, black, camW, camH) {
    const step = Math.max(1, Math.round(camW / 160)), sw = Math.floor(camW / step), sh = Math.floor(camH / step);
    const diff = new Float32Array(sw * sh);
    let max = 0;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const o = ((y * step) * camW + x * step) * 4;
      const d = (white[o] + white[o + 1] + white[o + 2]) - (black[o] + black[o + 1] + black[o + 2]);
      diff[y * sw + x] = d; if (d > max) max = d;
    }
    if (max < 60) return null; // projector not visible
    const on = new Uint8Array(sw * sh);
    for (let k = 0; k < on.length; k++) on[k] = diff[k] > max * 0.4 ? 1 : 0;
    // largest connected bright region
    const lab = new Int32Array(sw * sh).fill(-1);
    let best = null;
    for (let s = 0; s < on.length; s++) {
      if (!on[s] || lab[s] >= 0) continue;
      const comp = [], stack = [s]; lab[s] = s;
      while (stack.length) {
        const c = stack.pop(); comp.push(c);
        const x = c % sw, y = (c - x) / sw;
        for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
          const n = ny * sw + nx;
          if (on[n] && lab[n] < 0) { lab[n] = s; stack.push(n); }
        }
      }
      if (!best || comp.length > best.length) best = comp;
    }
    if (!best || best.length < 50) return null;
    // extreme points: TL = min(x+y), BR = max(x+y), TR = max(x-y), BL = min(x-y)
    let tl, tr, br, bl;
    for (const c of best) {
      const x = c % sw, y = (c - x) / sw, s = x + y, d = x - y;
      if (!tl || s < tl.s) tl = { x, y, s };
      if (!br || s > br.s) br = { x, y, s };
      if (!tr || d > tr.d) tr = { x, y, d };
      if (!bl || d < bl.d) bl = { x, y, d };
    }
    const px = p => ({ x: p.x * step + step / 2, y: p.y * step + step / 2 });
    return [px(tl), px(tr), px(br), px(bl)];
  }

  const api = { homography, apply, makeSampler, cellColors, classify, clean, findCorners, makeExpected, capBlack, flashRatio };
  if (typeof module !== 'undefined') module.exports = api; else root.Shadow = api;
})(this);
