// Paintsong wordmark: the word is a font-shaped mask filled with the game's trail blobs (Paint.blobTo), hue flowing left->right.
// The title word. ONE constant to change. NOTE: the embedded Appo Paint font (wordmark-fonts.js) is a subset with only
// the glyphs of 'Paintsong' (P a i n t s o g); a different word needs that font subset regenerated.
const TITLE_TEXT = 'Paintsong';
(function (root) {
  // Appo Paint (Grafito Design): dafont "100% Free" (free incl. commercial per dafont labels); courtesy confirmation optional
  const FONT = 'Appo';
  const FONTS = { Appo: ['PS Appo', 400] };
  const TEXT = TITLE_TEXT, HUE_SPAN = 62; // hueAt units across the word (most of the UON loop)
  const rnd = (a, b) => a + Math.random() * (b - a), mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  // async: waits for the embedded font, returns { canvas, w, h, paintTo(x), pathY(x), done() }
  async function create(W, font = FONT) {
    const [fam, wt] = FONTS[font];
    await document.fonts.load(`${wt} 100px "${fam}"`);
    const m0 = mk(8, 8).getContext('2d'); m0.font = `${wt} 100px "${fam}"`;
    const k = m0.measureText(TEXT), fs = 100 * W * 0.9 / (k.actualBoundingBoxLeft + k.actualBoundingBoxRight);
    const pad = fs * 0.2, asc = k.actualBoundingBoxAscent * fs / 100, desc = k.actualBoundingBoxDescent * fs / 100, H = Math.ceil(asc + desc + pad * 2);
    const mask = mk(W, H), mg = mask.getContext('2d');
    mg.font = `${wt} ${fs}px "${fam}"`; mg.fillStyle = '#fff';
    mg.fillText(TEXT, (W - (k.actualBoundingBoxLeft + k.actualBoundingBoxRight) * fs / 100) / 2 + k.actualBoundingBoxLeft * fs / 100, pad + asc);
    const px = mg.getImageData(0, 0, W, H).data, inside = (x, y) => px[((y | 0) * W + (x | 0)) * 4 + 3] > 110;

    const r0 = fs * 0.06, step = r0 * 1.1, blobs = [], col = new Float32Array(W), cnt = new Float32Array(W);
    for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) {
      const bx = x + rnd(-step, step) * 0.4, by = y + rnd(-step, step) * 0.4;
      if (bx < 0 || by < 0 || bx >= W || by >= H || !inside(bx, by)) continue;
      const hue = Paint.hueAt(bx / W * HUE_SPAN);
      blobs.push({ x: bx, y: by, r: r0 * rnd(0.85, 1.2), edge: Paint.neon(hue), core: Paint.neon(Paint.coreHue(hue)), drops: Math.random() < 0.12, glint: Math.random() < 0.07 });
      col[bx | 0] += by; cnt[bx | 0]++;
    }
    blobs.sort((a, b) => a.x - b.x);
    const mid = H / 2, ys = Array.from({ length: W }, (_, i) => { // ink centre per column, smoothed: the ball's bobbing path
      let s = 0, n = 0; for (let j = Math.max(0, i - fs * 0.12 | 0); j < Math.min(W, i + fs * 0.12); j++) { s += col[j]; n += cnt[j]; }
      return n ? s / n : mid; });
    const out = mk(W, H), og = out.getContext('2d'), tmp = mk(W, H), tg = tmp.getContext('2d');
    let i = 0;
    const paintTo = x => { // paint every blob the ball has passed, clipped to the letters; droplets/glints may splash just outside
      const j0 = i; while (i < blobs.length && blobs[i].x <= x) i++;
      if (i === j0) return;
      tg.globalCompositeOperation = 'source-over'; tg.clearRect(0, 0, W, H);
      for (let n = j0; n < i; n++) { const b = blobs[n]; Paint.blobTo(tg, b.x, b.y, b.r, b.edge, b.core); }
      tg.globalCompositeOperation = 'destination-in'; tg.drawImage(mask, 0, 0); og.drawImage(tmp, 0, 0);
      for (let n = j0; n < i; n++) {
        const b = blobs[n];
        if (b.drops) for (let d = 0; d < 2; d++) { const a = rnd(0, 6.283), dist = b.r * rnd(1.4, 2.6);
          og.fillStyle = Paint.css(b.edge); og.beginPath(); og.arc(b.x + Math.cos(a) * dist, b.y + Math.sin(a) * dist, b.r * rnd(0.1, 0.22), 0, 6.283); og.fill(); }
        if (b.glint) { og.fillStyle = 'rgba(255,255,255,0.85)'; og.beginPath(); og.arc(b.x, b.y, b.r * 0.18, 0, 6.283); og.fill(); }
      }
    };
    return { canvas: out, w: W, h: H, paintTo, done: () => i >= blobs.length,
      pathY: () => mid }; // Russell: glide straight across, no bobbing (felt jarring)
  }
  root.Wordmark = { create, FONTS };
})(this);
