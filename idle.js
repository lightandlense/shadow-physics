// Museum idle timer: pure (no DOM), so node test.js can run it. Feed tick() once per frame with the clock
// (seconds), whether anything interacted this frame, and whether the game is paused (setup/calibration).
// It says when to show the hint hand (every `repeat` s for `hintDur` s once `hintAfter` s have passed
// without interaction) and when to reset (once, after `resetAfter` s). Interaction or a pause restarts it.
(function (root) {
  function create(cfg) {
    const c = Object.assign({ hintAfter: 30, resetAfter: 300, repeat: 6, hintDur: 3.4 }, cfg);
    let last = null, fired = false;
    return {
      cfg: c,
      touch(now) { last = now; fired = false; },
      tick(now, interacted, paused) {
        if (last === null || interacted || paused) { last = now; fired = false; }
        const idle = now - last, out = { idle, hint: false, cycle: -1, u: 0, reset: false };
        if (idle >= c.hintAfter) {
          const k = (idle - c.hintAfter) / c.repeat, cycle = Math.floor(k), t = (k - cycle) * c.repeat;
          if (t < c.hintDur) { out.hint = true; out.cycle = cycle; out.u = t / c.hintDur; }
        }
        if (idle >= c.resetAfter && !fired) { fired = true; out.reset = true; }
        return out;
      },
    };
  }
  const api = { create };
  if (typeof module !== 'undefined') module.exports = api; else root.Idle = api;
})(this);
