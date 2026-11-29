// Museum progress: pure (no DOM) so node test.js can run it. Levels are grouped into worlds (L.world, contiguous
// runs). You may play a beaten level or the first unbeaten one; wipe() sends everything back to level 1
// (idle reset: every visitor is new). snap = the painting saved when the level was won (a data: URL, or true).
(function (root) {
  function create(levels) {
    let beaten = {};
    const names = [...new Set(levels.map(l => l.world))];
    const api = {
      worlds: () => names.map(w => ({ name: w, idx: levels.map((l, i) => l.world === w ? i : -1).filter(i => i >= 0) })),
      isBeaten: i => i in beaten,
      snap: i => beaten[i],
      next() { const i = levels.findIndex((l, k) => !(k in beaten) && !l.open); return i < 0 ? levels.length - 1 : i; },
      playable: i => i in beaten || i === api.next() || !!levels[i].open,
      beat(i, snap) { beaten[i] = snap || beaten[i] || true; },
      wipe() { beaten = {}; },
      count: () => Object.keys(beaten).length,
    };
    return api;
  }
  const API = { create };
  if (typeof module !== 'undefined') module.exports = API; else root.Progress = API;
})(this);
